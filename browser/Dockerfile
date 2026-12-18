# Navigateur de l'agent avec écran : piloté par OpenClaw (CDP) et par l'étudiant (noVNC).
FROM debian:bookworm-slim
ENV DEBIAN_FRONTEND=noninteractive LANG=fr_FR.UTF-8
RUN apt-get update && apt-get install -y --no-install-recommends \
      chromium xvfb x11vnc novnc websockify python3 fonts-dejavu fonts-liberation fonts-noto-color-emoji ca-certificates \
    && rm -rf /var/lib/apt/lists/*
COPY allow.py gate.py cdp-proxy.py files-server.py close-chrome.py start.sh /opt/bureau/
COPY managed-policy.json /etc/chromium/policies/managed/3abd.json
RUN chmod +x /opt/bureau/start.sh
EXPOSE 6080 9223 8080
CMD ["/opt/bureau/start.sh"]
