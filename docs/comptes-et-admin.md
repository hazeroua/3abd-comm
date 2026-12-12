# Comptes étudiants, crédits individuels et dashboard administrateur

**Décision produit — 12 décembre 2026.** Un étudiant peut créer son compte 3abd seul depuis le site, sans invitation et sans intervention de l'administrateur. Il utilise ensuite son propre profil, ses CV, ses lettres, ses candidatures et ses crédits. Le fondateur dispose d'un espace administrateur séparé pour piloter la qualité, les coûts et les incidents du service. Ce document est un plan de développement ; ces écrans et cette isolation ne sont pas encore implémentés.

## 1. Expérience attendue

### Étudiant

1. Il choisit « Créer mon compte », saisit son adresse e-mail et un mot de passe, puis reçoit un lien de vérification. Pas de validation manuelle par 3abd.
2. Après vérification, il peut commencer une configuration progressive : identité et coordonnées utiles à une candidature, CV, photo facultative, faits confirmés, exemples de lettres et préférences. Il peut interrompre cette configuration et la reprendre.
3. Son dashboard montre les étapes restantes, ses candidatures, les actions qu'il doit faire et son solde de crédits. Il voit le prix avant chaque travail payant, la réservation pendant le travail et le débit ou la libération ensuite.
4. Il peut réinitialiser son mot de passe, fermer ses sessions, exporter ses données et demander la suppression de son compte. Les crédits et les documents des autres étudiants ne sont jamais accessibles depuis sa session.

**Décision pour le lancement :** inscription libre, vérification de l'e-mail obligatoire avant l'attribution des crédits de bienvenue et avant de lancer un agent. Les 250 crédits actuels restent une hypothèse de pilote : l'attribution est unique par compte et soumise à un plafond global de dépense du service. Une adresse vérifiée ne suffit pas à empêcher tous les abus ; limiter les tentatives et détecter les créations en série sans imposer un CAPTCHA à chaque étudiant. En cas d'abus, ralentir ou suspendre les bonus, pas les comptes légitimes.

Un service d'e-mail transactionnel délivre les liens de vérification et de réinitialisation. Suivre les échecs et les délais de livraison dans l'admin : un compte créé mais impossible à vérifier est un problème produit, pas une inscription « réussie ».

### Administrateur

L'admin se connecte à une route et une session distinctes. Son premier écran répond rapidement à quatre questions : **est-ce que le service fonctionne, où les étudiants bloquent-ils, combien coûte une candidature, et quelle action faut-il traiter aujourd'hui ?** Les données agrégées sont visibles d'abord ; l'accès au dossier nominatif exige une raison de support et laisse une trace.

## 2. Sécurité des comptes

3abd stocke les adresses e-mail nécessaires au compte. Pour le mot de passe 3abd, il stocke **une empreinte Argon2id avec sel unique et paramètres versionnés**, jamais le mot de passe en clair, dans les journaux ou dans les sauvegardes. Les paramètres sont évalués sur l'infrastructure cible et ne descendent pas sous le minimum [OWASP](https://cheatsheetseries.owasp.org/cheatsheets/Password_Storage_Cheat_Sheet.html). Proposer des phrases de passe longues (15 caractères au minimum si le mot de passe est le seul facteur), accepter le collage et les gestionnaires, refuser les mots de passe courants ou compromis, sans règles arbitraires de majuscules ou de symboles ; voir le [NIST SP 800-63B](https://pages.nist.gov/800-63-4/sp800-63b.html).

