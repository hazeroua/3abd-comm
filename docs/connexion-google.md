# Connexion Google dans le navigateur de l'agent

Objectif : éviter de créer un compte (mot de passe, e-mail de vérification) sur chaque portail, en utilisant « Continuer avec Google » quand le site le propose.

## Ce qui ne marche pas : réutiliser la connexion Google de 3abd

Si l'étudiant se connecte à 3abd avec Google, l'autorisation donnée par Google vaut **pour 3abd uniquement**. Chaque site (portail d'entreprise, plateforme d'emploi…) est un client séparé chez Google, avec sa propre autorisation. Il est impossible de réutiliser le jeton de 3abd pour se connecter ailleurs : c'est une protection voulue par Google.

## Ce qui marche : une session Google dans le Chrome de l'agent

C'est ce que fait n'importe qui sur son propre ordinateur.

1. **Une seule fois**, l'étudiant prend la main sur le bureau de l'agent et se connecte à son compte Google dans ce Chrome (mot de passe et double authentification tapés par lui, jamais par l'agent).
2. **Chrome garde la session** : son profil est sur le volume du service `browser`, elle survit aux redémarrages.
3. **Sur chaque site** qui propose « Continuer avec Google », l'agent clique dessus ; Google reconnaît la session et il suffit souvent de choisir le compte.
4. **La première fois sur un site**, Google affiche un écran d'accord (« ce site veut accéder à ton nom et ton e-mail »). L'agent s'arrête avec `action_requise` de type `prise_de_main` : **c'est l'étudiant qui valide**.

Gains : pas de mot de passe par portail, pas d'e-mail de vérification à confirmer sur ces sites, moins d'arrêts.

## Points à vérifier et règles

| Sujet | Risque | Règle ou action |
|---|---|---|
| Blocage par Google | Google peut refuser la connexion dans un navigateur piloté par un programme (« Ce navigateur ou cette application ne sont peut-être pas sécurisés »). Notre Chrome est piloté via son interface de débogage. | **À tester en premier**, avec un compte de test, via la prise de main. Si Google bloque, la fonctionnalité est abandonnée ou repensée. |
| Accès au compte | Le navigateur de l'agent aurait accès à tout le compte Google (Gmail, Drive…). | Recommander un **compte Google dédié aux candidatures**. Un navigateur isolé **par étudiant** est obligatoire avant tout pilote à plusieurs. |
| Consentements | Valider un écran d'accord à la place de l'étudiant le met en porte-à-faux avec les règles de Google. | Écrans d'accord, double authentification et alertes de sécurité restent **toujours humains** (prise de main). |
| Lecture de Gmail | Pratique pour récupérer un code de vérification, mais intrusif. | Hors périmètre pour l'instant. À rediscuter explicitement avec l'étudiant si on l'envisage. |
| Déconnexion | L'étudiant doit pouvoir couper l'accès. | Prévoir un bouton « Déconnecter Google du navigateur de l'agent » (efface la session). |

## Consigne pour l'agent

- Si le formulaire propose « Continuer avec Google » et qu'une session Google existe, l'utiliser plutôt que créer un compte.
- Ne jamais taper un mot de passe Google ni valider un écran d'accord, une double authentification ou une alerte de sécurité : appeler `action_requise` de type `prise_de_main`.
- S'il n'y a pas de session Google, revenir à la création de compte habituelle (avec prise de main pour le mot de passe).

## À ne pas confondre : se connecter à 3abd avec Google

Remplacer le mot de passe du dashboard par « Se connecter avec Google » est une autre fonctionnalité, indépendante, utile quand il y aura plusieurs étudiants.
