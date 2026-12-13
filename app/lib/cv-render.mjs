// Mise en page PDF des CV générés. Elle reprend le style du CV d'origine de l'étudiant (disposition en une ou
// deux colonnes, couleurs, polices, titres, photo) et tient sur une page : si le contenu déborde, le texte est
// légèrement resserré (jusqu'à 78 % de la taille de départ) ; au-delà, le CV passe sur deux pages.
import PDFDocument from 'pdfkit';

const DEFAULT_STYLE = {
  disposition: 'une_colonne', colonne_laterale: 'aucune', couleur_fond: '#ffffff', couleur_laterale: '#ffffff',
  couleur_titres: '#1f5a52', couleur_texte: '#22302d', police_nom: 'sans', police_titres: 'sans', titres_majuscules: false, separateur_colonnes: false,
  sections_laterales: [], ordre_principal: ['profil', 'experiences', 'formations', 'projets', 'engagements', 'competences', 'langues', 'certifications'], titres_sections: {},
};
const LABELS = {
  fr: { profil: 'Profil', contact: 'Coordonnées', experiences: 'Expériences', formations: 'Formation', projets: 'Projets', engagements: 'Engagements', competences: 'Compétences', langues: 'Langues', certifications: 'Certifications', phone: 'Téléphone', mail: 'Adresse mail' },
  en: { profil: 'Profile', contact: 'Contact', experiences: 'Experience', formations: 'Education', projets: 'Projects', engagements: 'Involvement', competences: 'Skills', langues: 'Languages', certifications: 'Certifications', phone: 'Phone', mail: 'Email' },
};
const COLOR = /^#[0-9a-f]{6}$/i;
const color = (value, fallback) => (COLOR.test(String(value || '')) ? value : fallback);
// Un texte doit rester lisible sur son fond : sinon on repasse en couleur sombre.
const luminance = hex => { const n = parseInt(hex.slice(1), 16); const c = [n >> 16, (n >> 8) & 255, n & 255].map(v => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; }); return 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2]; };
const readable = (fg, bg, fallback) => { const [a, b] = [luminance(fg), luminance(bg)].sort((x, y) => y - x); return (a + 0.05) / (b + 0.05) >= 3 ? fg : fallback; };

export function normalizeStyle(style) {
  const s = { ...DEFAULT_STYLE, ...(style || {}) };
  s.couleur_fond = color(s.couleur_fond, '#ffffff');
  s.couleur_laterale = color(s.couleur_laterale, s.couleur_fond);
  s.couleur_texte = readable(color(s.couleur_texte, '#22302d'), s.couleur_fond, luminance(s.couleur_fond) > 0.4 ? '#1d2624' : '#ffffff');
  s.couleur_titres = readable(color(s.couleur_titres, '#1f5a52'), s.couleur_fond, s.couleur_texte);
  s.deux = s.disposition === 'deux_colonnes' && s.colonne_laterale !== 'aucune';
  if (s.deux && !s.sections_laterales?.length) s.sections_laterales = ['contact', 'competences', 'langues', 'engagements', 'certifications'];
  if (!s.deux) s.sections_laterales = [];
  const all = ['profil', 'experiences', 'formations', 'projets', 'engagements', 'competences', 'langues', 'certifications'];
  const main = (s.ordre_principal || []).filter(k => all.includes(k) && !s.sections_laterales.includes(k));
  s.ordre_principal = [...new Set([...main, ...all.filter(k => !s.sections_laterales.includes(k))])];
  return s;
}

