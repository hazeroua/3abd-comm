import { mkdirSync, existsSync, readFileSync, writeFileSync, rmSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import sharp from 'sharp';

const modelPath = join(dirname(fileURLToPath(import.meta.url)), '..', 'models', 'u2netp.onnx');

export function createPhotoService(dataDir) {
  const dir = join(dataDir, 'photo');
  mkdirSync(dir, { recursive: true });
  const original = join(dir, 'original.png');
  const processed = join(dir, 'processed.png');
  const state = () => ({ presente: existsSync(original), fondRetire: existsSync(processed) });

  async function upload(buffer) {
    if (!buffer.length || buffer.length > 5 * 1024 * 1024) throw new Error('Photo attendue (5 Mo maximum).');
    const meta = await sharp(buffer, { limitInputPixels: 20_000_000 }).metadata().catch(() => null);
    if (!meta || !['jpeg', 'png', 'webp'].includes(meta.format)) throw new Error('Photo JPG, PNG ou WebP attendue.');
    if (meta.width < 160 || meta.height < 160) throw new Error('Photo trop petite : 160 × 160 pixels minimum.');
    const png = await sharp(buffer).rotate().resize(900, 900, { fit: 'inside', withoutEnlargement: true }).png().toBuffer();
    writeFileSync(original, png); // Le PNG normalisé ne contient pas les métadonnées EXIF.
    rmSync(processed, { force: true });
    return state();
  }

  async function removeBackground() {
    if (!existsSync(original)) throw new Error('Ajoute d’abord une photo.');
    // U²-Net léger, exécuté localement : la photo ne quitte pas le service.
    const ort = await import('onnxruntime-node');
    const session = await ort.InferenceSession.create(modelPath);
    const source = readFileSync(original);
    const { width, height } = await sharp(source).metadata();
    const rgb = await sharp(source).flatten({ background: '#ffffff' }).resize(320, 320, { fit: 'fill' }).removeAlpha().raw().toBuffer();
    const pixels = 320 * 320;
    const values = new Float32Array(pixels * 3);
    const mean = [0.485, 0.456, 0.406], std = [0.229, 0.224, 0.225];
    for (let i = 0; i < pixels; i++) for (let c = 0; c < 3; c++) values[c * pixels + i] = (rgb[i * 3 + c] / 255 - mean[c]) / std[c];
    const input = new ort.Tensor('float32', values, [1, 3, 320, 320]);
    const output = await session.run({ [session.inputNames[0]]: input });
    const raw = output[session.outputNames[0]].data;
    const mask = new Uint8Array(pixels);
    let min = Infinity, max = -Infinity;
    for (let i = 0; i < pixels; i++) { min = Math.min(min, raw[i]); max = Math.max(max, raw[i]); }
    for (let i = 0; i < pixels; i++) mask[i] = Math.round(255 * (raw[i] - min) / (max - min || 1));
    const alpha = await sharp(mask, { raw: { width: 320, height: 320, channels: 1 } }).resize(width, height).raw().toBuffer();
    const png = await sharp(source).removeAlpha().joinChannel(alpha, { raw: { width, height, channels: 1 } }).png().toBuffer();
    writeFileSync(processed, png);
    return state();
  }

  function read(variant = 'original') {
    const file = variant === 'processed' ? processed : original;
    return existsSync(file) ? readFileSync(file) : null;
  }
  function remove() { rmSync(original, { force: true }); rmSync(processed, { force: true }); return state(); }
  return { state, upload, removeBackground, read, remove };
}
