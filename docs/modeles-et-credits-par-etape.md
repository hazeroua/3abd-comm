# Modèles et crédits par étape

## Fonctionnement

Chaque étudiant choisit un modèle et un niveau de réflexion pour quatre étapes : lecture du PDF, choix et adaptation du CV, lettre, navigation OpenClaw. Les préférences sont conservées dans son espace. Le prix en crédits est affiché avant l'action, puis réservé et débité selon le fonctionnement actuel du portefeuille. Un changement de préférence ne modifie pas les documents déjà créés ni les réservations d'un dossier en cours. Un dossier OpenClaw conserve son modèle et son tarif jusqu'à sa fin ; une relance prend les nouveaux choix.

Le niveau « Automatique » laisse le fournisseur décider. « Rapide », « Équilibrée » et « Approfondie » règlent l'effort quand le modèle le permet. Pour OpenClaw, 3abd envoie le modèle par `x-openclaw-model` et le niveau en tête du message par `/think:<niveau>`. Le champ standard `reasoning` de l'API Responses est ignoré par OpenClaw, donc il n'est pas utilisé. Une continuation composée uniquement de résultats d'outils ne porte pas de nouvelle directive : le niveau choisi au début du dossier reste celui de la session.

## Catalogue pilote

| Étape | Conseil initial | Alternatives |
| --- | --- | --- |
| Lecture d'un CV PDF | Claude Sonnet 5.5, réflexion équilibrée | Claude Opus 5 |
| Choix et adaptation du CV | GPT 5.4 mini ou Claude Opus 5, réflexion équilibrée | Sonnet, GPT 5.2, DeepSeek, Qwen |
| Lettre | DeepSeek Flash ou Claude Opus 5, réflexion équilibrée | Sonnet, GPT, Qwen |
| Navigation | Claude Sonnet 5.5 ou GPT 5.2, réflexion approfondie | Opus, DeepSeek, Qwen |

La lecture du PDF reste limitée à Claude : l'implémentation actuelle transmet le document et son apparence à l'API Messages. Les modèles texte peuvent faire les autres étapes. Les conseils sont des hypothèses produit, à vérifier avec des candidatures réelles et un contrôle humain de la qualité.

## Tarif affiché

Le tarif 3abd est un forfait par action, pas la facture exacte du fournisseur par token. Sonnet avec réflexion automatique garde le barème historique : 10 crédits pour la fiche de CV, 20 pour le CV adapté, 30 pour la lettre et 190 pour la navigation. Les autres modèles ont des coefficients explicites dans `app/lib/models.mjs` ; Opus coûte davantage, les modèles économiques moins. La réflexion rapide réduit le forfait ; les niveaux équilibré et approfondi l'augmentent. Le dashboard recalcule les boutons, le total d'un parcours et l'historique par modèle principal. Un supplément de navigation exige toujours une nouvelle action de l'étudiant. Les dépenses API réelles restent enregistrées séparément pour l'admin quand le fournisseur renvoie les tokens.

Les coefficients sont **des choix de tarification pilote**, non une conversion officielle des tarifs API. Revoir périodiquement les marges, la durée de navigation et les coûts régionaux avant d'ouvrir l'achat de crédits. Sources consultées en décembre 2026 : [Anthropic](https://platform.claude.com/docs/en/about-claude/pricing), [OpenAI](https://platform.openai.com/pricing/), [DeepSeek](https://api-docs.deepseek.com/quick_start/pricing/), [Qwen](https://help.aliyun.com/en/model-studio/qwen3-5-plus).

La création d'un CV à partir d'un texte utilise aussi la lecture de son PDF généré : son prix correspond au plus élevé des forfaits « lecture » et « adaptation » sélectionnés.

## Configuration des fournisseurs

Les clés ne sont jamais demandées à l'étudiant. Sur le service dashboard, configurer `ANTHROPIC_API_KEY`, `OPENAI_API_KEY`, `DEEPSEEK_API_KEY` et/ou `QWEN_API_KEY` selon les fournisseurs activés. Pour la navigation des machines personnelles, ajouter les références Railway `CELL_OPENAI_KEY_REF`, `CELL_DEEPSEEK_KEY_REF` et `CELL_QWEN_KEY_REF`. Les nouvelles machines reçoivent ces références dès leur création ; les machines existantes les synchronisent au prochain réveil. Qwen nécessite le plugin OpenClaw `@openclaw/qwen-provider`, installé au démarrage des machines configurées pour ce fournisseur. Pour la machine de démonstration historique, les clés doivent aussi être configurées sur son service OpenClaw.

Un modèle non configuré est visible mais désactivé dans la page. 3abd refuse côté serveur toute combinaison non autorisée, notamment un modèle texte pour lire un PDF. Les clés des fournisseurs ajoutés et les choix de modèles doivent être validés sur un dossier de test avant d'être proposés à tous les étudiants.

Documentation OpenClaw : [API Responses](https://docs.openclaw.ai/gateway/openresponses-http-api), [niveaux de réflexion](https://docs.openclaw.ai/tools/thinking), [Qwen](https://docs.openclaw.ai/providers/qwen).
