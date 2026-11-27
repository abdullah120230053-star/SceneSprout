import { createReadStream } from 'node:fs';
import { readFile, stat } from 'node:fs/promises';
import { join } from 'node:path';
import { once } from 'node:events';
import { finished, pipeline } from 'node:stream/promises';
import PDFDocument from 'pdfkit';
import { PDFDocument as ReadablePDF } from 'pdf-lib';
import { Zip, ZipPassThrough } from 'fflate';
import sharp from 'sharp';
import { kdpMinPages, pageCount } from './public/book-format.js';

const font = new URL('./node_modules/@fontsource/noto-sans/files/noto-sans-latin-400-normal.woff', import.meta.url);
const bold = new URL('./node_modules/@fontsource/noto-sans/files/noto-sans-latin-700-normal.woff', import.meta.url);
const { fileURLToPath } = await import('node:url');
const regularFont = fileURLToPath(font);
const boldFont = fileURLToPath(bold);
const inch = 72;
const bleed = 9;

export function printDimensions(brief) {
  const [width, height] = brief.trim.split('x').map(value => Number(value) * inch);
  const pages = pageCount(brief);
  const spine = pages * (brief.layout === 'pair' ? 0.002347 : 0.002252) * inch;
  return { width, height, pages, spine, wrapWidth: 2 * width + spine + 2 * bleed, wrapHeight: height + 2 * bleed };
}

function centered(doc, value, x, y, width, height, preferred, color, face = boldFont, minimum = 8) {
  if (!value) return;
  doc.font(face).fillColor(color);
  for (let size = preferred; size >= minimum; size--) {
    doc.fontSize(size);
    if (doc.heightOfString(value, { width }) <= height) {
      doc.text(value, x, y, { width, align: 'center', height });
      return;
    }
  }
  doc.text(value, x, y, { width, align: 'center', height, ellipsis: true });
}

export function interior(doc, book, dir) {
  const { width, height, pages } = printDimensions(book.brief);
  const size = [width, height];
  const add = () => doc.addPage({ size, margin: 0 });
  const place = (file, x) => doc.image(join(dir, file), x, 30, {
    fit: [width - 63, height - 60], align: 'center', valign: 'center',
  });
  for (let index = 0; index < book.plan.pages.length; index++) {
    add();
    const page = book.plan.pages[index];
    place(page.image, book.brief.layout !== 'double' || index % 2 === 0 ? 36 : 27);
    if (book.brief.layout !== 'double') add();
    if (book.brief.layout === 'pair') place(page.color, 27);
  }
  if (book.brief.layout === 'double' && book.brief.count < pages) add();
}

export async function cover(doc, book, dir) {
  const { width, height, spine, wrapWidth, wrapHeight } = printDimensions(book.brief);
  const front = bleed + width + spine;
  const artWidth = width + bleed;
  const pixelsWide = Math.ceil(artWidth * 300 / inch);
  const pixelsHigh = Math.ceil(wrapHeight * 300 / inch);
  const gradient = Buffer.alloc(pixelsHigh * 4);
  for (let row = 0; row < pixelsHigh; row++) {
    const position = row / pixelsHigh;
    const strength = Math.max(0, Math.min(0.91, (0.48 - position) * 5.8));
    gradient.set([18, 29, 40, Math.round(strength * 255)], row * 4);
  }
  const overlay = await sharp(gradient, { raw: { width: 1, height: pixelsHigh, channels: 4 } })
    .resize(pixelsWide, pixelsHigh, { fit: 'fill' }).png().toBuffer();
  const artwork = await sharp(join(dir, book.cover))
    .resize(pixelsWide, pixelsHigh, { fit: 'cover' })
    .composite([{ input: overlay }])
    .flatten({ background: '#203f35' }).jpeg({ quality: 93, chromaSubsampling: '4:4:4' }).toBuffer();
  doc.addPage({ size: [wrapWidth, wrapHeight], margin: 0 });
  doc.rect(0, 0, wrapWidth, wrapHeight).fill('#203f35');
  doc.image(artwork, front, 0, { width: artWidth, height: wrapHeight });
  centered(doc, book.plan.title, front + 39, height * 0.085 + bleed, width - 78, height * 0.17, 44, '#fff3d9');
  centered(doc, book.plan.subtitle, front + 39, height * 0.27 + bleed, width - 78, height * 0.09, 15, '#fff3d9', regularFont);
  centered(doc, book.plan.title, bleed + 39, height * 0.205, width - 78, height * 0.13, 28, '#fff3d9');
  centered(doc, book.plan.backBlurb, bleed + 57, height * 0.37, width - 114, height * 0.3, 17, '#fff3d9', regularFont);
  // Leave the back panel's lower right corner clear for KDP's barcode.
}

