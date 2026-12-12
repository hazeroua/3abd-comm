#!/usr/bin/env python3
"""Relais CDP pour le réseau privé.

Chrome n'accepte les requêtes DevTools que si l'en-tête Host vaut une IP ou
« localhost ». Ce relais écoute sur 0.0.0.0:9223, réécrit l'en-tête Host vers
localhost:9222 et, dans les réponses /json, remplace l'adresse WebSocket locale
par l'adresse demandée, pour que le client (OpenClaw) se reconnecte via le relais.
"""
import asyncio, os, re
from allow import allowed

LISTEN_PORT = int(os.environ.get("CDP_PROXY_PORT", "9223"))
CHROME = ("127.0.0.1", int(os.environ.get("CDP_PORT", "9222")))


async def pipe(reader, writer):
    try:
        while data := await reader.read(65536):
            writer.write(data)
            await writer.drain()
    except Exception:
        pass
    finally:
        try:
            writer.close()
        except Exception:
            pass


async def handle(client_r, client_w):
    peer = client_w.get_extra_info("peername")
    if not allowed(peer[0] if peer else ""):
        client_w.write(b"HTTP/1.1 403 Forbidden\r\nContent-Length: 0\r\nConnection: close\r\n\r\n")
        await client_w.drain()
        client_w.close()
        return
    try:
        head = await client_r.readuntil(b"\r\n\r\n")
    except Exception:
        client_w.close()
        return
    lines = head.decode("latin-1").split("\r\n")
    request_line, headers = lines[0], [h for h in lines[1:] if h]
    host = next((h.split(":", 1)[1].strip() for h in headers if h.lower().startswith("host:")), f"localhost:{LISTEN_PORT}")
    path = request_line.split(" ")[1] if " " in request_line else "/"
    upgrade = any(h.lower().startswith("upgrade:") for h in headers)
    rewritten = [h for h in headers if not h.lower().startswith(("host:", "connection:"))]
    rewritten.append(f"Host: localhost:{CHROME[1]}")
    rewritten.append("Connection: Upgrade" if upgrade else "Connection: close")
    try:
        chrome_r, chrome_w = await asyncio.open_connection(*CHROME)
    except Exception:
        client_w.write(b"HTTP/1.1 502 Bad Gateway\r\nContent-Length: 0\r\nConnection: close\r\n\r\n")
        await client_w.drain()
        client_w.close()
        return
    chrome_w.write(("\r\n".join([request_line, *rewritten]) + "\r\n\r\n").encode("latin-1"))
    await chrome_w.drain()

    if upgrade or not path.startswith("/json"):
        await asyncio.gather(pipe(client_r, chrome_w), pipe(chrome_r, client_w))
        return

    # Réponse JSON : on la lit en entier pour corriger les adresses WebSocket.
    resp_head = (await chrome_r.readuntil(b"\r\n\r\n")).decode("latin-1").rstrip("\r\n")
    length = next((int(l.split(":", 1)[1]) for l in resp_head.split("\r\n") if l.lower().startswith("content-length:")), None)
    body = await (chrome_r.readexactly(length) if length is not None else chrome_r.read())
    chrome_w.close()
    body = re.sub(rb"(ws://)(localhost|127\.0\.0\.1)(:\d+)?/", b"\\g<1>" + host.encode() + b"/", body)
    body = re.sub(rb"(devtoolsFrontendUrl\":\s*\")[^\"]*", rb"\g<1>", body)
    resp_lines = [l for l in resp_head.split("\r\n") if not l.lower().startswith(("content-length:", "transfer-encoding:", "connection:"))]
    resp_lines += [f"Content-Length: {len(body)}", "Connection: close"]
    client_w.write(("\r\n".join(resp_lines) + "\r\n\r\n").encode("latin-1") + body)
    await client_w.drain()
    client_w.close()


async def main():
    server = await asyncio.start_server(handle, None, LISTEN_PORT)  # toutes les interfaces, IPv4 et IPv6 si disponible
    async with server:
        await server.serve_forever()


asyncio.run(main())
