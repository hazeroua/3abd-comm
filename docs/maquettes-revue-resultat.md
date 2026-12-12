# Jalon 1 — Maquettes de la revue et du résultat

Ces maquettes de basse fidélité prolongent le [lancement et le suivi](maquettes-lancement-suivi.md). Elles utilisent le même exemple fictif : un stage d'assistant marketing chez « Nova Conseil ». Elles décrivent ce que l'étudiant voit et décide ; elles ne démontrent pas encore la capacité technique d'un portail à bloquer l'envoi.

## Parcourir les écrans

[I. À relire](#i-à-relire) → [J. Dossier exact](#j-dossier-exact) → [J1. Aperçu des pièces](#j1-aperçu-des-pièces) ou [K. Demander une correction](#k-demander-une-correction) → [J. Dossier exact](#j-dossier-exact) → [L. Envoi en cours](#l-envoi-en-cours) → [P. Confirmé](#p-confirmé) ou [Q. Envoi incertain](#q-envoi-incertain).

Après validation, un changement mène à [M. Nouvelle revue](#m-nouvelle-revue). Un dernier clic non contrôlable mène à [N. Envoi manuel](#n-envoi-manuel). Un arrêt certain avant l'envoi mène à [O. Échec avant envoi](#o-échec-avant-envoi). Tous les résultats sont visibles dans [R. Mes candidatures](#r-mes-candidatures).

```mermaid
flowchart LR
  I[À relire] --> J[Dossier exact]
  J --> J1[Aperçu CV et lettre]
  J1 --> J
  J1 --> K
  J --> K[Correction demandée]
  K --> J
  J --> L[Validation et contrôle final]
  L --> M[Changement détecté]
  M --> J
  L --> N[Geste final manuel]
  L --> O[Échec avant envoi]
  L --> P[Confirmé avec reçu]
  L --> Q[Envoi incertain]
  N --> P
  N --> Q
  O --> R[Mes candidatures]
  P --> R
  Q --> R
```

## I. À relire

```text
┌──────────────────────────────────────────────────────────────┐
│ 3abd           Nouvelle candidature  À relire  Mes candidatures│
├──────────────────────────────────────────────────────────────┤
│ À relire                                                     │
│ Un dossier attend ta décision.                               │
│                                                              │
│ Assistant marketing · Nova Conseil                 À relire  │
│ Stage · Paris                                                 │
│ CV et lettre prêts · Formulaire rempli                       │
│ [ Relire ce dossier ]                                        │
│                                                              │
│ Aucune candidature n'a encore été envoyée.                   │
└──────────────────────────────────────────────────────────────┘
```

**Action :** `Relire ce dossier` ouvre [J](#j-dossier-exact). Si le formulaire ou une pièce est encore en cours, la carte reste `En préparation` dans Mes candidatures et n'apparaît pas ici.

## J. Dossier exact

```text
┌──────────────────────────────────────────────────────────────┐
│ Assistant marketing · Nova Conseil                 À relire  │
│ Stage · Paris · recrutement.example                          │
├──────────────────────────────────────────────────────────────┤
│ Ce qui sera envoyé                                           │
│ Destinataire : équipe recrutement, si indiqué par le site   │
│                                                              │
│ CV  [ Voir le PDF exact ]  CV_Nova_Conseil_v2.pdf            │
│     Mis en avant : expérience réseaux sociaux,              │
│     projet d'étude marketing. Aucun fait ajouté.             │
│ Lettre  [ Lire le texte exact ]  Lettre_Nova_Conseil_v1.pdf   │
│ Autres pièces : aucune                                       │
│                                                              │
│ Réponses du formulaire  [ Voir les 6 réponses ]              │
│   Disponibilité : septembre 2027                             │
│   Mobilité : Île-de-France                                   │
│   ...                                                        │
│                                                              │
│ [ Corriger ]                                                 │
│ [ Valider ce dossier ]                                       │
│ Une validation autorise une seule tentative d'envoi de      │
│ ces éléments. Rien n'est encore envoyé.                     │
└──────────────────────────────────────────────────────────────┘
```

Les boutons `Voir le PDF exact` et `Lire le texte exact` ouvrent [l'aperçu des pièces](#j1-aperçu-des-pièces). `Voir les 6 réponses` montre toutes les questions et réponses **dans le dossier**, avec retour à cet écran. La vue doit dire **comment** chaque élément part : pièce PDF, texte dans un champ ou message e-mail. Une lettre préparée mais non demandée par le portail est marquée `Non envoyée` ; elle n'apparaît pas comme pièce transmise. Si le site ne nomme pas le destinataire, afficher `Destinataire non indiqué par le site` au lieu d'en inventer un.

**Actions :** `Corriger` mène à [K](#k-demander-une-correction). `Valider ce dossier` fige l'offre, le portail, le destinataire connu, les réponses et tous les fichiers affichés, puis mène à [L](#l-envoi-en-cours). La validation porte sur **tout le dossier**, même si l'étudiant s'est surtout concentré sur le CV et la lettre.

## J1. Aperçu des pièces

```text
┌──────────────────────────────────────────────────────────────┐
│ CV_Nova_Conseil_v2.pdf                         [ Fermer ]     │
├──────────────────────────────────────────────────────────────┤
│ Page 1 sur 1                            [ Télécharger ]       │
│ ┌──────────────────────────────────────────────────────────┐ │
│ │ Aperçu du PDF exact qui sera joint sur le portail.       │ │
│ │ Toutes les pages restent lisibles avant validation.      │ │
│ └──────────────────────────────────────────────────────────┘ │
│                                                              │
│ Changements depuis ton CV de référence                      │
│ • Le projet marketing est placé plus haut.                  │
│ • L'accroche a été reformulée.                               │
│ • Aucun nouveau fait n'a été ajouté.                        │
│                                                              │
│ [ Voir la lettre ]   [ Corriger le CV ]   [ Retour au dossier ]│
└──────────────────────────────────────────────────────────────┘
```

```text
┌──────────────────────────────────────────────────────────────┐
│ Lettre_Nova_Conseil_v1.pdf                     [ Fermer ]     │
├──────────────────────────────────────────────────────────────┤
│ Sera jointe au formulaire comme PDF.                         │
│ ┌──────────────────────────────────────────────────────────┐ │
│ │ Aperçu intégral de la lettre, défilable si nécessaire.   │ │
│ │ Le texte affiché est celui du fichier transmis.          │ │
│ └──────────────────────────────────────────────────────────┘ │
│ [ Télécharger ]  [ Corriger la lettre ]  [ Retour au dossier ]│
└──────────────────────────────────────────────────────────────┘
```

`Corriger le CV` ou `Corriger la lettre` ouvre [K](#k-demander-une-correction). Les différences sont un résumé, pas un substitut à la lecture du document complet. Sur téléphone, l'aperçu occupe toute la largeur et le retour au dossier reste facile à trouver.

## K. Demander une correction

```text
┌──────────────────────────────────────────────────────────────┐
│ Corriger le dossier                                         │
├──────────────────────────────────────────────────────────────┤
│ Que faut-il changer ?                                       │
│ [x] CV     [x] Lettre     [ ] Réponse du formulaire         │
│                                                              │
│ Explique ta correction                                      │
│ [ Raccourcis l'accroche du CV. Dans la lettre, parle       ] │
│ [ davantage de mon projet d'étude en marketing.           ] │
│                                                              │
│ [ Envoyer mes retours aux agents ]   [ Annuler ]             │
│                                                              │
│ Le dossier repassera en préparation. Tu reliras la nouvelle│
│ version avant tout envoi.                                   │
└──────────────────────────────────────────────────────────────┘
```

Après `Envoyer mes retours aux agents`, le statut devient `En préparation`, l'activité montre la révision, puis revient à [J](#j-dossier-exact) avec les **nouveaux fichiers exacts**. Les versions précédentes restent dans l'historique mais ne sont pas proposées à l'envoi. Plusieurs allers-retours sont possibles ; aucun retour ne vaut validation. Une correction de réponse factuelle demande la confirmation du fait par l'étudiant avant d'être réutilisée.

## L. Envoi en cours

```text
┌──────────────────────────────────────────────────────────────┐
│ Assistant marketing · Nova Conseil          Envoi en cours  │
├──────────────────────────────────────────────────────────────┤
│ Dossier validé. 3abd vérifie que le formulaire et les       │
│ documents n'ont pas changé.                                 │
│                                                              │
│ ✓ CV et lettre validés                                      │
│ ✓ Réponses validées                                         │
│ ◌ Vérification du portail                                   │
│                                                              │
│ Tu peux fermer cette page. Le résultat restera dans         │
│ Mes candidatures.                                           │
└──────────────────────────────────────────────────────────────┘
```

Cet écran ne propose pas `Réessayer`. Le contrôle final mène à [M](#m-nouvelle-revue) si un élément a changé, à [N](#n-envoi-manuel) si le dernier geste n'est pas contrôlable, à [O](#o-échec-avant-envoi) si l'envoi est certainement impossible avant tout clic, ou à [P](#p-confirmé) / [Q](#q-envoi-incertain) après une tentative potentiellement partie.

## M. Nouvelle revue nécessaire

```text
┌──────────────────────────────────────────────────────────────┐
│ Assistant marketing · Nova Conseil            À relire      │
├──────────────────────────────────────────────────────────────┤
│ Le site a changé depuis ta validation.                      │
│ Ta validation précédente ne s'applique plus.                │
│                                                              │
│ Changement détecté : une nouvelle question sur la          │
│ disponibilité est apparue.                                  │
│                                                              │
│ [ Relire le dossier mis à jour ]                             │
│ Rien n'a été envoyé.                                        │
└──────────────────────────────────────────────────────────────┘
```

La même règle s'applique si le CV, la lettre, une réponse, une autre pièce, le portail ou le destinataire change. `Relire le dossier mis à jour` revient à [J](#j-dossier-exact) avec la différence signalée. Si une réponse manque, demander le fait précis avant la nouvelle revue.

## N. Dernier geste manuel

```text
┌──────────────────────────────────────────────────────────────┐
│ Assistant marketing · Nova Conseil       Action requise     │
├──────────────────────────────────────────────────────────────┤
│ Le dernier clic sur ce site doit être fait par toi.         │
│ Ton dossier approuvé est prêt.                              │
│                                                              │
│ [ Ouvrir le portail ]    [ Voir le dossier exact ]           │
│ 1. Vérifie que le CV et la lettre sont bien joints.         │
│ 2. Clique sur le bouton d'envoi du site.                     │
│ 3. Reviens ici avec le reçu ou la confirmation.              │
│                                                              │
│ [ J'ai un reçu ]          [ Je n'ai pas de reçu ]            │
└──────────────────────────────────────────────────────────────┘
```

`J'ai un reçu` demande la preuve et l'associe au dossier ; la présence d'une confirmation exploitable mène à [P](#p-confirmé). `Je n'ai pas de reçu` mène à [Q](#q-envoi-incertain) si l'étudiant a pu cliquer. Si l'étudiant n'a pas encore cliqué, le dossier reste `Action requise`. Une déclaration seule n'est pas présentée comme confirmation du portail.

## O. Échec certain avant envoi

```text
┌──────────────────────────────────────────────────────────────┐
│ Assistant marketing · Nova Conseil              Échec       │
├──────────────────────────────────────────────────────────────┤
│ Le portail a refusé la pièce jointe avant l'envoi.          │
│ Aucune tentative d'envoi n'a été faite.                     │
│                                                              │
│ [ Voir le problème ]   [ Reprendre la préparation ]         │
│ [ Voir le dossier exact ]                                   │
└──────────────────────────────────────────────────────────────┘
```

`Reprendre la préparation` n'est proposé que si 3abd sait que la soumission n'a pas eu lieu. Une correction de pièce ou de réponse ramène à [J](#j-dossier-exact) pour une nouvelle validation.

## P. Confirmé avec preuve

```text
┌──────────────────────────────────────────────────────────────┐
│ Assistant marketing · Nova Conseil           Confirmé       │
├──────────────────────────────────────────────────────────────┤
│ Candidature reçue par le portail.                           │
│ Référence : NC-2027-184                                    │
│ Confirmation observée : 12 décembre 2026, 11:04            │
│                                                              │
│ [ Voir le reçu ]          [ Voir le dossier envoyé ]         │
│                                                              │
│ CV : CV_Nova_Conseil_v2.pdf                                 │
│ Lettre : Lettre_Nova_Conseil_v1.pdf                         │
│ [ Retour à Mes candidatures ]                               │
└──────────────────────────────────────────────────────────────┘
```

La référence, l'heure, les noms et la confirmation de cette maquette sont **fictifs**. En situation réelle, `Confirmé` exige une preuve reliée à cette offre et au dossier exact. `Voir le dossier envoyé` ouvre les fichiers et réponses qui ont été transmis, pas leurs versions actuelles dans la configuration.

## Q. Envoi incertain

```text
┌──────────────────────────────────────────────────────────────┐
│ Assistant marketing · Nova Conseil      Envoi incertain     │
├──────────────────────────────────────────────────────────────┤
│ Le clic d'envoi a peut-être abouti, mais nous n'avons pas   │
│ trouvé de confirmation.                                     │
│                                                              │
│ Vérifie tes e-mails et ton compte sur le portail avant      │
│ toute nouvelle action.                                      │
│ [ Ouvrir le portail ]    [ Ajouter un reçu trouvé ]          │
│ [ Voir le dossier envoyé ou tenté ]                         │
│                                                              │
│ 3abd ne renverra pas cette candidature automatiquement.     │
└──────────────────────────────────────────────────────────────┘
```

L'étudiant peut joindre une preuve trouvée plus tard ; 3abd doit la rattacher sans ambiguïté à l'offre avant de passer à [P](#p-confirmé). Aucune action `Réessayer l'envoi` n'apparaît ici, y compris après un redémarrage ou une perte de session.

## R. Mes candidatures

```text
┌──────────────────────────────────────────────────────────────┐
│ Mes candidatures                                            │
├──────────────────────────────────────────────────────────────┤
│ Assistant marketing · Nova Conseil    Confirmé              │
│ Reçu disponible                         [ Ouvrir ]           │
│                                                              │
│ Assistant commercial · Atelier Nord   À relire              │
│ CV et lettre prêts                      [ Relire ]           │
│                                                              │
│ Chargé de communication · Studio M     Envoi incertain      │
│ Vérifier le portail                     [ Voir quoi faire ]  │
└──────────────────────────────────────────────────────────────┘
```

Chaque carte affiche **une prochaine action**. `À relire` mène à [J](#j-dossier-exact), `Confirmé` à [P](#p-confirmé), `Envoi incertain` à [Q](#q-envoi-incertain), `Action requise` à l'étape bloquée, et `Échec` à [O](#o-échec-avant-envoi). Le détail garde la chronologie, les versions et la preuve.

## Version téléphone et textes à conserver

Sur téléphone, la revue garde le même ordre : **offre et statut → action à faire → CV et lettre → réponses → autres pièces → bouton de validation**. Chaque section peut se replier, mais l'étudiant doit pouvoir ouvrir les fichiers et toutes les réponses avant de valider. Le bouton principal reste visible en bas de l'écran sans masquer le contenu.

| Situation | Texte principal à afficher |
|---|---|
| Prêt à relire | « Voici exactement ce qui sera envoyé. » |
| Correction demandée | « Les agents préparent une nouvelle version. Tu la reliras avant l'envoi. » |
| Validation | « Tu autorises une seule tentative d'envoi de ces éléments. » |
| Changement après validation | « Le dossier a changé. Ta validation précédente ne s'applique plus. » |
| Confirmé | « Candidature reçue par le portail. Voir le reçu. » |
| Envoi incertain | « L'envoi a peut-être abouti. Vérifie le portail avant toute nouvelle action. » |
| Échec avant envoi | « Aucune tentative d'envoi n'a été faite. » |

La distinction entre **Échec avant envoi** et **Envoi incertain** repose sur l'observation du portail, pas sur l'impression de l'agent. Le comportement réel de soumission et la conservation des preuves devront être validés au jalon technique.