- E-mail canonique unique en base, preuve de vérification datée et jeton de vérification aléatoire, haché en base, court et à usage unique. Réponse publique identique lorsqu'une adresse existe déjà, pour limiter l'énumération.
- Connexion protégée par limitation des tentatives par compte et par origine, délais progressifs et alertes d'abus. Pas de verrouillage permanent facile à déclencher contre un étudiant.
- Sessions opaques aléatoires, identifiées côté serveur, révocables, renouvelées à la connexion, avec expiration inactive et absolue. Cookie `__Host-...` avec `Secure`, `HttpOnly`, `SameSite` et `Path=/`. Protection CSRF sur les écritures ; `SameSite` seul ne suffit pas. Déconnexion de cette session et de toutes les sessions. Référence : [OWASP, gestion des sessions](https://cheatsheetseries.owasp.org/cheatsheets/Session_Management_Cheat_Sheet.html).
- Réinitialisation du mot de passe par lien à usage unique et durée limitée. Réponse neutre à la demande, limitation des essais, invalidation des sessions après changement. Aucun mot de passe n'est envoyé par e-mail. Référence : [OWASP, mot de passe oublié](https://cheatsheetseries.owasp.org/cheatsheets/Forgot_Password_Cheat_Sheet.html).
- TLS, secrets hors du dépôt, rotation des secrets, sauvegardes chiffrées et testées, journaux sans mot de passe, jeton ni contenu de CV. Politique de conservation, export et suppression documentés ; les comptes inactifs ne sont pas gardés sans limite ([CNIL](https://www.cnil.fr/fr/achat-de-contenus-numeriques-quelle-duree-de-conservation-des-comptes-inactifs)).
- Compte admin créé par un processus de démarrage contrôlé, jamais par l'inscription publique. Authentification multifacteur obligatoire pour l'admin, sessions plus courtes et journal d'audit de chaque consultation nominative ou modification. Aucune route admin ne doit s'appuyer sur un bouton caché dans le frontend.

**Deux types de mots de passe :** le mot de passe du compte 3abd est haché et n'est pas récupérable. Les identifiants d'un portail de recrutement, si l'étudiant choisit un jour de les conserver pour l'agent, exigent un coffre chiffré séparé, un consentement explicite et une durée courte ; ils ne vont ni dans le profil IA, ni dans les captures ou le journal. Tant que ce coffre n'existe pas, utiliser la prise de main de l'étudiant pour la connexion au portail.

## 3. Isolation des données et de l'agent

Le fichier JSON et le mot de passe partagé actuels ne conviennent pas aux comptes multiples. Migrer vers PostgreSQL et un stockage privé des fichiers. Toutes les entités étudiantes portent un `user_id` : profil, photo, CV, fiche, lettre, prompt et versions, offre, candidature, événement, capture, reçu, usage API et opération de crédit. Le serveur dérive `user_id` de la session, jamais d'un champ fourni par le navigateur. Les requêtes, téléchargements PDF, flux SSE, WebSocket du bureau distant et tâches en arrière-plan vérifient le propriétaire à chaque accès. Les protections en base (par exemple Row Level Security) ajoutent une seconde barrière ; tester les deux comptes en utilisant le même rôle que l'application. Référence : [OWASP, isolation multiutilisateur](https://cheatsheetseries.owasp.org/cheatsheets/Multi_Tenant_Security_Cheat_Sheet.html).

La détection de doublons d'offres est **par étudiant** : deux étudiants peuvent postuler à la même annonce, chacun avec son propre dossier. Une file de travaux peut être partagée, mais la session OpenClaw, le navigateur, les cookies, les téléchargements, les fichiers temporaires et la vue en direct sont isolés par étudiant et par travail. Aucun agent ne commence tant que l'isolation du navigateur n'a pas été démontrée. Les accès administrateur au navigateur d'un étudiant ne sont pas disponibles par défaut.

La migration des données existantes conserve le prototype dans un compte de démonstration isolé. Ne jamais attribuer automatiquement un CV, une lettre ou un ancien solde à un nouvel inscrit. Prévoir sauvegarde, vérification des comptes/mouvements et retour arrière avant de couper le stockage JSON.

**Points précis du code actuel à remplacer ou cloisonner :** `DASHBOARD_PASSWORD` et son cookie partagé, le profil fictif global, `photoService` global, les bibliothèques de lettres et de CV partagées, le solde de crédits singleton, les doublons d'URL globaux, le flux SSE diffusé à tous et le relais VNC fondé sur la seule connexion au dashboard. Le volume Railway et les sauvegardes doivent aussi être évalués pour le stockage de données étudiantes ; choisir explicitement la région et les conditions de traitement avant l'ouverture publique.

## 4. Crédits par étudiant

PostgreSQL devient la source de vérité. Tables minimales : `users`, `sessions`, `email_tokens`, `profiles`, `documents`, `applications`, `agent_jobs`, `credit_accounts`, `credit_entries`, `credit_reservations`, `model_usage`, `admin_audit`. Les tables de fichiers conservent les métadonnées et une clé de stockage privée, jamais une URL publique permanente.

Le journal de crédits est append-only : bonus, achat futur, réservation, débit, libération, remboursement et correction admin. Chaque opération possède `user_id`, type, montant, action ou dossier, horodatage et clé d'idempotence unique. Le solde disponible se calcule dans une transaction qui verrouille le compte ; une réservation ne peut pas rendre le solde négatif. Un redémarrage réconcilie les réservations avec les travaux, et un deuxième clic ne produit pas un deuxième débit. Les bonus et les crédits achetés sont distingués ; un remboursement garde la trace de l'opération initiale.

L'étudiant voit **disponible**, **réservé** et **historique** en termes simples. L'admin voit les mêmes mouvements agrégés, le coût fournisseur observé et les anomalies, sans pouvoir modifier une ligne passée. Une correction admin crée une nouvelle ligne, avec motif obligatoire et audit. Les packs restent informatifs tant que comptes, journal, rapprochement des paiements et règles de remboursement ne sont pas validés. Voir [Crédits et prix](credits-et-prix.md).

## 5. Dashboard admin : un cockpit pour améliorer l'UX

### Accueil — « À traiter aujourd'hui »

Une page sobre, avec période et filtres, montre en haut : inscriptions vérifiées, étudiants actifs, candidatures lancées, dossiers prêts à relire, envois confirmés, envois incertains, travaux bloqués, coût API de la période et crédits consommés. Sous ces chiffres, une liste priorisée des anomalies : agent indisponible, file qui s'allonge, action étudiante trop longtemps en attente, envoi incertain, coût anormal, erreur de génération, échec de vérification e-mail. Chaque carte ouvre la vue filtrée correspondante. Des valeurs vides ou « mesure indisponible » sont préférables à un zéro trompeur.

```text
ADMIN · Aujourd'hui                         [7 jours ▾] [État du service ●]
┌ Vérifications e-mail ┐ ┌ Dossiers prêts ┐ ┌ Envois incertains ┐ ┌ Coût / dossier ┐
│ 82 % · 41 / 50       │ │ 18 / 25 lancés │ │ 3 · à examiner    │ │ 0,74 € · p90 1,42 € │
└──────────────────────┘ └──────────────────┘ └────────────────────┘ └─────────────────────┘
À traiter maintenant                         Parcours étudiant
1. Portail X : 6 échecs depuis 14 h   →     Compte → E-mail → CV → Offre → Revue → Résultat
2. 4 dossiers attendent depuis 24 h    →     [volumes et taux à chaque étape]
3. 2 réservations anciennes             →     Motifs de blocage principaux
```

Les chiffres du croquis sont fictifs. Chaque taux doit afficher son numérateur, son dénominateur, sa période et la définition de l'événement. Compter « e-mail vérifié » seulement après confirmation, « candidature confirmée » seulement avec une preuve, et « coût par dossier » seulement sur les appels mesurés. Signaler les données incomplètes ; ne pas présenter une moyenne qui masque les parcours coûteux.

### Parcours et qualité

| Vue | Question et action rendues possibles |
|---|---|
| Entonnoir | Où perd-on les étudiants entre création, e-mail vérifié, CV importé, profil prêt, offre lancée, dossier prêt, validation et résultat ? Comparer les périodes et voir le volume à chaque étape. |
| Blocages | Quelles étapes demandent le plus souvent une aide humaine ? Regrouper par motif réel : connexion, CAPTCHA, CV illisible, question manquante, portail incompatible, agent arrêté. |
| Candidatures | Chercher par statut, date, domaine de portail et durée ; distinguer « confirmé », « incertain » et « impossible ». Ouvrir une chronologie et les erreurs techniques sans afficher le CV ou la lettre par défaut. |
| Agents et portails | Taux de dossiers prêts, temps médian et 90e percentile, tours OpenClaw, échecs par portail, reprises, limites de budget et files d'attente. Éviter de conclure à partir d'un échantillon trop petit. |
| CV et lettres | Taux de CV jugés peu lisibles, corrections demandées, générations échouées, nombre de révisions et retours. Mesurer la friction sans noter la « qualité » personnelle de l'étudiant. |

### Coûts, crédits et fiabilité

- Coût fournisseur observé par tâche et par dossier, part non mesurée, médiane et 90e percentile ; comparer au revenu potentiel correspondant aux crédits consommés, avec hypothèses affichées. Alerte si le coût d'un dossier dépasse le budget ou si l'usage OpenClaw n'est plus mesuré.
- Crédits attribués, réservés, débités, libérés, remboursés et soldes par cohorte. Détecter les réservations anciennes, les soldes incohérents, les bonus répétés et les échecs techniques non libérés.
- Santé du dashboard, Gateway, navigateur, base, stockage, envoi d'e-mails, file de tâches et déploiement. Afficher l'heure du dernier contrôle et une explication exploitable, pas seulement un voyant rouge.
- Historique des incidents avec début, durée, impact, résolution et lien vers les dossiers affectés. Permet de prévenir les étudiants concernés si nécessaire.

### Étudiants et support

Liste des comptes avec e-mail masqué par défaut, date d'inscription, e-mail vérifié ou non, dernière activité, configuration achevée ou non, dossiers par statut et crédits disponibles. Recherche nominative réservée au support. Dans une fiche étudiant, afficher d'abord la chronologie et les états ; ouvrir un document seulement si cela est nécessaire au ticket et consigner qui l'a consulté, quand et pourquoi. L'admin peut suspendre un travail, accorder ou rembourser des crédits avec motif, et renvoyer un e-mail de vérification sous limite. Il ne voit jamais un mot de passe ni ne peut déclencher une candidature à la place de l'étudiant.

### Ergonomie admin

Navigation courte : **Vue d'ensemble · Parcours · Candidatures · Crédits et coûts · Incidents · Étudiants**. Même vocabulaire de statuts que le dashboard étudiant. Filtres persistants, recherche claire, détails progressifs, graphiques simples avec volumes, export CSV des agrégats, états vides utiles et interface mobile lisible pour surveiller une panne. Les graphes doivent relier un constat à une action ; ils ne remplacent pas la liste priorisée des problèmes. Limiter les données personnelles dans les exports et tracer leur génération.

## 6. Ordre de réalisation et critères de passage

1. **Données et sécurité** : schéma PostgreSQL, stockage privé, propriétaire sur chaque ressource, compte de démonstration séparé. Preuve : deux comptes ne peuvent accéder aux mêmes CV, crédits, lettres, captures ou bureau distant en changeant les URL, ID, WebSocket ou événements.
2. **Inscription libre** : création, vérification e-mail, connexion, sessions, récupération et configuration progressive. Preuve : un étudiant autonome va de l'inscription à son premier CV sans action admin ; les cas d'abus et de double inscription sont limités.
3. **Crédits individuels** : journal transactionnel, bonus unique, prix visibles, réservations et réconciliation. Preuve : double clic, requêtes concurrentes, panne et reprise ne créent ni double débit ni solde négatif.
4. **OpenClaw multiutilisateur** : file et navigateur isolés, reprise et vue en direct propre au dossier. Preuve : deux étudiants utilisent le même portail sans partager session, fichier, capture ou événement.
5. **Dashboard admin v1** : accueil, blocages, entonnoir, coûts/crédits et santé, alimentés par des événements fiables. Preuve : sur des scénarios de test, l'admin identifie un portail défaillant, un coût excessif et une réservation bloquée, puis ouvre la bonne fiche sans chercher dans les logs.
6. **Paiement éventuel** : seulement après mesure de parcours réels, conformité du journal, rapprochement et politique de remboursement. La réussite de l'inscription libre ne suffit pas à ouvrir les ventes.

**Définition de « prêt pour de vrais étudiants » :** inscription sans intervention, données et navigateur isolés, CV et candidature conservés après redémarrage, e-mails de compte délivrés, crédits exacts, sauvegarde restaurée en test, dashboard admin capable de signaler les incidents sans exposer les documents privés.

## 7. État de la réalisation (décembre 2026)

Fait : étapes 1, 2, 3 et 5. L'étape 4 (OpenClaw multi-utilisateur) reste à faire ; en attendant, l'agent est **réservé aux comptes que l'admin ouvre**.

- **Comptes** : inscription libre avec consentement, adresse confirmée par lien à usage unique (24 h, jeton haché, dans le fragment `#jeton=` pour ne pas apparaître dans les journaux), Argon2id (m = 19 Mio, t = 2, p = 1), phrase de passe de 15 caractères minimum, refus des mots de passe courants, contenant l'adresse ou présents dans des fuites connues (Have I Been Pwned, k-anonymat). Réponses neutres à l'inscription, à la connexion et au mot de passe oublié. Limitation des tentatives par adresse IP et par adresse e-mail.
- **Sessions** : jeton opaque haché en base, cookie `__Host-3abd` (Secure, HttpOnly, SameSite=Lax ; 7 jours d'inactivité, 30 jours maximum), jeton CSRF exigé sur toute action, requêtes d'un autre site refusées. Déconnexion de tous les appareils ; changement ou réinitialisation du mot de passe ferment les autres sessions.
- **Compte** : profil de candidature (remplace le profil fictif), liste « Pour bien démarrer », export JSON, suppression définitive (données effacées, ligne anonyme gardée pour les statistiques).
- **Données** : PostgreSQL pour `users`, `admins`, `sessions`, `email_tokens`, `admin_audit`, `events`, `email_log`. Chaque étudiant a son propre dossier `DATA_DIR/users/<id>/` (dossiers, CV, lettres, photo, crédits, profil) ; l'identifiant vient toujours de la session. Les coûts des modèles sont imputés au bon étudiant par un contexte asynchrone.
- **Crédits** : solde par étudiant, bonus de bienvenue unique après confirmation de l'adresse, atomique, avec plafond global (`CREDIT_WELCOME_GLOBAL_CAP`).
- **Migration** : au premier démarrage, les données du prototype sont sauvegardées dans `DATA_DIR/backups/` puis rattachées au compte de démonstration (adresse confirmée, agent ouvert).
- **Admin** (`/admin`) : compte créé au démarrage, cookie séparé `__Host-3abd-admin` (SameSite=Strict, 30 min d'inactivité, 8 h maximum), double authentification TOTP obligatoire (enrôlement par QR code à la première connexion, secret chiffré AES-256-GCM, codes non réutilisables), nouvelle session après le second facteur. Sections : Vue d'ensemble (à traiter, indicateurs avec dénominateur, argent, santé), Parcours (entonnoir 7/30/90 jours et blocages), Candidatures, Crédits et coûts, Étudiants (adresses masquées), Journal. Actions avec motif obligatoire, toutes au journal : afficher une adresse, valider une adresse à la main, renvoyer l'e-mail, ouvrir ou fermer l'agent, offrir ou rembourser des crédits, suspendre ou réactiver. Chaque consultation est aussi journalisée.

**Écarts assumés par rapport au plan**

- Documents (CV, lettres, dossiers) encore en fichiers JSON par étudiant, pas en tables PostgreSQL : isolés par dossier, migration en base prévue avec l'étape 4.
- Un seul navigateur pour l'agent : file commune ; le bureau distant et les captures ne sont visibles que par l'étudiant dont l'agent travaille ou qui a la main (connexion VNC coupée dès que le navigateur change d'étudiant). Les cookies des portails restent partagés dans ce navigateur : c'est la raison pour laquelle l'agent n'est ouvert qu'aux comptes choisis par l'admin.
- Sans `RESEND_API_KEY`, aucun e-mail ne part : l'admin valide l'adresse à la main avec un motif, et le mot de passe oublié passe par l'équipe.
- Pas encore de RLS PostgreSQL ni de MFA facultative pour les étudiants.

## 8. Une machine par étudiant (étape 4)

Chaque compte dont l'admin ouvre l'agent reçoit sa **machine** : deux services Railway créés par le dashboard via l'API Railway (`RAILWAY_API_TOKEN`).

- `cell-<id>-browser` : Chrome, bureau distant et dépôt de fichiers (dossier `browser/` du dépôt), disque `/data` (profil Chrome : la connexion Google et les cookies des portails restent sur la machine de l'étudiant).
- `cell-<id>-agent` : OpenClaw (même image et mêmes réglages que le service d'origine), disque `/data`, jeton propre à la machine, outils limités au navigateur de **sa** machine.

**Cloisonnement.** Le réseau privé Railway est commun à tout le projet : le navigateur d'une machine n'accepte donc que son agent et le dashboard (`ALLOWED_HOSTS`, vérifié sur le bureau distant, le relais CDP et le dépôt de fichiers). Le dashboard ne relie un étudiant qu'à sa propre machine ; l'admin voit l'état de la machine, jamais son écran. Les jetons des machines sont chiffrés en base et n'apparaissent ni dans le cockpit ni dans les journaux.

**Coût.** Une machine s'arrête après `CELL_IDLE_STOP_MIN` minutes sans activité (30 par défaut) et redémarre au lancement de l'agent ou quand l'étudiant ouvre « Ma machine » (une à deux minutes). Au plus `CELL_MAX_AWAKE` machines allumées (3) : au-delà, la moins récemment utilisée qui ne travaille pas est arrêtée. `CELL_MAX_TOTAL` (50) limite le nombre de machines.

**Cycle de vie.** Ouvrir l'agent crée la machine (5 à 10 minutes la première fois) ; fermer l'agent l'arrête sans l'effacer ; « Effacer la machine » (admin) et la suppression du compte suppriment ses services et ses disques. Le compte de démonstration garde la machine d'origine (services `OpenClaw` et `browser`).

**Page « Ma machine ».** L'étudiant y démarre son navigateur et s'y connecte lui-même à Google : ce qu'il tape va au navigateur, jamais au modèle.

**Variables du dashboard** : `RAILWAY_API_TOKEN` (jeton d'équipe Railway, saisi par toi), `CELL_IDLE_STOP_MIN`, `CELL_MAX_AWAKE`, `CELL_MAX_TOTAL`, `CELL_AGENT_IMAGE`, `CELL_AGENT_MODEL`, `CELL_BROWSER_REPO`, `CELL_BROWSER_BRANCH`.
