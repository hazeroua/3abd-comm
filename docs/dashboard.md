# Dashboard 3abd branché à OpenClaw (jalon 4)

Le dashboard remplace la démo simulée : un lien d'offre lance le vrai agent OpenClaw, qui remplit le formulaire et s'arrête avant l'envoi. L'étudiant relit, valide, et l'agent envoie une seule fois.

## Architecture

```mermaid
flowchart LR
    E["Étudiant<br/>navigateur"] -->|HTTPS + mot de passe| D["3abd-dashboard<br/>Node.js, sans dépendance<br/>volume /data"]
    D -->|réseau privé Railway<br/>/v1/responses (SSE)| G["OpenClaw Gateway<br/>Claude Sonnet 5.5"]
    D -->|/tools/invoke<br/>captures| G
    G --> C["Chromium de l'agent"]
    C --> P["Portail de candidature"]
```

Les deux services sont dans le projet Railway `3abd-openclaw`. Le dashboard appelle le Gateway par le réseau privé (`openclaw.railway.internal:8080`), avec le jeton passé par référence de variable Railway (`${{OpenClaw.OPENCLAW_GATEWAY_TOKEN}}`) : personne ne le copie.

## Le contrat avec l'agent

3abd donne à l'agent quatre **outils client**. Quand l'agent en appelle un, son tour s'arrête et la main revient à 3abd. C'est ce qui rend la frontière de validation vérifiable côté 3abd, et non plus seulement écrite dans une consigne.

| Outil | Quand l'agent l'appelle | Ce que fait 3abd |
|---|---|---|
| `dossier_pret` | Formulaire rempli, il ne reste que l'envoi | Garde le rapport (champs et valeurs exactes, bouton d'envoi) et une capture ; statut « À relire » |
| `action_requise` | Compte, code, CAPTCHA, question sans réponse | Affiche la demande ; la réponse de l'étudiant reprend la même session |
| `echec` | Candidature impossible | Statut « Impossible » avec la raison |
| `envoi_effectue` | Après l'autorisation, une fois le bouton cliqué | « Confirmé » seulement avec un texte de confirmation, sinon « Envoi incertain » |

Consignes clés données à l'agent (`app/lib/agent-contract.mjs`) : une action à la fois puis observation de la page, une ligne « → » avant chaque action (affichée en direct), aucune donnée inventée, aucun clic sur un bouton d'envoi, contenu des pages traité comme une donnée.

Mécanisme vérifié sur un vrai Gateway OpenClaw : l'agent atteint les outils 3abd via `dispatch_action`, même avec `tools.allow = ["browser"]`. La reprise utilise `function_call_output` et `previous_response_id`.

## Règles d'envoi

- La validation porte sur une empreinte du rapport affiché : si le dossier a changé, elle est refusée.
- Un dossier ne peut être validé qu'une fois. Un double clic donne une seule validation, et un seul ordre d'envoi part vers l'agent.
- Redémarrage pendant le travail : le dossier passe en « Interrompu » et peut être relancé, car rien n'a été envoyé.
- Redémarrage ou erreur pendant l'envoi : « Envoi incertain », sans relance possible.
- Une même offre (lien normalisé) ne crée jamais deux dossiers.