export function listing(book) {
  const p = book.plan;
  const d = printDimensions(book.brief);
  return [
    'TITLE', p.title, '', 'SUBTITLE', p.subtitle, '', 'DESCRIPTION', p.description, '',
    'KEYWORDS', ...p.keywords.map((word, index) => (index + 1) + '. ' + word),
    '', 'PRINT SETTINGS', book.brief.layout === 'pair'
      ? 'Premium color interior on white paper. No interior bleed.'
      : 'Black-and-white interior on white paper. No interior bleed.',
    'Trim: ' + book.brief.trim.replace('x', ' × ') + ' inches',
    'Interior pages: ' + d.pages, 'Coloring designs: ' + book.brief.count,
    ...(d.pages < kdpMinPages ? ['Printable edition. KDP paperback submission requires at least ' + kdpMinPages + ' interior pages.'] : []),
    'Wrap: ' + (d.wrapWidth / inch).toFixed(3) + ' × ' + (d.wrapHeight / inch).toFixed(3) + ' inches including bleed.',
    '', 'AI DISCLOSURE', 'Disclose AI-generated illustrations and any AI-generated text retained in the published book as applicable. Review the files in KDP Print Previewer.',
  ].join('\n');
}

export async function pdfFile(file, draw, { title } = {}) {
  const { createWriteStream } = await import('node:fs');
  const doc = new PDFDocument({ autoFirstPage: false, info: { Title: title ?? 'Coloring book' } });
  const dest = createWriteStream(file);
  const done = pipeline(doc, dest);
  done.catch(() => {});
  try {
    await draw(doc);
    doc.end();
    await done;
  } catch (error) {
    doc.destroy();
    dest.destroy();
    await done.catch(() => {});
    throw error;
  }
}

export async function verifyPrintFiles(paths, brief) {
  const { width, height, pages, wrapWidth, wrapHeight } = printDimensions(brief);
  for (const [name, expected, w, h] of [
    ['interior.pdf', pages, width, height],
    ['wrap-cover.pdf', 1, wrapWidth, wrapHeight],
  ]) {
    if ((await stat(paths[name])).size > 650_000_000) throw new Error(name + ' exceeds the KDP file size limit.');
    const file = await ReadablePDF.load(await readFile(paths[name]));
    if (file.getPageCount() !== expected || file.getPages().some(page =>
      Math.abs(page.getWidth() - w) > 0.01 || Math.abs(page.getHeight() - h) > 0.01)) {
      throw new Error('Print verification failed for ' + name + '.');
    }
  }
}

export function sceneSheet(doc, reference, outline, source) {
  const size = [792, 612];
  doc.addPage({ size, margin: 0 });
  centered(doc, 'Color the scene', 36, 25, 720, 42, 25, '#26352d');
  for (const [label, file, x] of [['Reference', reference, 36], ['Coloring page', outline, 408]]) {
    centered(doc, label, x, 78, 348, 24, 13, '#26352d');
    doc.image(file, x, 106, { fit: [348, 448], align: 'center', valign: 'center' });
  }
  const credit = source?.credit || (source ? 'Reference source: ' + source.domain : 'Original SceneSprout illustration');
  doc.font(regularFont).fontSize(9).fillColor('#314b42')
    .text(credit, 36, 577, { width: 720, align: 'center', ...(source?.link && { link: source.link, underline: true }) });
}

export async function zipFiles(response, files) {
  const archive = new Zip((error, bytes, final) => {
    if (error) response.destroy(error);
    else if (final) response.end(bytes);
    else response.write(bytes);
  });
  try {
    for (const [name, file] of Object.entries(files)) {
      const entry = new ZipPassThrough(name);
      entry.size = (await stat(file)).size;
      archive.add(entry);
      for await (const chunk of createReadStream(file)) {
        if (response.destroyed) throw new Error('Download disconnected.');
        entry.push(chunk);
        if (response.writableNeedDrain) await once(response, 'drain', { signal: AbortSignal.timeout(30000) });
      }
      entry.push(new Uint8Array(), true);
    }
    archive.end();
    await finished(response);
  } catch (error) {
    archive.terminate();
    throw error;
  }
}

