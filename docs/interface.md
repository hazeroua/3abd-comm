# Interface étudiante

Le public initial est composé d'étudiants en commerce. L'interface doit guider une décision à la fois, employer des mots courants et laisser les détails techniques dans un journal accessible uniquement lorsque cela aide à résoudre un problème.

Les [maquettes de lancement et de suivi](maquettes-lancement-suivi.md) et les [maquettes de revue et de résultat](maquettes-revue-resultat.md) montrent le parcours de basse fidélité, avec les textes des écrans et leurs transitions.

## Trois vues principales

| Vue | Question à laquelle elle répond | Contenu principal |
|---|---|---|
| **Nouvelle candidature** | « Comment lancer une candidature ? » | Lien de l'offre, état de lecture de l'annonce, bouton Préparer ma candidature. |
| **À relire** | « Qu'attend-on de moi ? » | CV, lettre et réponses à valider ; informations, identifiants de portail ou vérifications à fournir. |
| **Mes candidatures** | « Où en sont mes démarches ? » | Statut, prochaine action, date, documents envoyés et reçu éventuel. |

La configuration est accessible depuis le profil et depuis les demandes contextuelles. Elle peut prendre plusieurs séances : progression enregistrée, étapes déjà validées visibles, reprise au bon endroit. Les documents se relisent dans l'application, avec un aperçu et des différences compréhensibles ; aucun identifiant interne, hash ou référence de navigateur n'est montré comme information principale.

## Suivi visible d'OpenClaw

Le dossier affiche une chronologie courte : « Lit l'offre », « Prépare le CV », « Crée le compte », « Remplit le formulaire », « Attend votre validation », puis le résultat. Une vue du navigateur ou des captures récentes montre les actions observées. Les mots de passe, codes et données inutiles à la compréhension sont masqués. Chaque interruption affiche une action concrète à faire depuis le dashboard.

La veille et les notifications Telegram pourront être ajoutées après le premier MVP. Elles réutiliseront les mêmes dossiers et statuts.

## Écran de validation

L'étudiant voit en un seul endroit : le poste et l'entreprise, le portail et le destinataire si connus, les réponses aux questions, le CV exact, la lettre et l'e-mail exacts s'ils existent. Les changements importants sont signalés en langage courant. Les actions sont **Corriger** et **Valider ce dossier**. Une validation expirée à cause d'un changement ramène à la revue. L'adresse e-mail et le mot de passe du portail sont demandés uniquement si le site en a besoin ; le mot de passe ne réapparaît jamais en clair dans le suivi.

## Mesure de simplicité

Lors des tests, on observe si un étudiant sait lancer l'offre, comprendre l'activité d'OpenClaw, retrouver le dossier à relire, identifier ce qui est parti, et agir après un blocage. Si une explication orale est nécessaire, l'écran ou le message doit être repris avant d'ajouter des fonctions.
