# Épics : prouver le workflow avant de bâtir la plateforme

Le premier MVP commence dans le dashboard avec un lien d'offre. Telegram et la veille sont des extensions ultérieures. Les épics 1 à 4 cherchent les erreurs de parcours et la faisabilité d'OpenClaw avant l'investissement dans une plateforme complète.

| Ordre | Épic | Livrable et critère de sortie |
|---|---|---|
| 1 | **Parcours étudiant et maquettes** | Dashboard minimal dessiné : Nouvelle candidature, activité de l'agent, À relire, Mes candidatures. Des étudiants comprennent que lancer une offre prépare le dossier et que Valider ce dossier autorise l'envoi. |
| 2 | **Essai accompagné de bout en bout** | De vraies offres sont traitées avec quelques étudiants en commerce. L'équipe réalise manuellement ce que les agents ne savent pas encore faire. Les retours sur CV, lettre, compte portail, blocages et suivi sont consignés. |
| 3 | **Preuve OpenClaw sur un vrai portail** | L'agent observe, choisit, agit et montre son activité dans le dashboard. Tester un formulaire non prévu, la création ou connexion de compte, la vérification par e-mail et la reprise de session. |
| 4 | **Contrôle de l'envoi et preuve** | Revue du CV, de la lettre et des réponses exactes, validation invalidée par tout changement matériel, soumission unique lorsque contrôlable, reçu conservé ou statut envoi incertain. |
| 5 | **Dossier et configuration progressive** | Profil factuel, CV et modèle de lettre travaillés avec l'agent en plusieurs passes, versions figées par candidature, mots de passe de portail traités sans exposition au modèle. |
| 6 | **MVP intégré dans le dashboard** | Lien d'offre → agents → activité visible → création/connexion si besoin → revue → envoi → statut et preuve, avec historique durable et navigateur isolé. |
| 7 | **Fiabilité et pilote restreint** | Interruptions, reprises, doublons, isolation des étudiants, droits des portails et compréhension de l'interface vérifiés avec un petit groupe. |
| 8 | **Veille et Telegram** | Offres pertinentes et sans doublon proposées sur Telegram ; le bouton Postuler ouvre le même dossier que le dashboard. Alertes et préférences de fréquence. |

## Premier jalon décisif

Un étudiant lance une offre réelle depuis le dashboard. OpenClaw parcourt un formulaire qui n'a pas été codé à l'avance, avec une activité compréhensible à l'écran. Les agents préparent le CV et la lettre, l'étudiant corrige puis valide le dossier entier, et 3abd distingue une candidature confirmée, une action requise et un envoi incertain. Un essai doit aussi traverser la création d'un compte portail et sa vérification.

L'épic 8 ne bloque aucun des jalons précédents. Les premiers tests peuvent utiliser une aide humaine pour valider l'expérience, mais la preuve technique OpenClaw est nécessaire avant d'affirmer que le navigateur autonome fonctionne.