function renderOnce(cv, lang, photo, style, k, final = false) {
  const L = LABELS[lang === 'en' ? 'en' : 'fr'];
  const title = key => (style.titres_sections?.[key] || '').trim() || L[key];
  const serif = style.police_nom === 'serif';
  const fonts = {
    name: serif ? 'Times-Bold' : 'Helvetica-Bold', head: style.police_titres === 'serif' ? 'Times-Bold' : 'Helvetica-Bold',
    body: 'Helvetica', bold: 'Helvetica-Bold', italic: 'Helvetica-Oblique',
  };
  return new Promise((resolve, reject) => {
    const doc = new PDFDocument({ size: 'A4', margin: 0, bufferPages: true, info: { Title: `CV ${cv.nom || ''}`.trim(), Creator: '3abd' } });
    const chunks = []; let pages = 1;
    doc.on('data', c => chunks.push(c)); doc.on('end', () => resolve({ buffer: Buffer.concat(chunks), pages })); doc.on('error', reject);
    const W = doc.page.width; const H = doc.page.height; const M = 40;
    const side = style.deux ? { w: Math.round(W * 0.38), left: style.colonne_laterale !== 'droite' } : null;
    const paintPage = () => {
      doc.rect(0, 0, W, H).fill(style.couleur_fond);
      if (side && style.couleur_laterale !== style.couleur_fond) doc.rect(side.left ? 0 : W - side.w, 0, side.w, H).fill(style.couleur_laterale);
      if (side && style.separateur_colonnes) { const x = side.left ? side.w : W - side.w; doc.moveTo(x, M - 10).lineTo(x, H - M + 10).lineWidth(1).strokeColor(style.couleur_texte).stroke(); }
    };
    doc.on('pageAdded', () => { pages += 1; paintPage(); });
    paintPage();
    const sideText = side && style.couleur_laterale !== style.couleur_fond ? readable(style.couleur_texte, style.couleur_laterale, luminance(style.couleur_laterale) > 0.4 ? '#1d2624' : '#ffffff') : style.couleur_texte;
    const sideHead = side && style.couleur_laterale !== style.couleur_fond ? readable(style.couleur_titres, style.couleur_laterale, sideText) : style.couleur_titres;

    // Colonne : zone [x, x + w], curseur vertical propre.
    const column = (x, w, text = style.couleur_texte, head = style.couleur_titres) => ({ x, w, text, head });
    const gap = side ? 24 : 0;
    const sideCol = side ? column(side.left ? M - 6 : W - side.w + 20, side.w - 46 + 6, sideText, sideHead) : null;
    const mainCol = side ? column(side.left ? side.w + gap : M, W - side.w - gap - M) : column(M + 12, W - 2 * M - 24);
    const put = (col, txt, font, size, fill, opts = {}) => { doc.font(font).fontSize(size * k).fillColor(fill).text(txt, col.x, doc.y, { width: col.w, lineGap: 1.2 * k, ...opts }); };
    const space = n => { doc.y += n * k; };
    const section = (col, key) => { space(12); put(col, title(key), fonts.head, 14, col.head); space(4); };

    const contactLines = col => {
      const c = cv.contact || {};
      for (const [label, value] of [[L.phone, c.telephone], [L.mail, c.email], ...(c.liens || []).map(l => [/github/i.test(l) ? 'Github' : /linkedin/i.test(l) ? 'LinkedIn' : 'Lien', l])]) {
        if (!value) continue;
        doc.font(fonts.bold).fontSize(9.5 * k).fillColor(col.text).text(`${label} : `, col.x, doc.y, { width: col.w, continued: true, lineGap: 1.5 * k });
        doc.font(fonts.body).text(value);
      }
      if (c.ville) put(col, c.ville, fonts.body, 9.5, col.text);
    };
    const blocks = {
      profil: col => { if (cv.profil) { section(col, 'profil'); put(col, cv.profil, fonts.body, 9.6, col.text, { lineGap: 2 * k }); } },
      contact: col => { section(col, 'contact'); contactLines(col); },
      experiences: col => {
        if (!cv.experiences?.length) return;
        section(col, 'experiences');
        for (const e of cv.experiences) {
          space(5);
          const head = [e.poste, e.organisation].filter(Boolean).join(style.titres_majuscules ? ' chez ' : ' · ') + (e.dates ? ` (${e.dates})` : '');
          put(col, style.titres_majuscules ? head.toUpperCase() : head, fonts.bold, 9.8, col.text);
          space(2);
          for (const p of e.puces || []) put(col, `•  ${p}`, fonts.body, 9, col.text, { indent: 4 });
        }
      },
      formations: col => {
        if (!cv.formations?.length) return;
        section(col, 'formations');
        for (const f of cv.formations) {
          space(5);
          const head = [f.etablissement, f.dates].filter(Boolean).join(' ');
          put(col, style.titres_majuscules ? head.toUpperCase() : head, fonts.bold, 9.8, col.text);
          if (f.intitule) put(col, f.intitule, fonts.body, 10, col.text);
          for (const d of f.details || []) put(col, `•  ${d}`, fonts.body, 9, col.text, { indent: 4 });
        }
      },
      projets: col => {
        if (!cv.projets?.length) return;
        section(col, 'projets');
        for (const p of cv.projets) {
          space(3);
          doc.font(fonts.bold).fontSize(9.4 * k).fillColor(col.text).text(`${p.nom}${p.contexte ? ` (${p.contexte})` : ''} : `, col.x, doc.y, { width: col.w, continued: true, lineGap: 1.2 * k });
          doc.font(fonts.body).text(p.description || '');
        }
      },
      engagements: col => {
        if (!cv.engagements?.length) return;
        section(col, 'engagements');
        for (const e of cv.engagements) {
          space(3);
          put(col, [e.organisation, e.dates].filter(Boolean).join(' : '), fonts.bold, 9.8, col.text);
          if (e.role) put(col, e.role, fonts.italic, 9.6, col.text);
        }
      },
      competences: col => { if (cv.competences?.length) { section(col, 'competences'); for (const c of cv.competences) put(col, c, fonts.body, 9.6, col.text); } },
      langues: col => { if (cv.langues?.length) { section(col, 'langues'); for (const l of cv.langues) put(col, l, fonts.body, 9.6, col.text); } },
      certifications: col => { if (cv.certifications?.length) { section(col, 'certifications'); for (const c of cv.certifications) put(col, c, fonts.body, 9.6, col.text); } },
    };

    if (side) {
      // Colonne latérale : photo, nom, titre, puis ses sections.
      doc.y = M;
      if (photo) { const size = Math.min(sideCol.w, 170 * k); doc.image(photo, sideCol.x, doc.y, { fit: [size, size * 1.15], align: 'left' }); doc.y += size * 1.15 + 18 * k; }
      put(sideCol, (cv.nom || '').replace(' ', '\n'), fonts.name, serif ? 38 : 30, sideCol.text, { lineGap: -4 * k });
      space(10);
      if (cv.titre) put(sideCol, cv.titre.toUpperCase(), fonts.body, 11.5, sideCol.text, { characterSpacing: 0.8 });
      for (const key of style.sections_laterales) blocks[key]?.(sideCol);
      if (pages > 1 && !final) return doc.end(); // la colonne latérale déborde : on resserre
      doc.switchToPage(0);
      doc.y = M;
      for (const key of style.ordre_principal) blocks[key]?.(mainCol);
    } else {
      doc.y = M;
      const headW = photo ? mainCol.w - 104 : mainCol.w;
      if (photo) doc.image(photo, mainCol.x + mainCol.w - 90, M, { fit: [90, 104], align: 'right' });
      put({ ...mainCol, w: headW }, cv.nom || '', fonts.name, serif ? 28 : 22, style.couleur_texte);
      if (cv.titre) put({ ...mainCol, w: headW }, cv.titre, fonts.body, 12, style.couleur_titres);
      space(3);
      const c = cv.contact || {};
      const line = [c.email, c.telephone, c.ville, ...(c.liens || [])].filter(Boolean).join('   ·   ');
      if (line) put({ ...mainCol, w: headW }, line, fonts.body, 9.2, style.couleur_texte);
      if (photo) doc.y = Math.max(doc.y, M + 110);
      for (const key of style.ordre_principal) blocks[key]?.(mainCol);
    }
    doc.end();
  });
}

export async function renderCvPdf(cv, lang = 'fr', photo = null, style = null) {
  const s = normalizeStyle(style);
  let last;
  for (const k of [1, 0.94, 0.88, 0.83, 0.78]) {
    last = await renderOnce(cv, lang, photo, s, k);
    if (last.pages === 1) return last.buffer;
  }
  return renderOnce(cv, lang, photo, s, 0.78, true).then(r => r.buffer); // trop long pour une page : on garde la mise en page lisible sur deux pages
}
