// Diagnostic local de lisibilité, sans prétendre prédire le comportement d'un ATS précis.
import { getDocument } from 'pdfjs-dist/legacy/build/pdf.mjs';

export async function inspectCvPdf(buffer) {
  const task = getDocument({ data: new Uint8Array(buffer), useSystemFonts: true, isEvalSupported: false });
  const pdf = await task.promise;
  const pages = [];
  try {
    for (let n = 1; n <= pdf.numPages; n++) {
      const page = await pdf.getPage(n);
      const content = await page.getTextContent();
      const items = content.items.filter(item => typeof item.str === 'string' && item.str.trim());
      pages.push(items.map(item => ({ text: item.str.trim(), x: item.transform[4], y: item.transform[5] })));
      page.cleanup();
    }
  } finally { await task.destroy(); }
  const text = pages.flat().map(item => item.text).join(' ').replace(/\s+/g, ' ').trim();
  const words = text.match(/[\p{L}\p{N}]+/gu) || [];
  const reasons = [];
  if (words.length < 45) reasons.push('Très peu de texte sélectionnable : ce PDF semble scanné ou composé d’images.');
  const hasEmail = /[\w.+-]+@[\w.-]+\.[A-Za-z]{2,}/.test(text);
  if (!hasEmail) reasons.push('Adresse e-mail introuvable dans le texte extrait.');
  const headings = /exp[ée]rience|formation|[ée]ducation|comp[ée]tence|skills|experience|education/i.test(text);
  if (!headings) reasons.push('Rubriques principales difficiles à repérer dans le texte extrait.');
  let jumps = 0;
  for (const items of pages) for (let i = 1; i < items.length; i++) {
    // Une brusque remontée dans la page peut signaler une lecture colonne par colonne.
    if (items[i].y - items[i - 1].y > 90) jumps++;
  }
  if (jumps >= 2) reasons.push('L’ordre de lecture du PDF semble interrompu : vérifie les colonnes et les dates.');
  return { statut: words.length < 45 ? 'illisible' : reasons.length ? 'a_verifier' : 'lisible', mots: words.length, pages: pages.length, extrait: text.slice(0, 1200), raisons: reasons };
}
