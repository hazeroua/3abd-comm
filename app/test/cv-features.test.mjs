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
    const withPhoto = await renderCvPdf(sampleCv, 'fr', service.read('processed'));
    const withoutPhoto = await renderCvPdf(sampleCv);
    assert.ok(withPhoto.includes(Buffer.from('/Subtype /Image')));
    assert.equal(withoutPhoto.includes(Buffer.from('/Subtype /Image')), false);
    assert.ok((await inspectCvPdf(withPhoto)).mots > 10, 'la photo ne rend pas le texte illisible');
    service.remove();
    assert.equal(service.state().presente, false);
  } finally { rmSync(dir, { recursive: true, force: true }); }
});
