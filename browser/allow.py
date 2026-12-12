"""Liste des machines autorisées à parler à ce bureau (réseau privé Railway).

Toutes les machines d'un projet Railway partagent le même réseau privé : sans ce
filtre, le Chrome d'un étudiant pourrait ouvrir le bureau d'un autre. ALLOWED_HOSTS
liste les noms autorisés (son agent OpenClaw et le dashboard), résolus en adresses
toutes les 30 secondes. Vide : tout le monde est accepté (développement local).
"""
import ipaddress, os, socket, threading, time

HOSTS = [h.strip() for h in os.environ.get("ALLOWED_HOSTS", "").split(",") if h.strip()]
_cache = {"at": 0.0, "ips": set()}
_lock = threading.Lock()
_denied = set()


def _norm(ip):
    try:
        addr = ipaddress.ip_address(ip.split("%")[0])
    except ValueError:
        return ip
    if addr.version == 6 and addr.ipv4_mapped:
        addr = addr.ipv4_mapped
    return str(addr)


def _resolve():
    ips = {"127.0.0.1", "::1"}
    for host in HOSTS:
        try:
            for info in socket.getaddrinfo(host, None):
                ips.add(_norm(info[4][0]))
        except OSError:
            pass
    return ips


def allowed(peer_ip):
    if not HOSTS:
        return True
    ip = _norm(peer_ip or "")
    with _lock:
        if time.time() - _cache["at"] > 30 or ip not in _cache["ips"]:
            # Nouvelle adresse inconnue : on relit le DNS (au plus une fois toutes les 2 s).
            if time.time() - _cache["at"] > 2:
                _cache["ips"] = _resolve()
                _cache["at"] = time.time()
        ok = ip in _cache["ips"]
        if not ok and ip not in _denied:
            _denied.add(ip)
            print(f"bureau : connexion refusée depuis {ip} (hors ALLOWED_HOSTS)", flush=True)
        return ok
