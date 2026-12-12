# Décisions, hypothèses et risques

## Choix exprimés pour le produit

| Sujet | Décision de travail |
|---|---|
| Public initial | Étudiants en commerce cherchant un stage ou une alternance. |
| Déclencheur du premier MVP | L'étudiant lance la candidature depuis le dashboard avec le lien de l'offre. |
| Documents | Profil, CV, modèle de lettre et modèle d'e-mail travaillés avec l'agent par allers-retours, à la configuration et plus tard. |
| Lettres de motivation | Bibliothèque d'exemples fournis par l'étudiant, liste de toutes les lettres IA, retours par lettre, prompt global Markdown lisible et modifiable, historique complet des versions et analyse globale de l'évolution. [Détail](lettres-de-motivation.md). |
| Navigateur | OpenClaw observe et choisit les actions sur la page réelle ; le dashboard montre son activité. Pas de script de clics préécrit par portail. |
| Compte portail | OpenClaw peut créer le compte ou se connecter si le site le permet. L'étudiant voit le portail, fournit l'adresse e-mail et le mot de passe du portail dans le dashboard, puis autorise explicitement la création ou la connexion ; les vérifications personnelles restent à sa charge. |
| Envoi | Revue du contenu exact et validation explicite avant toute soumission automatique. |
| Suivi | Dashboard central avec activité de l'agent, actions requises et preuve conservée si le dépôt est confirmé. |
| Priorité | Vérifier le workflow complet avant de développer toute la plateforme. |
| Extension | Veille d'offres et Telegram après le premier MVP. |

## Décisions de parcours retenues pour les maquettes — 12 décembre 2026

| Décision | Conséquence visible |
|---|---|
| **Préparer ma candidature** autorise la lecture, les brouillons et la navigation sans soumission. | L'écran ne présente pas ce bouton comme un envoi. |
| La création d'un compte portail a sa propre autorisation, distincte de l'envoi. | L'étudiant voit le nom du portail et l'e-mail avant de choisir **Créer ce compte** ou **Se connecter**. |
| **Valider ce dossier** porte sur l'offre, le destinataire, les réponses et tous les fichiers exacts. | La revue dépasse le seul CV et la seule lettre ; tout changement matériel redemande une validation. |
| Un clic final ambigu conduit au geste manuel. | L'étudiant reçoit le dossier approuvé et une consigne précise, sans soumission automatique. |
| Une tentative possiblement partie ne se répète jamais automatiquement. | Le statut reste **Envoi incertain** jusqu'à preuve ou vérification explicite. |

Ce sont des règles de produit pour dessiner et tester le parcours. La faisabilité technique du blocage de l'envoi, de la reprise du navigateur et de la manipulation des identifiants reste à démontrer au jalon 3.

## Failles à traiter dès la validation

1. **Bouton ambigu sur un portail.** « Continuer » peut soumettre. Le contrôle final doit être technique et testé portail par portail. Si impossible, l'étudiant effectue le dernier geste.
2. **Session distante inutilisable en cas de blocage.** Une alerte « Connecte-toi » ne suffit pas si l'étudiant ne peut pas accéder à la session concernée. Tester une reprise réelle et prévoir un envoi manuel guidé.
3. **Isolement des étudiants.** Un navigateur, une session ou un Gateway partagé sans frontière de confiance appropriée peut exposer CV et comptes. Vérifier l'architecture d'isolation avant plusieurs utilisateurs.
4. **Preuve insuffisante.** Une page changée après le clic ne signifie pas que le recruteur a reçu le dossier. Définir les niveaux de preuve et afficher « envoi incertain » quand il manque un reçu exploitable.
5. **Doublons et tentatives répétées.** Un lien soumis deux fois ou un redémarrage ne doit pas créer deux dossiers ou deux dépôts. Conserver des identifiants persistants pour offres, dossiers, validations et tentatives.
6. **Offres peu pertinentes pour le commerce.** Les intitulés sont larges. Tester les raisons de recommandation et les corrections de préférence avec les étudiants, avant d'augmenter le volume.
7. **Configuration trop longue.** Permettre de lancer une offre immédiatement, puis guider les allers-retours nécessaires sur le CV et la lettre avant la soumission.
8. **Droits des portails et données personnelles.** Vérifier les conditions d'usage des sources et portails retenus, puis la collecte, la conservation et l'accès aux données étudiantes. Aucun accès de l'école aux CV individuels n'est présumé.
9. **Mot de passe exposé à l'agent ou au suivi.** La saisie dans le dashboard ne doit pas verser le secret au modèle, aux captures ou aux journaux. Tester son usage dans le navigateur, sa conservation chiffrée éventuelle et sa suppression. Ne jamais demander le mot de passe de la boîte mail.

## Questions encore ouvertes

- Quels premiers métiers, écoles et types de contrats représentent le mieux le pilote ?
- Quelles sources d'offres et quels portails autorisent le parcours envisagé ?
- Quels premiers portails couvrent à la fois un compte existant et la création d'un compte nouveau ?
- Après une création de compte, comment l'étudiant retrouvera-t-il ses identifiants, et combien de temps 3abd doit-il conserver le mot de passe chiffré, si nécessaire ?
- Quelle preuve précise accepter pour chaque portail pilote : référence, écran de confirmation, e-mail de réception ?
- Quel mode de reprise distant est réellement utilisable par un étudiant sur téléphone ?
- Sur quels portails le clic final peut-il être techniquement bloqué avant la validation, y compris si un bouton « Continuer » soumet déjà ?
- Quelle partie du dossier doit rester fixe dans les modèles personnels, et quelle partie peut varier selon l'offre ?

Ces questions sont à trancher par les tests du [plan de validation](validation.md), puis à inscrire ici comme décisions datées.
