#!/usr/bin/env python3
"""Ferme Chromium via CDP pour enregistrer son profil avant l'arrêt de la VM."""
import base64
import json
import os
import socket
import urllib.request
from urllib.parse import urlparse


def close_browser():
    with urllib.request.urlopen('http://127.0.0.1:9222/json/version', timeout=3) as response:
        target = urlparse(json.load(response)['webSocketDebuggerUrl'])
    key = base64.b64encode(os.urandom(16)).decode('ascii')
    with socket.create_connection((target.hostname, target.port), timeout=5) as conn:
        conn.settimeout(5)
        conn.sendall((
            f'GET {target.path} HTTP/1.1\r\n'
            f'Host: {target.hostname}:{target.port}\r\n'
            'Upgrade: websocket\r\nConnection: Upgrade\r\n'
            f'Sec-WebSocket-Key: {key}\r\nSec-WebSocket-Version: 13\r\n\r\n'
        ).encode('ascii'))
        header = b''
        while b'\r\n\r\n' not in header:
            chunk = conn.recv(4096)
            if not chunk or len(header) + len(chunk) > 16384:
                raise RuntimeError('Réponse WebSocket invalide')
            header += chunk
        if not header.startswith(b'HTTP/1.1 101'):
            raise RuntimeError('Connexion CDP refusée')
        payload = b'{"id":1,"method":"Browser.close"}'
        mask = os.urandom(4)
        conn.sendall(bytes((0x81, 0x80 | len(payload))) + mask + bytes(b ^ mask[i % 4] for i, b in enumerate(payload)))
        try:
            conn.recv(4096)  # Chrome répond ou ferme la connexion après avoir enregistré le profil.
        except (ConnectionResetError, TimeoutError):
            pass


if __name__ == '__main__':
    close_browser()