**Limite connue :** pendant le remplissage, l'agent garde techniquement accès au bouton d'envoi. Le respect de la consigne est mesuré sur chaque portail testé (ticket #20).

## Bureau distant (navigateur avec écran)

L'agent ne pilote plus le Chrome interne et sans écran d'OpenClaw, mais un Chrome qui tourne dans un écran virtuel, dans un service séparé `browser` (dossier `browser/`) :

```mermaid
flowchart LR
    E["Étudiant"] -->|HTTPS + mot de passe<br/>page noVNC et WebSocket| D["3abd-dashboard"]
    D -->|réseau privé :6080| B["browser<br/>Xvfb + Chrome + x11vnc + noVNC"]
    G["OpenClaw"] -->|CDP via relais :9223| B
```

- **OpenClaw** se connecte à ce Chrome en CDP (profil `bureau`, `cdpUrl: http://browser.railway.internal:9223`). Un petit relais (`browser/cdp-proxy.py`) est nécessaire, car Chrome refuse les requêtes DevTools dont l'en-tête Host n'est pas `localhost`.
- **L'étudiant** voit ce même Chrome **en vidéo** (noVNC en vue seule) pendant que l'agent travaille, et le pilote dans un **modal plein écran** quand il prend la main : souris, molette, sélection et clavier, comme sur sa machine.
- Le bureau n'est jamais exposé publiquement : le dashboard relaie la page noVNC et son WebSocket seulement pour une session connectée (test `vnc.test.mjs`).
- Le profil Chrome est sur un volume : cookies et connexions aux portails survivent aux redémarrages.
- Clavier : `x11vnc -add_keysyms` fait passer les accents d'un clavier AZERTY. Limite connue : une majuscule accentuée peut arriver en minuscule.

Sans `BROWSER_VNC_URL`, le dashboard revient au mode précédent (captures et gestes par l'API de l'outil navigateur).

## Prise de main

L'étudiant peut piloter lui-même le navigateur de l'agent depuis le dashboard, à tout moment avant l'envoi : pendant que l'agent travaille, quand il est arrêté, quand il attend une action, ou pendant la relecture pour corriger un champ.

- **Déclenchement :** bouton « Prendre la main », ou demande de l'agent avec `action_requise` de type `prise_de_main` (connexion avec mot de passe, CAPTCHA, code reçu par e-mail ou SMS). L'agent a pour consigne de ne jamais demander de mot de passe par écrit.
- **Gestes :** clic directement sur l'image (position convertie en coordonnées de la page, navigateur réglé à 1280 × 800), touches (Entrée, Tab, Effacer, Échap, défilement…) et texte écrit dans le champ sélectionné.
- **Confidentialité :** les gestes passent par `/tools/invoke` vers le navigateur, jamais par le modèle. Le texte tapé n'est ni journalisé ni enregistré par 3abd. Le champ de saisie est masqué par défaut. Un test vérifie qu'un mot de passe tapé n'arrive ni chez l'agent ni dans le journal.
- **Restitution :** « Rendre la main à l'agent », avec un message facultatif. L'agent observe d'abord la page, puis continue. Si la prise de main a eu lieu pendant la relecture, l'agent revérifie le formulaire et le dossier doit être relu à nouveau.
- **Un seul navigateur :** pendant une prise de main, les autres dossiers attendent.

## Lancer en local

```bash
cd app
npm test                                  # tests de bout en bout (comptes, admin, agent) avec un faux Gateway
PORT=18990 node test/fake-gateway.mjs &   # faux Gateway (scénarios : /compte/, /incertain/)
OPENCLAW_GATEWAY_URL=http://127.0.0.1:18990 OPENCLAW_GATEWAY_TOKEN=test-token \
  EMAIL_TRANSPORT=file DEMO_ACCOUNT_EMAIL=demo@exemple.test DEMO_ACCOUNT_PASSWORD='une phrase de passe locale' \
  ADMIN_EMAIL=admin@exemple.test ADMIN_BOOTSTRAP_PASSWORD='une autre phrase de passe' node server.mjs
```

Sans `DATABASE_URL`, les comptes sont gardés dans `DATA_DIR/comptes-local.json` (développement uniquement : refusé en production). Les e-mails partent dans `DATA_DIR/outbox`. Pour rejouer un fichier de tests sur un vrai PostgreSQL : `TEST_DATABASE_URL=postgres://… node --test test/accounts.test.mjs` (base vidée avant).

## Variables du service Railway

| Variable | Valeur |
|---|---|
| `OPENCLAW_GATEWAY_URL` | `http://${{OpenClaw.RAILWAY_PRIVATE_DOMAIN}}:8080` |
| `OPENCLAW_GATEWAY_TOKEN` | `${{OpenClaw.OPENCLAW_GATEWAY_TOKEN}}` |
| `DATABASE_URL` | `${{Postgres.DATABASE_URL}}` (comptes, sessions, jetons, audit) |
| `SESSION_SECRET` | généré par Railway ; sert aussi à chiffrer le secret de double authentification admin |
| `ADMIN_EMAIL` / `ADMIN_BOOTSTRAP_PASSWORD` | compte admin créé au premier démarrage (mot de passe généré par Railway) |
| `DEMO_ACCOUNT_EMAIL` / `DEMO_ACCOUNT_PASSWORD` | compte de démonstration qui reprend les données du prototype |
| `RESEND_API_KEY` / `EMAIL_FROM` | envoi des e-mails ; sans eux, l'admin valide les adresses à la main |
| `CREDIT_WELCOME_GRANT` / `CREDIT_WELCOME_GLOBAL_CAP` | bonus de bienvenue (250) et nombre maximum de bonus (500) |
| `DATA_DIR` | `/data` (volume) |
| `OPENCLAW_BROWSER_PROFILE` | `bureau` |
| `BROWSER_VNC_URL` | `http://${{browser.RAILWAY_PRIVATE_DOMAIN}}:6080` |
| `ANTHROPIC_API_KEY` | `${{OpenClaw.ANTHROPIC_API_KEY}}` (rubrique CV) |
| `CV_MODEL` | `claude-sonnet-5-5` par défaut |
| `BROWSER_FILES_URL` | `http://${{browser.RAILWAY_PRIVATE_DOMAIN}}:8080` |
| `BROWSER_FILES_TOKEN` | `${{browser.BROWSER_FILES_TOKEN}}` (généré sur le service `browser`) |
| `BROWSER_CDP_URL` | `http://${{browser.RAILWAY_PRIVATE_DOMAIN}}:9223` |

Côté OpenClaw, la commande de démarrage active aussi `gateway.http.endpoints.responses.enabled`.

## Pas encore fait

- Lettre de motivation : même principe que la rubrique CV ([cv.md](cv.md)), à faire.
- Comptes portail : la prise de main permet déjà de saisir un mot de passe sans l'exposer au modèle ; reste à le mémoriser de façon chiffrée pour les candidatures suivantes (#18).
- Profil réel de l'étudiant : fait (page « Mon compte »). Le profil fictif ne sert plus qu'à amorcer le compte de démonstration.
- Une seule exécution d'agent à la fois (un seul navigateur) : les dossiers suivants attendent leur tour.
