# Démo interactive du dashboard

Cette démo donne un premier visuel utilisable du workflow 3abd. Elle fonctionne localement, sans compte, sans clé API et sans portail de recrutement.

## Lancer

Avec Node.js installé, depuis la racine du dépôt :

```bash
node demo/server.mjs
```

Ouvrir ensuite **http://127.0.0.1:4173** dans le navigateur. Le port peut être changé avec la variable `DEMO_PORT`.

## Parcours à essayer

1. Dans **Nouvelle candidature**, choisir **Charger un exemple**, puis **Voir l'offre**.
2. Vérifier la fiche et cliquer **Préparer ma candidature**. La progression et la vue du navigateur sont simulées.
3. Dans le scénario avec compte, choisir création ou connexion. Utiliser uniquement des identifiants fictifs. La démo ne conserve ni l'adresse e-mail ni le mot de passe saisis.
4. Simuler la confirmation d'adresse et attendre **À relire**.
5. Lire le CV et la lettre d'exemple, les modifier, enregistrer une nouvelle version, puis **Valider ce dossier**.
6. Consulter le résultat fictif et retrouver le dossier dans **Mes candidatures**. Un deuxième parcours peut choisir le résultat **Envoi incertain**.
7. Relancer la même offre : 3abd rouvre le dossier existant et l'indique, au lieu de créer un doublon.

## Vérification effectuée

Parcours testé de bout en bout dans Chromium, sur grand écran (1366 px) et en vue téléphone (390 px) : création de compte puis confirmation d'adresse, connexion directe, rechargement de la page en cours de dossier, correction du CV (passage en version 2), validation, résultat confirmé et envoi incertain, refus du doublon. Aucune erreur dans la console.

Les dossiers et textes de démonstration sont conservés dans le stockage local du navigateur pour survivre à un rechargement. Ils ne sont jamais envoyés au serveur. Pour repartir de zéro, effacer les données du site `127.0.0.1:4173` dans le navigateur.

## Limites explicites

- **Aucune offre n'est lue sur Internet.** La fiche vient des informations saisies dans le formulaire.
- **Aucun agent ne travaille réellement.** La progression et la vue du navigateur sont des simulations.
- **Le CV et la lettre sont des exemples fictifs**, éditables pour valider l'expérience de revue. Aucun PDF n'est généré ou transmis.
- **Aucun compte portail n'est créé** et aucun e-mail de vérification n'est envoyé.
- **Aucune candidature n'est soumise.** Le reçu et le statut incertain sont fictifs.

Ce découpage permet de valider l'interface et les décisions du parcours avant de brancher l'agent de préparation, le navigateur OpenClaw, les preuves réelles et un stockage multiutilisateur. Les exigences de ces intégrations restent décrites dans le [parcours cible](parcours.md) et les [épics](epics.md).
