#!/bin/sh
# Bureau du navigateur de l'agent : écran virtuel, Chrome, VNC et relais CDP.
# Chrome est piloté par OpenClaw (CDP) et visible/contrôlable par l'étudiant (noVNC via le dashboard).
set -u
W=${SCREEN_WIDTH:-1280}; H=${SCREEN_HEIGHT:-800}
PROFILE_DIR=${CHROME_PROFILE_DIR:-/data/chrome}
mkdir -p "$PROFILE_DIR"
rm -f "$PROFILE_DIR"/Singleton* /tmp/.X99-lock

Xvfb :99 -screen 0 "${W}x${H}x24" -nolisten tcp &
export DISPLAY=:99
sleep 1

# Chrome redémarre tout seul s'il est fermé (par l'étudiant ou un plantage).
(
  while true; do
    "${CHROME_BIN:-chromium}" --no-sandbox --disable-dev-shm-usage --no-first-run --no-default-browser-check \
      --user-data-dir="$PROFILE_DIR" --remote-debugging-port=9222 --remote-allow-origins='*' \
      --window-position=0,0 --window-size="$W,$H" --start-maximized --lang=fr-FR \
      --disable-features=Translate,MediaRouter --password-store=basic about:blank
    echo "Chrome s'est arrêté, redémarrage dans 2 s"; sleep 2
  done
) &

x11vnc -display :99 -forever -shared -nopw -localhost -rfbport 5900 -quiet -noxdamage -add_keysyms &  # -add_keysyms : accents des claviers AZERTY
websockify --web /usr/share/novnc 0.0.0.0:6080 localhost:5900 &
python3 /opt/bureau/cdp-proxy.py &

# Sonde de santé simple pour Railway (port 8080).
python3 -c "
import http.server, socketserver
class H(http.server.BaseHTTPRequestHandler):
    def do_GET(self):
        self.send_response(200); self.end_headers(); self.wfile.write(b'ok')
    def log_message(self, *a): pass
socketserver.TCPServer(('0.0.0.0', 8080), H).serve_forever()
" &

echo "Bureau prêt : écran ${W}x${H}, noVNC :6080, CDP :9223"
wait
