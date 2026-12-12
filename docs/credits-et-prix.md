# Crédits 3abd : coûts, prix étudiants et marge

**État du rapport : 12 décembre 2026.** Proposition économique pour le pilote, pas un tarif déjà activé. Tous les prix fournisseurs ci-dessous sont publics et peuvent changer ; vérifier les pages liées avant la mise en vente. Les calculs utilisent **1 USD = 1 EUR comme hypothèse prudente de budget**, pas comme taux de change constaté. Ils excluent les remises de cache, Batch et les éventuels frais d'outils hébergés.

## Décision proposée

Vendre des **crédits 3abd**, avec un prix en euros visible à côté de chaque action. Les crédits représentent un droit d'usage de 3abd, **pas** des tokens d'un fournisseur : l'étudiant doit comprendre ce qu'il obtient sans suivre GPT, Claude ou DeepSeek. La grille de départ est **250 crédits (environ 2,50 € au tarif facial) pour un dossier complet**, puis ajustement après mesure de vraies candidatures. Les fonctions locales (diagnostic de lisibilité du PDF, photo et aperçu) restent gratuites.

Pour lancer vite et réduire le risque, garder **Claude Sonnet 5.5** comme référence de qualité pour OpenClaw et la rédaction actuelle. Tester ensuite GPT‑5.4 mini et DeepSeek Flash/Pro sur les mêmes portails et les mêmes dossiers anonymisés. Un modèle moins cher n'est intéressant que s'il ne multiplie pas les échecs, les corrections et les interventions humaines. Ne pas changer le modèle d'un dossier en cours sans l'enregistrer dans son journal.

## 1. Ce que 3abd consomme aujourd'hui

Le dashboard appelle directement l'API Anthropic pour lire la fiche d'un CV, choisir un CV, en générer un autre, rédiger des lettres et analyser les retours. Son modèle par défaut est `claude-sonnet-5-5` (`app/server.mjs`, `app/lib/llm.mjs`). OpenClaw utilise aussi `anthropic/claude-sonnet-5-5` dans la [configuration documentée](openclaw-installation.md). Il décide de la navigation du portail ; ses tours peuvent être beaucoup plus longs qu'une lettre. Le diagnostic ATS, la mise en page PDF et le détourage de photo sont locaux : ils consomment du calcul Railway, pas de tokens API. La bibliothèque de lettres n'est pas encore reliée à l'envoi du portail : le coût d'un « dossier complet » décrit le **parcours cible**, pas une fonction vendue aujourd'hui.

**Limite de mesure actuelle :** `app/lib/llm.mjs` renvoie les compteurs d'usage Anthropic, mais les services CV et lettres ne les stockent pas. `app/lib/gateway.mjs` n'enregistre pas l'usage des tours OpenClaw. Il n'y a pas de journal de coût par dossier. Les chiffres ci-dessous sont donc des **scénarios**, pas une facture observée. Ne pas lancer un solde payant avant d'avoir ce compteur et un plafond d'agent fiables.

## 2. Prix API comparés

USD par **million de tokens**, entrée non cachée / sortie, prix standard synchrone. Les images de PDF, les appels d'outils payants et les taxes ne sont pas inclus dans le tableau.

