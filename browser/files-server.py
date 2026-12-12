#!/usr/bin/env python3
"""Sonde de santé (GET) et dépôt de fichiers pour le Chrome de l'agent (PUT /files/<nom>).

Joignable uniquement par le réseau privé Railway, et protégé par un jeton partagé
(BROWSER_FILES_TOKEN). Les fichiers vont dans FILES_DIR, où l'agent (via 3abd) et
l'étudiant (en prenant la main) peuvent les sélectionner.
"""
import hmac, http.server, os, re, socketserver
from allow import allowed

FILES_DIR = os.environ.get("FILES_DIR", "/data/files")
TOKEN = os.environ.get("BROWSER_FILES_TOKEN", "")
MAX_BYTES = 10 * 1024 * 1024
os.makedirs(FILES_DIR, exist_ok=True)


class Handler(http.server.BaseHTTPRequestHandler):
    def _reply(self, code, text=""):
        body = text.encode()
        self.send_response(code)
        self.send_header("Content-Type", "text/plain; charset=utf-8")
        self.send_header("Content-Length", str(len(body)))
        self.end_headers()
        self.wfile.write(body)

    def do_GET(self):
        self._reply(200, "ok")

    def do_PUT(self):
        if not allowed(self.client_address[0]):
            return self._reply(403, "machine non autorisée")
        match = re.fullmatch(r"/files/([A-Za-z0-9][A-Za-z0-9._ -]{0,120}\.pdf)", self.path)
        given = self.headers.get("Authorization", "").removeprefix("Bearer ")
        if not TOKEN or not hmac.compare_digest(given, TOKEN):
            return self._reply(401, "jeton invalide")
        if not match:
            return self._reply(400, "nom de fichier invalide")
        length = int(self.headers.get("Content-Length") or 0)
        if length <= 0 or length > MAX_BYTES:
            return self._reply(413, "taille invalide")
        data = self.rfile.read(length)
        if not data.startswith(b"%PDF"):
            return self._reply(415, "pas un PDF")
        path = os.path.join(FILES_DIR, match.group(1))
        with open(path + ".tmp", "wb") as handle:
            handle.write(data)
        os.replace(path + ".tmp", path)
        self._reply(201, path)

    def log_message(self, *args):
        pass


class Server(socketserver.ThreadingMixIn, http.server.HTTPServer):
    daemon_threads = True


Server(("0.0.0.0", int(os.environ.get("PORT", "8080"))), Handler).serve_forever()
