#!/usr/bin/env python3
"""Porte d'entrée du bureau distant : relaie GATE_PORT vers websockify (local) pour les seules
machines autorisées (voir allow.py)."""
import asyncio, os
from allow import allowed

LISTEN = int(os.environ.get("GATE_PORT", "6080"))
TARGET = ("127.0.0.1", int(os.environ.get("GATE_TARGET_PORT", "6081")))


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
        target_r, target_w = await asyncio.open_connection(*TARGET)
    except Exception:
        client_w.close()
        return
    await asyncio.gather(pipe(client_r, target_w), pipe(target_r, client_w))


async def main():
    server = await asyncio.start_server(handle, None, LISTEN)
    async with server:
        await server.serve_forever()


asyncio.run(main())
