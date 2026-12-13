// Rubrique « Mes CV » : fiches descriptives, verdict par offre, génération sans invention, mise en page PDF.

const str = { type: 'string' };
const list = { type: 'array', items: { type: 'string' } };
const obj = (properties, required) => ({ type: 'object', properties, required: required || Object.keys(properties), additionalProperties: false });

// Apparence du CV d'origine : la version générée la reprend (disposition, couleurs, polices, titres).
const hex = { type: 'string', description: 'Couleur hexadécimale #rrggbb' };
const SECTIONS = ['profil', 'contact', 'experiences', 'formations', 'projets', 'engagements', 'competences', 'langues', 'certifications'];
const STYLE_FIELD = obj({
  disposition: { type: 'string', enum: ['une_colonne', 'deux_colonnes'] },
  colonne_laterale: { type: 'string', enum: ['gauche', 'droite', 'aucune'] },
  couleur_fond: { ...hex, description: 'Fond de la page (#ffffff si blanc)' },
  couleur_laterale: { ...hex, description: 'Fond de la colonne latérale (identique au fond de page s’il n’y a pas d’aplat)' },
  couleur_titres: hex, couleur_texte: hex,
  police_nom: { type: 'string', enum: ['serif', 'sans'], description: 'Police du nom : serif (à empattements) ou sans' },
  police_titres: { type: 'string', enum: ['serif', 'sans'] },
  titres_majuscules: { type: 'boolean', description: 'Titres des expériences en MAJUSCULES' },
  separateur_colonnes: { type: 'boolean', description: 'Trait vertical entre les colonnes' },
  photo: { type: 'boolean', description: 'Le CV contient une photo de l’étudiant' },
  sections_laterales: { type: 'array', items: { type: 'string', enum: SECTIONS }, description: 'Sections placées dans la colonne latérale, dans l’ordre' },
  ordre_principal: { type: 'array', items: { type: 'string', enum: SECTIONS }, description: 'Sections de la colonne principale, dans l’ordre' },
  titres_sections: obj(Object.fromEntries(SECTIONS.map(k => [k, { ...str, description: 'Titre utilisé dans le CV, vide si absent' }]))),
});

const FICHE_SCHEMA = obj({
  titre: { ...str, description: 'Nom court du CV, ex. « CV marketing digital »' },
  resume: { ...str, description: 'Deux phrases : profil et orientation' },
  postes_vises: list, points_forts: list, competences: list,
  langue: { type: 'string', enum: ['fr', 'en', 'autre'] },
  niveau: { ...str, description: 'Niveau d’études et d’expérience' },
  longueur_pages: { type: 'integer' },
  faits: { type: 'array', description: 'Tous les faits vérifiables du CV, un par entrée, avec dates quand elles existent', items: str },
  identite: obj({ prenom_nom: str, email: { ...str, description: 'Recopié caractère par caractère ; un tiret en fin de ligne fait partie de l’adresse' }, telephone: str, ville: str, liens: { ...list, description: 'GitHub, LinkedIn, portfolio : adresses exactes' } }),
  style: STYLE_FIELD,
});

const VERDICT_SCHEMA = obj({
  cv_id: { ...str, description: 'Identifiant du CV choisi' },
  statut: { type: 'string', enum: ['bon', 'a_revoir'] },
  score: { type: 'integer', description: '0 à 100' },
  raisons: { ...list, description: 'Raisons courtes, concrètes et vérifiables, en français, tutoiement' },
  manquants: { ...list, description: 'Compétences ou éléments demandés par l’offre absents des CV' },
});

const ref = { type: 'array', items: { type: 'integer' } };
const CV_SCHEMA = obj({
  nom: str, titre: { ...str, description: 'Titre du CV, adapté à l’offre' },
  contact: obj({ email: str, telephone: str, ville: str, liens: list }),
  profil: { ...str, description: 'Accroche de 2 à 3 lignes' },
  formations: { type: 'array', items: obj({ intitule: str, etablissement: str, dates: str, details: list, sources: { type: 'array', items: { type: 'integer' } } }) },
  experiences: { type: 'array', items: obj({ poste: str, organisation: str, dates: str, puces: list, sources: { type: 'array', items: { type: 'integer' } } }) },
  projets: { type: 'array', items: obj({ nom: str, contexte: { ...str, description: 'Cadre : année, cours, équipe' }, description: str, sources: ref }) },
  engagements: { type: 'array', items: obj({ role: str, organisation: str, dates: str, sources: ref }) },
  certifications: list,
  competences: list, langues: list,
  non_inclus: { ...list, description: 'Éléments demandés par l’offre mais absents des faits : jamais ajoutés au CV' },
});

const FICHE_SYSTEM = `Tu analyses le CV d'un étudiant en école de commerce pour une bibliothèque de CV.
Décris fidèlement ce que contient le document, sans rien inventer ni embellir. Les « faits » doivent pouvoir être vérifiés dans le CV.
Réponds en français.`;

const VERDICT_SYSTEM = `Tu aides un étudiant en école de commerce à choisir le CV à envoyer pour une offre.
Compare l'offre aux fiches de ses CV. Choisis le CV le plus adapté, puis juge s'il convient tel quel.
Critères : orientation du poste, compétences et outils demandés, langue de l'offre, niveau (stage, alternance, années), lisibilité (une page de préférence).
« a_revoir » si un critère important cloche (langue différente, orientation différente, compétence clé exigée absente). Sinon « bon », avec d'éventuelles remarques.
Raisons concrètes et vérifiables, en tutoyant l'étudiant. N'invente rien sur son parcours.`;

