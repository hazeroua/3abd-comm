# Connexion Google dans le navigateur de l'agent

> Ancien parcours conservé comme historique. La configuration actuelle est décrite dans [Gmail et comptes des portails](gmail-et-comptes-portails.md).

Objectif : éviter de créer un compte (mot de passe, e-mail de vérification) sur chaque portail, en utilisant « Continuer avec Google » quand le site le propose.

## Ce qui ne marche pas : réutiliser la connexion Google de 3abd

Si l'étudiant se connecte à 3abd avec Google, l'autorisation donnée par Google vaut **pour 3abd uniquement**. Chaque site (portail d'entreprise, plateforme d'emploi…) est un client séparé chez Google, avec sa propre autorisation. Il est impossible de réutiliser le jeton de 3abd pour se connecter ailleurs : c'est une protection voulue par Google.

## Ce qui marche : une session Google dans le Chrome de l'agent

C'est ce que fait n'importe qui sur son propre ordinateur.

1. Pendant la configuration, l'étudiant ouvre « Ma machine » → « Connecter Google ». 3abd ouvre `accounts.google.com` dans le Chrome de sa machine ; il saisit lui-même son mot de passe et sa double authentification dans le bureau distant. Les frappes transitent par le relais du dashboard vers la VM, sans être envoyées au modèle ni journalisées par 3abd.
2. **Chrome garde la session** : son profil est sur le volume du service `browser`, elle survit aux redémarrages.
3. L'étudiant clique « J'ai terminé · Vérifier ». 3abd ouvre temporairement `myaccount.google.com`, vérifie uniquement si le navigateur reste sur ce domaine ou retourne à la page de connexion, ferme l'onglet et conserve le résultat et sa date dans l'espace de l'étudiant. Aucun cookie, jeton, mot de passe ou contenu de compte n'est lu par cette vérification.
4. **Sur chaque site** qui propose « Continuer avec Google », l'agent clique dessus lorsque la session est préparée. Si un seul compte est proposé, il peut le choisir. S'il y en a plusieurs, il rend la main à l'étudiant.
5. **La première fois sur un site**, Google peut afficher un écran d'accord. L'agent s'arrête avec `action_requise` de type `prise_de_main` : **c'est l'étudiant qui valide**.

Gains attendus : moins de mots de passe et d'arrêts sur les portails compatibles. La session peut expirer ou être révoquée par Google ; aucune application ne peut garantir l'absence définitive de reconnexion. L'agent rend alors la main à l'étudiant, sans demander de mot de passe par écrit.

## Points à vérifier et règles

| Sujet | Risque | Règle ou action |
|---|---|---|
| Blocage par Google | Google peut refuser la connexion dans un navigateur piloté par un programme (« Ce navigateur ou cette application ne sont peut-être pas sécurisés »). Notre Chrome est piloté via son interface de débogage. | **À tester en premier**, avec un compte de test, via la prise de main. Si Google bloque, la fonctionnalité est abandonnée ou repensée. |
| Accès au compte | Le navigateur de l'agent aurait accès à tout le compte Google (Gmail, Drive…). | Recommander un **compte Google dédié aux candidatures**. Un navigateur isolé **par étudiant** est obligatoire avant tout pilote à plusieurs. |
| Mot de passe enregistré | Le navigateur de la VM utilise un profil sur disque. | La politique Chromium désactive l'enregistrement des mots de passe et la synchronisation du navigateur. Les cookies de session restent dans le profil persistant du disque. |
| Consentements | Valider un écran d'accord à la place de l'étudiant le met en porte-à-faux avec les règles de Google. | Écrans d'accord, double authentification et alertes de sécurité restent **toujours humains** (prise de main). |
| Lecture de Gmail | Pratique pour récupérer un code de vérification, mais intrusif. | Hors périmètre pour l'instant. À rediscuter explicitement avec l'étudiant si on l'envisage. |
| Déconnexion | L'étudiant doit pouvoir couper l'accès. | Il ouvre « Ma machine » et se déconnecte depuis Google. Une révocation depuis la sécurité de son compte Google reste possible. Le statut 3abd est remis à jour lors de la prochaine vérification. |

## Consigne pour l'agent

- Si le formulaire exige une connexion et propose « Continuer avec Google », utiliser la session préparée plutôt que créer un compte.
- Ne jamais taper un mot de passe Google ni valider un écran d'accord, une double authentification ou une alerte de sécurité : appeler `action_requise` de type `prise_de_main`.
- Si Google demande de se reconnecter, signaler `google_reconnexion` pour retirer le statut « session vérifiée » dans la configuration, puis rendre la main à l'étudiant.
- S'il n'y a pas de session Google, revenir à la création de compte habituelle (avec prise de main pour le mot de passe).

## À ne pas confondre : se connecter à 3abd avec Google

Remplacer le mot de passe du dashboard par « Se connecter avec Google » est une autre fonctionnalité, indépendante, utile quand il y aura plusieurs étudiants.
