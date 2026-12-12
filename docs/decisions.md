# Décisions, hypothèses et risques

## Choix exprimés pour le produit

| Sujet | Décision de travail |
|---|---|
| Public initial | Étudiants en commerce cherchant un stage ou une alternance. |
| Déclencheur | 3abd propose l'offre sur Telegram ; l'étudiant appuie sur Postuler, sans copier de lien. |
| Documents | Profil, CV, modèle de lettre et modèle d'e-mail travaillés avec l'agent par allers-retours, à la configuration et plus tard. |
| Navigateur | OpenClaw observe et choisit les actions sur la page réelle ; pas de script de clics préécrit par portail. |
| Envoi | Revue du contenu exact et validation explicite avant toute soumission automatique. |
| Suivi | Dashboard central, Telegram pour les propositions et alertes ; preuve conservée si le dépôt est confirmé. |
| Priorité | Vérifier le workflow complet avant de développer toute la plateforme. |

## Failles à traiter dès la validation

1. **Bouton ambigu sur un portail.** « Continuer » peut soumettre. Le contrôle final doit être technique et testé portail par portail. Si impossible, l'étudiant effectue le dernier geste.
2. **Session distante inutilisable en cas de blocage.** Une alerte « Connecte-toi » ne suffit pas si l'étudiant ne peut pas accéder à la session concernée. Tester une reprise réelle et prévoir un envoi manuel guidé.
3. **Isolement des étudiants.** Un navigateur, une session ou un Gateway partagé sans frontière de confiance appropriée peut exposer CV et comptes. Vérifier l'architecture d'isolation avant plusieurs utilisateurs.
4. **Preuve insuffisante.** Une page changée après le clic ne signifie pas que le recruteur a reçu le dossier. Définir les niveaux de preuve et afficher « envoi incertain » quand il manque un reçu exploitable.
5. **Doublons et tentatives répétées.** Un message Telegram livré deux fois ou un redémarrage ne doit pas créer deux dossiers ou deux dépôts. Conserver des identifiants persistants pour offres, dossiers, validations et tentatives.
6. **Offres peu pertinentes pour le commerce.** Les intitulés sont larges. Tester les raisons de recommandation et les corrections de préférence avec les étudiants, avant d'augmenter le volume.
7. **Configuration trop longue.** Obtenir rapidement des propositions d'offres avec les préférences minimales ; demander le CV validé au moment nécessaire pour déposer.
8. **Droits des portails et données personnelles.** Vérifier les conditions d'usage des sources et portails retenus, puis la collecte, la conservation et l'accès aux données étudiantes. Aucun accès de l'école aux CV individuels n'est présumé.

## Questions encore ouvertes

- Quels premiers métiers, écoles et types de contrats représentent le mieux le pilote ?
- Quelles sources d'offres et quels portails autorisent le parcours envisagé ?
- Quelle fréquence et combien d'offres Telegram restent utiles sans bruit ?
- Quelle preuve précise accepter pour chaque portail pilote : référence, écran de confirmation, e-mail de réception ?
- Quel mode de reprise distant est réellement utilisable par un étudiant sur téléphone ?
- Quelle partie du dossier doit rester fixe dans les modèles personnels, et quelle partie peut varier selon l'offre ?

Ces questions sont à trancher par les tests du [plan de validation](validation.md), puis à inscrire ici comme décisions datées.