const GENERATE_SYSTEM = `Tu rédiges un CV d'une page pour un étudiant en école de commerce, adapté à une offre précise.
RÈGLE ABSOLUE : tu n'utilises QUE les faits numérotés fournis. Tu peux choisir, ordonner, regrouper et reformuler, mais jamais ajouter une compétence, une expérience, un chiffre, une date ou un diplôme absent des faits.
Pour chaque formation et expérience, indique dans « sources » les numéros des faits utilisés.
Liste dans « non_inclus » ce que l'offre demande et que les faits ne contiennent pas.
Garde toutes les rubriques utiles des faits : expériences, formation, projets, engagements associatifs, certifications, compétences, langues. Un CV d'une page reste l'objectif : raccourcis les phrases plutôt que de supprimer une rubrique entière.
N'écris JAMAIS dans le CV ce qui manque au candidat (pas de « sans expérience en… ») : cela va uniquement dans « non_inclus ».
Coordonnées : recopie exactement celles de l'identité (e-mail, téléphone, liens), sans les modifier.
Langue du CV : celle de l'offre. Style sobre et percutant, verbes d'action, puces courtes.`;

export function createCvService({ llm }) {
  async function describe(pdfBase64) {
    const { result } = await llm.json({
      system: FICHE_SYSTEM, name: 'fiche_cv', description: 'Fiche descriptive du CV', schema: FICHE_SCHEMA,
      content: [{ type: 'document', source: { type: 'base64', media_type: 'application/pdf', data: pdfBase64 } }, { type: 'text', text: 'Rédige la fiche de ce CV.' }],
    });
    return result;
  }

  async function evaluate(offre, cvs) {
    const fiches = cvs.map(cv => ({ cv_id: cv.id, nom: cv.nom, ...cv.fiche, faits: undefined, identite: undefined }));
    const { result } = await llm.json({
      system: VERDICT_SYSTEM, name: 'verdict_cv', description: 'Choix et verdict du CV', schema: VERDICT_SCHEMA,
      content: `Offre :\n${JSON.stringify(offre, null, 2)}\n\nFiches des CV de l'étudiant :\n${JSON.stringify(fiches, null, 2)}`,
    });
    if (!cvs.some(cv => cv.id === result.cv_id)) result.cv_id = cvs[0].id; // garde-fou : identifiant inconnu
    return result;
  }

  // Faits numérotés de toute la bibliothèque : seule matière autorisée pour générer.
  function factsOf(cvs) {
    const facts = []; let identite = null;
    for (const cv of cvs) {
      identite = identite || cv.fiche?.identite;
      for (const fact of cv.fiche?.faits || []) if (!facts.includes(fact)) facts.push(fact);
    }
    return { facts, identite };
  }

  // CV importés avant la lecture du style : on l'analyse à la demande.
  async function describeStyle(pdfBase64) {
    const { result } = await llm.json({
      system: 'Tu décris la mise en page d’un CV pour la reproduire : disposition, couleurs (hexadécimal), polices, ordre des sections et leurs titres exacts. Ne décris pas le contenu.',
      name: 'style_cv', description: 'Apparence du CV', schema: STYLE_FIELD,
      content: [{ type: 'document', source: { type: 'base64', media_type: 'application/pdf', data: pdfBase64 } }, { type: 'text', text: 'Décris l’apparence de ce CV.' }],
    });
    return result;
  }

  async function generate({ offre, cvs, verdict, instructions }) {
    const { facts, identite } = factsOf(cvs);
    if (!facts.length) throw new Error('Aucun fait dans la bibliothèque : ajoute d’abord un CV.');
    const { result } = await llm.json({
      system: GENERATE_SYSTEM, name: 'cv_adapte', description: 'CV adapté à l’offre', schema: CV_SCHEMA,
      content: `Offre :\n${JSON.stringify(offre, null, 2)}\n\nIdentité : ${JSON.stringify(identite || {})}\n\nFaits autorisés :\n${facts.map((f, i) => `${i + 1}. ${f}`).join('\n')}\n\n${verdict?.raisons?.length ? `Ce qui n'allait pas avec le CV actuel :\n- ${verdict.raisons.join('\n- ')}\n\n` : ''}${instructions ? `Demande de l'étudiant : ${instructions}\n` : ''}`,
    });
    const problems = checkSources(result, facts.length);
    if (problems.length) throw new Error(`CV généré refusé (sources invalides : ${problems.join(', ')}).`);
    // Les coordonnées viennent de la fiche vérifiée, jamais d'une réécriture du modèle.
    if (identite) result.contact = { email: identite.email || '', telephone: identite.telephone || '', ville: identite.ville || '', liens: identite.liens || [] };
    return result;
  }

  async function fromText(text) {
    const { result } = await llm.json({
      system: 'Tu mets en forme un CV collé en texte, sans rien ajouter ni retirer d’important. Les sources sont les numéros des lignes utilisées.',
      name: 'cv_colle', description: 'CV structuré', schema: CV_SCHEMA,
      content: String(text).split('\n').filter(Boolean).map((line, i) => `${i + 1}. ${line}`).join('\n'),
    });
    return result;
  }

  return { describe, describeStyle, evaluate, generate, fromText, factsOf };
}

// Chaque formation et expérience doit citer des faits existants.
export function checkSources(cv, factCount) {
  const problems = [];
  for (const [kind, items] of [['formation', cv.formations || []], ['expérience', cv.experiences || []], ['projet', cv.projets || []], ['engagement', cv.engagements || []]]) {
    items.forEach((item, index) => {
      const sources = item.sources || [];
      if (!sources.length) problems.push(`${kind} ${index + 1} sans source`);
      if (sources.some(n => !Number.isInteger(n) || n < 1 || n > factCount)) problems.push(`${kind} ${index + 1} cite un fait inexistant`);
    });
  }
  return problems;
}

export { renderCvPdf } from './cv-render.mjs';
