#!/bin/sh
# Bureau du navigateur de l'agent : écran virtuel, Chrome, VNC et relais CDP.
# Chrome est piloté par OpenClaw (CDP) et visible/contrôlable par l'étudiant (noVNC via le dashboard).
set -u
W=${SCREEN_WIDTH:-1280}; H=${SCREEN_HEIGHT:-800}
PROFILE_DIR=${CHROME_PROFILE_DIR:-/data/chrome}
mkdir -p "$PROFILE_DIR" "${FILES_DIR:-/data/files}"
rm -f "$PROFILE_DIR"/Singleton* /tmp/.X99-lock

Xvfb :99 -screen 0 "${W}x${H}x24" -nolisten tcp &
export DISPLAY=:99
sleep 1

x11vnc -display :99 -forever -shared -nopw -localhost -rfbport 5900 -quiet -noxdamage -add_keysyms &  # -add_keysyms : accents des claviers AZERTY
websockify --web /usr/share/novnc 127.0.0.1:6081 localhost:5900 &
python3 /opt/bureau/gate.py &   # :6080, réservé à l'agent et au dashboard (ALLOWED_HOSTS)
python3 /opt/bureau/cdp-proxy.py &

# Sonde de santé et dépôt des fichiers à joindre (port 8080, réseau privé, jeton).
python3 /opt/bureau/files-server.py &

echo "Bureau prêt : écran ${W}x${H}, noVNC :6080, CDP :9223"

# Railway envoie SIGTERM à ce script. Browser.close demande à Chrome d'enregistrer
# ses cookies et sa session avant le démontage du volume. SIGTERM direct les perd.
chrome_pid=
shutdown() {
  trap - TERM INT
  if [ -n "$chrome_pid" ]; then
    python3 /opt/bureau/close-chrome.py || kill -TERM "$chrome_pid" 2>/dev/null || true
    wait "$chrome_pid" 2>/dev/null || true
  fi
  exit 0
}
trap shutdown TERM INT

# Chrome redémarre s'il est fermé par l'étudiant ou après un plantage.
while true; do
  "${CHROME_BIN:-chromium}" --no-sandbox --disable-dev-shm-usage --no-first-run --no-default-browser-check \
    --user-data-dir="$PROFILE_DIR" --remote-debugging-port=9222 --remote-allow-origins='*' \
    --window-position=0,0 --window-size="$W,$H" --start-maximized --lang=fr-FR \
    --disable-features=Translate,MediaRouter --password-store=basic --restore-last-session &
  chrome_pid=$!
  wait "$chrome_pid" || true
  chrome_pid=
  echo "Chrome s'est arrêté, redémarrage dans 2 s"
  sleep 2
done
