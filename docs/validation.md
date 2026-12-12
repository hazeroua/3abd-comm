# Plan de validation du workflow

## 1. Tester la compréhension avant l'automatisation

Préparer des maquettes simples du message Telegram, de la configuration, de la revue et du suivi. Faire parcourir à des étudiants en commerce une offre de stage et une offre d'alternance. Leur demander d'expliquer avec leurs mots : ce que lance Postuler, ce qu'ils approuvent, ce qui a été envoyé et quoi faire si 3abd s'arrête.

Noter les incompréhensions et les mots qui prêtent à confusion. Corriger le parcours et les libellés avant de figer les écrans.

## 2. Essai accompagné sur de vraies offres

Avec quelques étudiants volontaires, envoyer des offres choisies et dédupliquées, préparer le dossier avec leur CV et leurs modèles, faire relire puis suivre la candidature. Les étapes non encore automatisées peuvent être réalisées par l'équipe. Ne jamais présenter ces étapes comme une capacité déjà acquise par l'agent.

Observer le temps jusqu'à la première offre utile, les offres rejetées, le nombre de retours sur CV et messages, le temps de revue, les questions manquantes et les abandons. Conserver les raisons, pas seulement les clics.

## 3. Essai OpenClaw sur portails compatibles

Installer et configurer OpenClaw dans un environnement isolé. Tester des formulaires différents, sans séquence de clics écrite pour chacun : champ inattendu, pièce jointe, navigation entre pages, connexion ou vérification. Vérifier que l'agent observe après chaque action et que 3abd peut bloquer la soumission jusqu'à la validation. Tester un formulaire modifié après validation.

Un portail dont la dernière action ne peut pas être contrôlée suit le chemin d'envoi manuel. Un portail qui interdit cette automatisation sort du périmètre automatique du pilote.

## 4. Tester les sorties difficiles

| Situation | Résultat attendu |
|---|---|
| Information absente | Question précise, dossier en attente, aucune donnée inventée. |
| Connexion ou vérification | Reprise praticable par l'étudiant ou envoi manuel guidé. |
| CV ou réponse modifié après validation | Nouvelle revue obligatoire. |
| Clic d'envoi possible, aucun reçu | Envoi incertain ; aucune seconde soumission automatique. |
| Notification répétée ou redémarrage | Une offre et un dossier uniques ; historique conservé. |
| Deux comptes étudiants | Aucun partage de session, fichier ou information sensible. |

## Décision de passage au MVP

Passer à l'épic 5 lorsque le parcours est compris sans assistance orale, qu'un essai complet a révélé et résolu ses blocages majeurs, et que la preuve OpenClaw distingue clairement soumission sûre, action humaine et résultat incertain. Documenter les portails et cas exclus. Si ce seuil n'est pas atteint, modifier le processus avant d'agrandir le produit.
