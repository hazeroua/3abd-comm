// Lecture du PDF d'origine d'un CV, sans modèle : photo intégrée, couleur de fond, adresses e-mail et liens.
// Sert à garder le style et la photo du CV de l'étudiant quand 3abd en génère une version adaptée.
import { getDocument, OPS } from 'pdfjs-dist/legacy/build/pdf.mjs';
import sharp from 'sharp';

const EMAIL = /[A-Za-z0-9._%+-]+@[A-Za-z0-9-]+(?:\.[A-Za-z0-9-]+)*\.[A-Za-z]{2,}/g;
const LINK = /(?:https?:\/\/|www\.)[^\s,;)]+|(?:github\.com|linkedin\.com\/in|gitlab\.com)\/[^\s,;)]+/gi;

function multiply(a, b) {
  return [a[0] * b[0] + a[2] * b[1], a[1] * b[0] + a[3] * b[1], a[0] * b[2] + a[2] * b[3], a[1] * b[2] + a[3] * b[3], a[0] * b[4] + a[2] * b[5] + a[4], a[1] * b[4] + a[3] * b[5] + a[5]];
}

async function imageToPng(img) {
  if (!img?.data || !img.width || !img.height) return null;
  const channels = img.kind === 3 ? 4 : img.kind === 2 ? 3 : null;
  if (!channels || img.data.length < img.width * img.height * channels) return null;
  return sharp(Buffer.from(img.data.buffer, img.data.byteOffset, img.width * img.height * channels), { raw: { width: img.width, height: img.height, channels } }).png().toBuffer();
}

export async function readCvSource(buffer) {
  const out = { photo: null, background: null, emails: [], links: [], text: '' };
  let task; let pdf;
  try {
    task = getDocument({ data: new Uint8Array(buffer), isEvalSupported: false, verbosity: 0, useSystemFonts: true });
    pdf = await task.promise;
    const page = await pdf.getPage(1);
    const [pageW, pageH] = [page.view[2] - page.view[0], page.view[3] - page.view[1]];
    const ops = await page.getOperatorList();
    let ctm = [1, 0, 0, 1, 0, 0]; const stack = []; let fill = null;
    const images = [];
    for (let i = 0; i < ops.fnArray.length; i++) {
      const fn = ops.fnArray[i]; const args = ops.argsArray[i];
      if (fn === OPS.save) stack.push(ctm);
      else if (fn === OPS.restore) ctm = stack.pop() || [1, 0, 0, 1, 0, 0];
      else if (fn === OPS.transform) ctm = multiply(ctm, args);
      else if (fn === OPS.setFillRGBColor) fill = typeof args[0] === 'string' ? args[0] : null;
      else if (fn === OPS.constructPath && !out.background && fill && [OPS.fill, OPS.eoFill].includes(args[0]) && args[2]) {
        // Premier rectangle plein qui couvre presque toute la page : c'est le fond du CV.
        const [x0, y0, x1, y1] = [args[2][0], args[2][1], args[2][2], args[2][3]];
        const area = Math.abs((x1 - x0) * (y1 - y0) * ctm[0] * ctm[3]);
        if (area > pageW * pageH * 0.8 && fill.toLowerCase() !== '#ffffff') out.background = fill;
      } else if (fn === OPS.paintImageXObject) {
        images.push({ name: args[0], w: Math.abs(ctm[0]) || Math.abs(ctm[1]), h: Math.abs(ctm[3]) || Math.abs(ctm[2]), px: args[1], py: args[2] });
      }
    }
    // Photo : la plus grande image affichée au format portrait ou carré (un logo est plus large que haut).
    const candidates = images.filter(im => im.w >= 50 && im.h >= 50 && im.h / im.w >= 0.75 && im.h / im.w <= 1.6 && im.px >= 120 && im.py >= 120).sort((a, b) => b.w * b.h - a.w * a.h);
    for (const candidate of candidates.slice(0, 2)) {
      const img = await new Promise(resolve => { try { page.objs.get(candidate.name, resolve); } catch { resolve(null); } setTimeout(() => resolve(null), 3000); });
      const png = await imageToPng(img).catch(() => null);
      if (png) { out.photo = png; break; }
    }
    // Texte : les lignes coupées après un tiret sont recollées (« insa- » + « rennes.fr »).
    for (let n = 1; n <= Math.min(pdf.numPages, 3); n++) {
      const content = await (await pdf.getPage(n)).getTextContent();
      for (const item of content.items) out.text += item.str + (item.hasEOL ? (item.str.endsWith('-') ? '' : '\n') : ' ');
    }
    out.emails = [...new Set(out.text.match(EMAIL) || [])];
    out.links = [...new Set((out.text.match(LINK) || []).map(l => l.replace(/[.]+$/, '')))];
  } catch { /* PDF illisible : on se contente de ce que le modèle a vu */ }
  finally { await task?.destroy().catch(() => {}); }
  return out;
}

// Corrige les coordonnées lues par le modèle avec celles trouvées mot pour mot dans le PDF.
export function fixIdentity(identite = {}, source) {
  const fixed = { ...identite };
  const strip = s => String(s || '').toLowerCase().replace(/[^a-z0-9@.]/g, '');
  if (source.emails.length) {
    const exact = source.emails.find(e => e.toLowerCase() === String(fixed.email || '').toLowerCase());
    fixed.email = exact || source.emails.find(e => strip(e) === strip(fixed.email)) || (fixed.email ? fixed.email : source.emails[0]);
  }
  if (source.links.length) fixed.liens = [...new Set([...(fixed.liens || []), ...source.links])].slice(0, 4);
  return fixed;
}
