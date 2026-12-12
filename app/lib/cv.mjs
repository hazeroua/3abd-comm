// Rubrique « Mes CV » : fiches descriptives, verdict par offre, génération sans invention, mise en page PDF.
import PDFDocument from 'pdfkit';

const str = { type: 'string' };
const list = { type: 'array', items: { type: 'string' } };
const obj = (properties, required) => ({ type: 'object', properties, required: required || Object.keys(properties), additionalProperties: false });

const FICHE_SCHEMA = obj({
  titre: { ...str, description: 'Nom court du CV, ex. « CV marketing digital »' },
  resume: { ...str, description: 'Deux phrases : profil et orientation' },
  postes_vises: list, points_forts: list, competences: list,
  langue: { type: 'string', enum: ['fr', 'en', 'autre'] },
  niveau: { ...str, description: 'Niveau d’études et d’expérience' },
  longueur_pages: { type: 'integer' },
  faits: { type: 'array', description: 'Tous les faits vérifiables du CV, un par entrée, avec dates quand elles existent', items: str },
  identite: obj({ prenom_nom: str, email: str, telephone: str, ville: str }),
});

const VERDICT_SCHEMA = obj({
  cv_id: { ...str, description: 'Identifiant du CV choisi' },
  statut: { type: 'string', enum: ['bon', 'a_revoir'] },
  score: { type: 'integer', description: '0 à 100' },
  raisons: { ...list, description: 'Raisons courtes, concrètes et vérifiables, en français, tutoiement' },
  manquants: { ...list, description: 'Compétences ou éléments demandés par l’offre absents des CV' },
});

const CV_SCHEMA = obj({
  nom: str, titre: { ...str, description: 'Titre du CV, adapté à l’offre' },
  contact: obj({ email: str, telephone: str, ville: str }),
  profil: { ...str, description: 'Accroche de 2 à 3 lignes' },
  formations: { type: 'array', items: obj({ intitule: str, etablissement: str, dates: str, details: list, sources: { type: 'array', items: { type: 'integer' } } }) },
  experiences: { type: 'array', items: obj({ poste: str, organisation: str, dates: str, puces: list, sources: { type: 'array', items: { type: 'integer' } } }) },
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

  async function generate({ offre, cvs, verdict, instructions }) {
    const { facts, identite } = factsOf(cvs);
    if (!facts.length) throw new Error('Aucun fait dans la bibliothèque : ajoute d’abord un CV.');
    const { result } = await llm.json({
      system: GENERATE_SYSTEM, name: 'cv_adapte', description: 'CV adapté à l’offre', schema: CV_SCHEMA,
      content: `Offre :\n${JSON.stringify(offre, null, 2)}\n\nIdentité : ${JSON.stringify(identite || {})}\n\nFaits autorisés :\n${facts.map((f, i) => `${i + 1}. ${f}`).join('\n')}\n\n${verdict?.raisons?.length ? `Ce qui n'allait pas avec le CV actuel :\n- ${verdict.raisons.join('\n- ')}\n\n` : ''}${instructions ? `Demande de l'étudiant : ${instructions}\n` : ''}`,
    });
    const problems = checkSources(result, facts.length);
    if (problems.length) throw new Error(`CV généré refusé (sources invalides : ${problems.join(', ')}).`);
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

  return { describe, evaluate, generate, fromText, factsOf };
}

// Chaque formation et expérience doit citer des faits existants.
export function checkSources(cv, factCount) {
  const problems = [];
  for (const [kind, items] of [['formation', cv.formations || []], ['expérience', cv.experiences || []]]) {
    items.forEach((item, index) => {
      const sources = item.sources || [];
      if (!sources.length) problems.push(`${kind} ${index + 1} sans source`);
      if (sources.some(n => !Number.isInteger(n) || n < 1 || n > factCount)) problems.push(`${kind} ${index + 1} cite un fait inexistant`);
    });
  }
  return problems;
}

// Mise en page fixe d'une page : le rendu ne dépend pas du modèle.
export function renderCvPdf(cv, lang = 'fr', photo = null) {
  const L = lang === 'en' ? { exp: 'Experience', edu: 'Education', skills: 'Skills', langs: 'Languages' } : { exp: 'Expériences', edu: 'Formation', skills: 'Compétences', langs: 'Langues' };
  return new Promise((resolve, reject) => {
    const doc = new PDFDocument({ size: 'A4', margins: { top: 46, bottom: 40, left: 52, right: 52 }, info: { Title: `CV ${cv.nom || ''}`.trim(), Creator: '3abd' } });
    const chunks = [];
    doc.on('data', chunk => chunks.push(chunk)); doc.on('end', () => resolve(Buffer.concat(chunks))); doc.on('error', reject);
    const green = '#1f5a52'; const grey = '#5d6f69'; const width = doc.page.width - 104;
    const headWidth = photo ? width - 104 : width;
    if (photo) doc.image(photo, 52 + width - 88, 46, { fit: [88, 88], align: 'center', valign: 'center' });
    doc.font('Helvetica-Bold').fontSize(22).fillColor('#16302f').text(cv.nom || '', { width: headWidth });
    doc.font('Helvetica').fontSize(12).fillColor(green).text(cv.titre || '', { width: headWidth });
    const contact = [cv.contact?.email, cv.contact?.telephone, cv.contact?.ville].filter(Boolean).join('   ·   ');
    if (contact) doc.moveDown(0.2).fontSize(9.5).fillColor(grey).text(contact, { width: headWidth });
    if (photo) doc.y = Math.max(doc.y, 145);
    if (cv.profil) doc.moveDown(0.7).font('Helvetica').fontSize(10).fillColor('#22302d').text(cv.profil, { width, lineGap: 1.5 });
    const section = title => {
      doc.moveDown(0.9).font('Helvetica-Bold').fontSize(10.5).fillColor(green).text(title.toUpperCase(), { width, characterSpacing: 1 });
      const y = doc.y + 2; doc.moveTo(52, y).lineTo(52 + width, y).lineWidth(0.6).strokeColor('#cfdcd6').stroke(); doc.moveDown(0.45);
    };
    const entry = (head, sub, dates, bullets) => {
      const y = doc.y;
      doc.font('Helvetica-Bold').fontSize(10.5).fillColor('#16302f').text(head, 52, y, { width: width - 120 });
      if (dates) doc.font('Helvetica').fontSize(9.5).fillColor(grey).text(dates, 52 + width - 115, y, { width: 115, align: 'right' });
      doc.x = 52;
      if (sub) doc.font('Helvetica-Oblique').fontSize(9.5).fillColor(grey).text(sub, { width });
      for (const bullet of bullets || []) doc.font('Helvetica').fontSize(9.8).fillColor('#22302d').text(`•  ${bullet}`, { width, indent: 6, lineGap: 1 });
      doc.moveDown(0.45);
    };
    if (cv.experiences?.length) { section(L.exp); for (const e of cv.experiences) entry(e.poste, e.organisation, e.dates, e.puces); }
    if (cv.formations?.length) { section(L.edu); for (const f of cv.formations) entry(f.intitule, f.etablissement, f.dates, f.details); }
    if (cv.competences?.length) { section(L.skills); doc.font('Helvetica').fontSize(9.8).fillColor('#22302d').text(cv.competences.join('  ·  '), { width }); }
    if (cv.langues?.length) { section(L.langs); doc.font('Helvetica').fontSize(9.8).fillColor('#22302d').text(cv.langues.join('  ·  '), { width }); }
    doc.end();
  });
}
