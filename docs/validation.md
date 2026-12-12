# Plan de validation du premier MVP

## 1. Tester la compréhension du dashboard

Faire parcourir à des étudiants en commerce une maquette : coller une offre, lancer la préparation, regarder l'activité de l'agent, relire le CV et la lettre, puis suivre le résultat. Leur demander d'expliquer avec leurs mots la différence entre **Préparer ma candidature** et **Valider ce dossier**. Vérifier qu'ils identifient les réponses qui partiront et comprennent un statut « envoi incertain ».

## 2. Essai accompagné sur de vraies offres

Avec quelques étudiants volontaires, traiter de vraies offres de stage et d'alternance. Les tâches pas encore automatisées peuvent être réalisées par l'équipe, en le disant clairement aux participants. Observer les corrections du CV et de la lettre, les informations manquantes, la facilité de la revue, la création éventuelle d'un compte et les points d'abandon.

## 3. Essai OpenClaw sur portails compatibles

Installer et configurer OpenClaw dans un environnement isolé. Tester des formulaires différents, sans séquence de clics écrite pour chacun : champ inattendu, pièce jointe, navigation entre pages, création de compte, connexion et vérification. Vérifier que l'activité affichée correspond à l'état réel du navigateur et masque les secrets. Tester la reprise de la même session après intervention de l'étudiant.

Un portail dont la dernière action ne peut pas être contrôlée suit le chemin d'envoi manuel. Un portail qui interdit cette automatisation sort du périmètre automatique du pilote.

## 4. Tester les sorties difficiles

| Situation | Résultat attendu |
|---|---|
| Information absente | Question précise, dossier en attente, aucune donnée inventée. |
| Compte demandé | E-mail et mot de passe du portail saisis dans le dashboard, sans exposer le secret au modèle ou au suivi. |
| Vérification par e-mail ou CAPTCHA | Action personnelle indiquée, reprise praticable ou chemin manuel. |
| CV, lettre ou réponse modifié après validation | Nouvelle revue obligatoire. |
| Clic d'envoi possible, aucun reçu | Envoi incertain ; aucune seconde soumission automatique. |
| Même lien relancé ou redémarrage | Un dossier et une tentative uniques ; historique conservé. |
| Deux comptes étudiants | Aucun partage de session, fichier ou information sensible. |

## Décision de passage au MVP intégré

Passer à l'épic 5 lorsque le parcours est compris sans assistance orale, qu'un essai complet a révélé et résolu ses blocages majeurs, et que la preuve OpenClaw distingue clairement soumission sûre, action humaine et résultat incertain. Documenter les portails et cas exclus. Si ce seuil n'est pas atteint, modifier le processus avant d'agrandir le produit.