| Fournisseur et modèle | Entrée | Sortie | Lecture pour 3abd |
|---|---:|---:|---|
| [Claude Sonnet 5.5](https://platform.claude.com/docs/en/models/sonnet-5-5/overview) | 2,00 $ | 10,00 $ | Référence actuelle pour CV, lettres et agent. |
| [Claude Haiku 4.5](https://platform.claude.com/docs/en/about-claude/pricing) | 1,00 $ | 5,00 $ | Candidat pour extraction et tâches simples, après contrôle qualité. |
| [GPT‑5.4 mini](https://developers.openai.com/api/docs/models/gpt-5.4-mini) | 0,75 $ | 4,50 $ | Candidat pour navigation et rédaction ; nécessite un adaptateur dans le dashboard. |
| [GPT‑5.2](https://developers.openai.com/api/docs/models/gpt-5.2) | 1,75 $ | 14,00 $ | Sortie plus coûteuse que Sonnet 5.5 ; intérêt à démontrer par la qualité. |
| [DeepSeek Flash](https://api-docs.deepseek.com/quick_start/pricing/) — heures de pointe | 0,30 $ | 1,20 $ | Le moins cher du tableau ; qualité et compatibilité à tester. |
| DeepSeek Flash — hors pointe | 0,15 $ | 0,60 $ | Tarif variable selon l'horaire ; ne pas construire la marge sur ce minimum. |
| [DeepSeek V4 Pro](https://api-docs.deepseek.com/quick_start/pricing/) — heures de pointe | 1,32 $ | 3,96 $ | Autre candidat, avec tarif variable. |

DeepSeek indique les plages de pointe sur sa [page de prix](https://api-docs.deepseek.com/quick_start/pricing/) ; le barème doit être budgété au **tarif de pointe**. Le code actuel utilise le format Anthropic avec sortie JSON structurée : la compatibilité réelle de GPT et DeepSeek avec les schémas, le PDF et les outils d'OpenClaw reste à vérifier. Les prix de cache sont exclus pour éviter de promettre une économie que 3abd n'a pas encore mesurée.

### Même tâche, prix API théorique

Hypothèses **à mesurer** : une lettre = 8 000 tokens d'entrée et 1 500 de sortie ; une navigation ordinaire = 120 000 d'entrée et 12 000 de sortie ; une navigation longue = 400 000 et 40 000. Formule : `entrée × prix_entrée / 1 000 000 + sortie × prix_sortie / 1 000 000`.

| Modèle | Lettre | Navigation ordinaire | Navigation longue |
|---|---:|---:|---:|
| Claude Sonnet 5.5 | 0,031 $ | 0,360 $ | 1,200 $ |
| GPT‑5.4 mini | 0,013 $ | 0,144 $ | 0,480 $ |
| DeepSeek Flash, pointe | 0,004 $ | 0,050 $ | 0,168 $ |
| DeepSeek V4 Pro, pointe | 0,016 $ | 0,206 $ | 0,686 $ |

Ces chiffres comparent **un même volume de tokens**, pas un même taux de réussite. Un agent bon marché qui recommence trois fois peut coûter plus cher et fatiguer l'étudiant. La longueur des captures et des pages, les tokens de raisonnement, les vérifications et les retours peuvent faire augmenter la facture.

## 3. Railway, paiement et coût réel d'un dossier

[Railway](https://railway.com/pricing) affiche 5 $/mois minimum pour Hobby, inclus dans l'usage, puis facture la mémoire, le CPU, les volumes et le trafic. Le 12 décembre 2026, le connecteur Railway montrait environ **1,35 Go** utilisés par OpenClaw, **0,45 Go** par le navigateur et **0,21 Go** par le dashboard au moment de la mesure. À 0,00000386 $ par Go·seconde de mémoire, **2,01 Go continus représenteraient environ 20 $ sur 30 jours**, avant CPU, volume et trafic. Ce n'est pas la facture du mois : les services redémarrent et la mémoire varie. Prévoir provisoirement **25 à 35 $/mois** d'infrastructure fixe pour le pilote, à remplacer par la facture Railway réelle.

Pour un paiement par carte standard de l'EEE en France, [Stripe annonce 1,5 % + 0,25 € par transaction](https://stripe.com/fr/pricing). Le terme fixe pénalise les achats de quelques centimes : mieux vaut des packs que payer une lettre une par une. En exemple prudent, le calcul de marge suppose un prix affiché TTC avec une TVA de **20 %** ; le [taux normal français est de 20 %](https://www.impots.gouv.fr/international-professionnel/fiscalite-des-entreprises), mais le régime réellement applicable à 3abd doit être vérifié avant vente. Ce calcul ne remplace ni un devis de paiement ni un avis fiscal.

**Scénario de dossier complet avec Sonnet 5.5 :** navigation ordinaire 0,36 $ ; fiche de CV 0,08 $ ; CV adapté 0,04 $ ; lettre avec deux passes de retour environ 0,14 $ ; choix/contrôles IA 0,02 $ ; calcul et réseau variables estimés 0,06 $. Total arrondi **0,70 $**. Pour un parcours long, retenir provisoirement **1,64 $**. Les deux valeurs sont des hypothèses de pilotage ; la qualité de l'offre, le nombre de pages et les reprises les feront varier.

## 4. Barème de crédits pour un pilote

**Référence : 100 crédits ≈ 1 €**, mais le prix réel du pack va de **1,18 € à 1,00 € par 100 crédits** selon sa taille. Un dossier de 250 crédits revient donc à environ **2,95 € à 2,49 €**. L'interface montre toujours le coût en crédits **et son équivalent en euros du pack acheté**. Les crédits achetés ne sont pas des gains financiers et ne s'échangent pas contre de l'argent.

| Action visible | Crédits proposés | Règle de facturation |
|---|---:|---|
| Diagnostic du PDF, import sans IA, aperçu, photo locale | 0 | Valeur gratuite et utile même sans achat. |
| Fiche IA d'un CV importé | 10 | Une fois par CV ; correction manuelle gratuite. |
| Nouveau CV adapté | 20 | Débit sur PDF utilisable ; échec technique remboursé. |
| Lettre + jusqu'à deux révisions et retours sur le prompt | 30 | Les exemples et l'édition manuelle du prompt sont gratuits. |
| Navigation OpenClaw d'une offre | 190 | Préparation et une tentative d'envoi après validation ; arrêt automatique au plafond de coût. |
| **Premier dossier avec CV nouveau à adapter** | **250** | 10 + 20 + 30 + 190. Sans adaptation ou avec lettre déjà prête, coût inférieur. |

La navigation est la seule part à forte variance. **Réserver 190 crédits avant de démarrer**, puis surveiller son coût réel. Avant que le coût du modèle pour cette navigation atteigne **1,20 $**, l'agent doit s'arrêter proprement et demander à l'étudiant s'il veut poursuivre avec un prix additionnel annoncé. Jamais de solde négatif, jamais de nouvelle facturation automatique après un échec du portail ou un redémarrage. Les corrections dues à un bug 3abd sont gratuites. Une vérification e-mail ou un CAPTCHA fait par l'étudiant n'ajoute pas de crédits.

Les prix ci-dessus sont un **barème de test** : il faut mesurer 30 à 50 parcours réels avant de le publier. Le plafond de 1,20 $ n'est applicable que si l'usage du Gateway est observable assez tôt pour stopper l'agent ; sinon, limiter provisoirement le nombre de tours et la durée, ou ne pas vendre la navigation.

### Packs proposés

| Pack | Prix affiché TTC | Crédits | Dossiers complets indicatifs |
|---|---:|---:|---:|
| Découverte | 5,90 € | 500 | 2 |
| Recherche | 12,90 € | 1 200 | 4,8 |
| Intensif | 24,90 € | 2 500 | 10 |

Le pack indique les **crédits exacts** et les actions réalisables ; « 4,8 dossiers » est une équivalence de calcul, pas une promesse de fraction de candidature. Garder les crédits payés sans date d'expiration arbitraire et afficher le solde restant. Les crédits promotionnels doivent apparaître séparément.

### Marge indicative, pas bénéfice net

Hypothèses : TVA 20 % applicable, carte EEE Stripe à 1,5 % + 0,25 €, 250 crédits par dossier, 1 USD = 1 EUR pour le budget, coût variable de 0,70 € ordinaire / 1,64 € long. `Recette disponible = prix TTC / 1,20 − frais Stripe`, puis répartition sur les dossiers couverts par le pack.

| Pack | Recette après TVA hypothétique et Stripe | Recette par dossier de 250 crédits | Reste par dossier ordinaire | Reste par dossier long |
|---|---:|---:|---:|---:|
| Découverte | 4,58 € | 2,29 € | 1,59 € | 0,65 € |
| Recherche | 10,31 € | 2,15 € | 1,45 € | 0,51 € |
| Intensif | 20,13 € | 2,01 € | 1,31 € | 0,37 € |

Le « reste » doit encore payer l'infrastructure fixe, le support, les remboursements, la fraude, les impôts sur le résultat et l'acquisition d'étudiants. À **25 à 35 € de coûts fixes mensuels** et avec le pack Intensif, il faudrait environ **20 à 27 dossiers ordinaires payés par mois** pour couvrir seulement ces coûts fixes (`coût fixe / 1,31`, arrondi au supérieur). Si les parcours sont longs ou l'usage est mal plafonné, ce seuil monte. C'est pourquoi la marge ne doit pas être annoncée comme garantie.

## 5. Comment les étudiants et 3abd y gagnent

- **Étudiant :** essai utile sans carte, coût connu avant chaque action, retours gratuits sur ses propres textes, reprise sans deuxième paiement quand l'agent attend une vérification, remboursement des erreurs techniques, aucun pourcentage fictif de « chances ATS ». L'objectif est de lui économiser la préparation répétitive, sans lui promettre un entretien.
- **3abd :** vendre un résultat compréhensible plutôt que des tokens opaques, grouper les paiements pour réduire le coût fixe Stripe, limiter la dépense de l'agent, conserver une marge sur les parcours ordinaires et savoir quand un portail n'est pas rentable.
- **Pilote :** permettre l'[inscription libre](comptes-et-admin.md), puis attribuer les crédits de bienvenue une fois par compte vérifié, avec un plafond global de dépense et des contrôles contre les créations abusives. À 100 dossiers gratuits, l'enveloppe variable hypothétique est d'environ 70 € en scénario ordinaire, jusqu'à 164 € en scénario long, hors infrastructure. C'est une dépense d'apprentissage, pas une offre gratuite illimitée.

Les monnaies virtuelles peuvent masquer le coût réel ou laisser des soldes inutilisés ; la [DGCCRF recommande de ramener les packs en euros et de comparer les coûts](https://www.economie.gouv.fr/dgccrf/les-fiches-pratiques/jeux-video-les-bons-reflexes-avant-de-jouer-et-dacheter). Le système de crédits de 3abd doit donc **simplifier la facturation, pas cacher le prix**. Les conditions de remboursement et de rétractation des achats à distance doivent être définies avant encaissement, selon les [règles rappelées par la DGCCRF](https://www.economie.gouv.fr/particuliers/mes-droits-conso/bien-consommer/vente-distance-tout-savoir-sur-votre-droit-de-retractation).

## 6. Implémentation nécessaire avant paiement

1. **Mesurer :** pour chaque appel CV/lettre, enregistrer modèle, version, tokens d'entrée/sortie/cache, prix fournisseur en vigueur, dossier et identifiant d'appel. Pour OpenClaw, obtenir l'usage effectif de tous les tours et sous-appels depuis le Gateway ou les relevés fournisseur. Les captures non facturées par un modèle doivent rester désactivées. Un tableau interne montre coût par dossier, médiane, 90e percentile, échecs et reprises.
2. **Tester les modèles :** même jeu de 20 à 30 portails et de lettres en français, sans envoi réel pendant l'évaluation. Mesurer réussite, fidélité des faits, intervention humaine, coût et temps. Choisir le modèle de chaque tâche sur ce résultat, pas sur le seul prix au million de tokens. Vérifier la compatibilité JSON/PDF et les modalités de traitement des CV.
3. **Stocker les crédits dans PostgreSQL :** journal immuable `achat`, `bonus`, `réservation`, `débit`, `libération`, `remboursement`, avec identifiants idempotents. Le solde est calculé côté serveur dans une transaction ; le JSON actuel du prototype ne convient pas à plusieurs étudiants ou à de l'argent.
4. **Réserver puis solder :** afficher le tarif et réserver avant le lancement ; débiter une seule fois après une sortie exploitable, libérer la réservation si rien d'utilisable n'a été produit, rembourser automatiquement un bug connu. Un même dossier ou webhook Stripe rejoué ne doit jamais créditer/débiter deux fois. Une demande de crédits supplémentaires exige une décision explicite avant que l'agent continue.
5. **Paiement et contrôle :** packs affichés TTC, webhook signé, rapprochement quotidien des paiements/solde, plafonds fournisseur et Railway, alertes sur coût par dossier et marge négative, export des opérations et traitement du remboursement. Séparer crédits achetés et crédits promotionnels ; ne pas expirer les premiers silencieusement.

**Décision de lancement :** conserver ce barème comme hypothèse, mesurer au moins 30 dossiers complets, calculer le 90e percentile du coût, puis confirmer ou modifier les 190 crédits de navigation. Tant que 3abd ne sait pas plafonner le coût d'OpenClaw et figer un débit unique par dossier, vendre des crédits exposerait à des pertes et à des erreurs de solde.

## 7. État de l'application pendant le pilote

Le dashboard applique le barème en crédits aux imports analysés par l'IA, aux CV issus d'un texte, aux CV adaptés, aux lettres et à leurs révisions, aux analyses globales des retours et à la navigation OpenClaw. Le prix apparaît sur le bouton avant l'action, puis dans un écran « Mes crédits » avec solde disponible, réservations et historique des débits. Les corrections manuelles, les deux premières révisions et les deux premiers retours globaux d'une famille de lettres sont inclus. Un même lien d'offre rouvre son dossier ; le renvoi d'une requête de lettre avec le même identifiant ne provoque pas de nouveau débit.

Le serveur réserve les crédits avant une action payante et les libère si elle échoue avant de produire un résultat exploitable. Pour la navigation, la réservation dure jusqu'au dossier prêt à relire ; elle est libérée si l'agent s'interrompt ou si l'étudiant annule. La validation de l'envoi ne coûte rien de plus. Le budget de navigation est vérifié entre les tours du Gateway : lorsqu'un usage mesuré atteint 1,20 $, l'agent s'arrête et propose une poursuite annoncée à 100 crédits.

**Limites actuelles :** les crédits de bienvenue (250 par défaut, configurables avec `CREDIT_WELCOME_GRANT`) sont un essai du produit mono-utilisateur. Les packs affichés sont indicatifs et les achats sont désactivés. Le registre est encore dans le fichier JSON du prototype ; il ne convient pas à plusieurs comptes ni aux paiements. Le coût OpenClaw dépend des données d'usage renvoyées par le Gateway ; si elles manquent ou si le modèle change sans mise à jour de `OPENCLAW_BILLING_MODEL`, le plafond monétaire ne peut pas être garanti. Il faut donc achever les points de la section 6 et mesurer des parcours réels avant d'ouvrir la vente.
