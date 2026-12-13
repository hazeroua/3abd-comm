import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import sharp from 'sharp';
import PDFDocument from 'pdfkit';
import { inspectCvPdf } from '../lib/ats.mjs';
import { renderCvPdf } from '../lib/cv.mjs';
import { createPhotoService } from '../lib/photo.mjs';

const sampleCv = { nom: 'Camille Durand', titre: 'Stage marketing', contact: { email: 'camille@example.com', ville: 'Paris' }, profil: 'Étudiante en école de commerce.', experiences: [{ poste: 'Assistante marketing', organisation: 'Studio', dates: '2025', puces: ['Campagnes et analyses'] }], formations: [{ intitule: 'Programme Grande École', etablissement: 'École', dates: '2024-2027', details: ['Commerce'] }], competences: ['Excel', 'Canva'] };

test('diagnostic : un PDF image sans texte est signalé, sans score ATS inventé', async () => {
  const image = await sharp({ create: { width: 400, height: 500, channels: 3, background: '#ffffff' } }).png().toBuffer();
  const doc = new PDFDocument(); const chunks = [];
  const buffer = await new Promise(resolve => { doc.on('data', x => chunks.push(x)); doc.on('end', () => resolve(Buffer.concat(chunks))); doc.image(image, 0, 0, { width: 400 }); doc.end(); });
  const result = await inspectCvPdf(buffer);
  assert.equal(result.statut, 'illisible');
  assert.equal(result.mots, 0);
  assert.match(result.raisons[0], /texte sélectionnable/);
});

test('photo : originale conservée, fond retiré séparément, PDF avec image puis sans image', async () => {
  const dir = mkdtempSync(join(tmpdir(), '3abd-photo-'));
  try {
    const service = createPhotoService(dir);
    const image = await sharp({ create: { width: 320, height: 320, channels: 3, background: '#f5f5f5' } }).png().toBuffer();
    await service.upload(image);
    const original = service.read();
    assert.equal(service.state().fondRetire, false);
    await service.removeBackground();
    assert.equal(service.state().fondRetire, true);
    assert.deepEqual(service.read(), original, 'la retouche ne change pas l’original');
    // Régression : la version détourée doit vraiment contenir de la transparence.
    const meta = await sharp(service.read('processed')).metadata();
    assert.equal(meta.hasAlpha, true, 'canal de transparence présent');
    const { data: alpha } = await sharp(service.read('processed')).extractChannel(3).raw().toBuffer({ resolveWithObject: true });
    assert.ok(alpha.some(v => v < 30), 'une partie de l’image est transparente');
    const withPhoto = await renderCvPdf(sampleCv, 'fr', service.read('processed'));
    const withoutPhoto = await renderCvPdf(sampleCv);
    assert.ok(withPhoto.includes(Buffer.from('/Subtype /Image')));
    assert.equal(withoutPhoto.includes(Buffer.from('/Subtype /Image')), false);
    assert.ok((await inspectCvPdf(withPhoto)).mots > 10, 'la photo ne rend pas le texte illisible');
    service.remove();
    assert.equal(service.state().presente, false);
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

test('CV d’origine : photo, fond et adresse coupée en fin de ligne relus dans le PDF ; style repris sur une page', async () => {
  const { default: PDFDocument } = await import('pdfkit');
  const { readCvSource, fixIdentity } = await import('../lib/cv-source.mjs');
  const { default: sharpLib } = await import('sharp');
  const face = await sharpLib({ create: { width: 300, height: 360, channels: 3, background: '#8a5a33' } }).png().toBuffer();
  const logo = await sharpLib({ create: { width: 400, height: 100, channels: 3, background: '#555555' } }).png().toBuffer();
  const source = await new Promise(resolve => {
    const doc = new PDFDocument({ size: 'A4', margin: 0 }); const chunks = [];
    doc.on('data', c => chunks.push(c)); doc.on('end', () => resolve(Buffer.concat(chunks)));
    doc.rect(0, 0, doc.page.width, doc.page.height).fill('#cbeaf0');
    doc.image(logo, 50, 700, { width: 170 }); doc.image(face, 50, 30, { width: 130 });
    doc.fillColor('#000').font('Helvetica').fontSize(9).text('Adresse mail : camille.durand@ecole-', 50, 300).text('paris.fr', 50, 312).text('Github : https://github.com/camille', 50, 330);
    doc.end();
  });
  const read = await readCvSource(source);
  assert.equal(read.background, '#cbeaf0');
  assert.deepEqual(read.emails, ['camille.durand@ecole-paris.fr']);
  assert.deepEqual(read.links, ['https://github.com/camille']);
  const meta = await sharpLib(read.photo).metadata();
  assert.deepEqual([meta.width, meta.height], [300, 360], 'la photo, pas le logo');
  assert.equal(fixIdentity({ email: 'camille.durand@ecoleparis.fr' }, read).email, 'camille.durand@ecole-paris.fr', 'adresse recollée');
  const style = { disposition: 'deux_colonnes', colonne_laterale: 'gauche', couleur_fond: '#cbeaf0', couleur_laterale: '#cbeaf0', couleur_titres: '#111111', couleur_texte: '#222222', police_nom: 'serif', police_titres: 'sans', titres_majuscules: true, separateur_colonnes: true, photo: true, sections_laterales: ['contact', 'competences'], ordre_principal: ['profil', 'experiences', 'formations'], titres_sections: { profil: 'Récapitulatif personnel' } };
  const long = { ...sampleCv, experiences: Array.from({ length: 6 }, (_, i) => ({ poste: `Stage ${i}`, organisation: 'Entreprise', dates: '2025', puces: ['Une puce assez longue pour occuper de la place sur la page du CV', 'Une autre puce'] })) };
  const pdf = await renderCvPdf(long, 'fr', face, style);
  const { getDocument } = await import('pdfjs-dist/legacy/build/pdf.mjs');
  const task = getDocument({ data: new Uint8Array(pdf), verbosity: 0 });
  const doc = await task.promise;
  assert.equal(doc.numPages, 1, 'tient sur une page');
  const text = (await (await doc.getPage(1)).getTextContent()).items.map(i => i.str).join(' ');
  assert.match(text, /Récapitulatif personnel/, 'titres du CV d’origine');
  await task.destroy();
  assert.ok(pdf.includes(Buffer.from('/Subtype /Image')), 'photo reprise');
});
