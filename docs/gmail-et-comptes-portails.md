# Gmail dans 3abd et comptes des portails

## Parcours retenu

1. L'étudiant connecte Gmail **dans le dashboard 3abd**, via OAuth Google. Il n'a plus à ouvrir Google dans la VM pour cette configuration.
2. Quand un portail exige un compte, OpenClaw observe la page et choisit inscription ou connexion par e-mail. 3abd lui fournit l'adresse Gmail autorisée et crée ou retrouve un compte du portail.
3. 3abd génère un mot de passe aléatoire distinct pour chaque domaine. Il le chiffre dans le coffre de l'étudiant et le saisit directement dans le navigateur. Le mot de passe n'est jamais donné au modèle.
4. Si le portail envoie une confirmation, 3abd cherche uniquement les messages récents adressés au Gmail connecté. Il renvoie à l'agent un lien dont le domaine correspond à celui du portail, ou un code provenant du domaine du portail. L'agent observe la page, confirme, puis poursuit.
5. L'ordre des étapes dépend du portail : inscription, vérification et connexion peuvent se présenter différemment. L'agent décide à partir de la page réelle.

La page « E-mail et accès » affiche la connexion Gmail et les comptes conservés. L'étudiant peut révéler un mot de passe après avoir ressaisi son mot de passe 3abd, supprimer un compte du coffre ou déconnecter Gmail. Supprimer une entrée du coffre ne supprime pas le compte chez le portail.

## Configuration du serveur

Créer dans Google Cloud un client OAuth **Application Web** et déclarer l'URI de retour exacte `https://3abd-dashboard-production.up.railway.app/api/mailbox/callback`. Configurer dans le service dashboard Railway :

État au 14 décembre 2026 : projet Google Cloud `abd-517715` créé sous le compte propriétaire, client OAuth Web « 3abd Dashboard » créé, Gmail API activée et `gmail.readonly` déclarée. Le projet est en mode **Test** et seul le compte propriétaire figure parmi les utilisateurs de test. Les trois variables OAuth ci-dessous sont **préparées dans Railway**, sans déploiement. La PR de l'application reste en brouillon.

| Variable | Valeur |
| --- | --- |
| `GOOGLE_OAUTH_CLIENT_ID` | ID du client OAuth Web |
| `GOOGLE_OAUTH_CLIENT_SECRET` | Secret du client OAuth Web |
| `GOOGLE_OAUTH_REDIRECT_URI` | URI de retour exacte ci-dessus |
| `SECRETS_KEY` | Clé stable et aléatoire si elle est **déjà utilisée**. Si elle est absente, 3abd utilise `SESSION_SECRET` : ne pas ajouter une nouvelle `SECRETS_KEY` sans migrer les secrets existants des machines. |

Le seul accès demandé est `gmail.readonly`. Cette portée autorise la lecture de **toute la boîte Gmail**, même si le code ne recherche que les messages récents de confirmation. Google la classe comme **restreinte** : l'ouverture à tous les étudiants exige une vérification OAuth et, pour un accès depuis le serveur 3abd, une évaluation de sécurité annuelle. Tant que les identifiants OAuth ne sont pas configurés, l'interface indique que la connexion Gmail n'est pas disponible. Un client OAuth en mode test ne constitue pas une connexion durable en production.

Le jeton de renouvellement Gmail est chiffré sur le volume du dashboard. L'agent ne reçoit ni ce jeton ni le contenu complet de la boîte. Les mots de passe des portails sont chiffrés sur le même volume et isolés par compte étudiant.

## Limites et reprise

- L'accès Gmail **ne remplace pas** « Continuer avec Google » sur un portail. Si c'est la seule méthode offerte, l'agent demande une prise de main.
- Un lien de confirmation sur un autre domaine que le portail n'est pas suivi automatiquement ; l'étudiant est averti. Certains portails utilisent un prestataire externe et nécessiteront une règle vérifiée pour ce prestataire.
- SMS, double authentification du portail, code de sécurité Google et engagements personnels restent des actions de l'étudiant.
- Si l'accès Gmail est révoqué ou si le message n'arrive pas, le dossier reste en attente d'une action précise. Aucun second envoi de candidature ne part automatiquement après un résultat incertain.

## Deux voies de connexion, au choix de l'agent

- **Gmail dans 3abd** (recommandé) : comptes e-mail + mot de passe créés par l'agent, confirmations lues dans Gmail.
- **« Continuer avec Google » dans la machine** (optionnel, page « Ma machine ») : l'étudiant se connecte une fois à Google dans le navigateur de sa machine ; l'agent l'utilise quand un portail le propose.

L'agent reçoit au départ de chaque dossier l'état des deux voies et choisit selon la page. Sans aucune des deux, il demande à l'étudiant de connecter son e-mail. L'agent de la bulle voit ces accès avec l'outil `acces_lister` (sans mot de passe ni jeton).

## Mode Test de Google

Tant que le projet Google Cloud est en mode Test, seuls les utilisateurs de test déclarés peuvent relier Gmail, et l'accès expire au bout de 7 jours. 3abd le détecte (refus du renouvellement), l'affiche dans « E-mail et accès » avec un bouton « Reconnecter Gmail », et l'agent demande une action au lieu d'échouer en boucle.
