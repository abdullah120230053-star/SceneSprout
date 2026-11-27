import { createServer } from 'node:http';
import { createReadStream } from 'node:fs';
import { mkdir, readFile, readdir, rename, rm, stat, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { randomUUID } from 'node:crypto';
import sharp from 'sharp';
import { generateArtwork, imageModel, outlineScene, planBook, planSceneRequest, requireKey, reviewBatch } from './openai.mjs';
import { cover, interior, listing, pdfFile, printDimensions, sceneSheet, verifyPrintFiles, zipFiles } from './print.mjs';
import { fetchSceneImage, findSceneReference, getSource, searchScenes } from './scene-search.mjs';
import { designRangeMessage, kdpMinPages, minimumDesigns, pageCount, validDesignCount } from './public/book-format.js';

const root = fileURLToPath(new URL('./', import.meta.url));
const data = process.env.INKLEAF_DATA_DIR || join(root, 'data');
const scenes = join(data, 'scenes');
const port = Number(process.env.PORT || 4317);
const origin = 'http://127.0.0.1:' + port;
const jobs = new Map();
let drawingScene = false;
const staticFiles = new Map([
  ['/', ['public/index.html', 'text/html; charset=utf-8']],
  ['/app.js', ['public/app.js', 'text/javascript; charset=utf-8']],
  ['/book-format.js', ['public/book-format.js', 'text/javascript; charset=utf-8']],
  ['/scenes.js', ['public/scenes.js', 'text/javascript; charset=utf-8']],
  ['/style.css', ['public/style.css', 'text/css; charset=utf-8']],
  ['/assets/scene-example.pdf', ['public/assets/scene-example.pdf', 'application/pdf']],
  ['/assets/spider-man-sample.pdf', ['public/assets/spider-man-sample.pdf', 'application/pdf']],
  ...['desert-cover', 'desert-bazaar', 'desert-bazaar-color', 'desert-courtyard', 'desert-courtyard-color', 'desert-carpet', 'scene-reference', 'scene-outline', 'spider-man-reference', 'spider-man-outline'].map(name => [
    '/assets/' + name + '.webp', ['public/assets/' + name + '.webp', 'image/webp'],
  ]),
  ['/fonts/dm.woff2', ['node_modules/@fontsource/dm-sans/files/dm-sans-latin-400-normal.woff2', 'font/woff2']],
  ['/fonts/dm-bold.woff2', ['node_modules/@fontsource/dm-sans/files/dm-sans-latin-700-normal.woff2', 'font/woff2']],
  ['/fonts/fraunces.woff2', ['node_modules/@fontsource/fraunces/files/fraunces-latin-600-normal.woff2', 'font/woff2']],
]);
await mkdir(data, { recursive: true });

class InputError extends Error {
  constructor(message, status = 400) {
    super(message);
    this.status = status;
  }
}

const dir = id => join(data, id);
const text = (value, maximum) => typeof value === 'string' ? value.trim().slice(0, maximum) : '';
const distinct = (value, options) => options.includes(value) ? value : options[0];

function normalizeBrief(input) {
  const brief = {
    concept: text(input.concept, 30000),
    audience: text(input.audience, 150) || 'Follow the brief',
    style: text(input.style, 280) || 'Follow the brief',
    artDetail: input.artDetail === 'kids' ? 'kids' : 'detailed',
    referenceNote: text(input.referenceNote, 400),
    count: Number(input.count),
    trim: distinct(input.trim, ['8.5x11', '8x10', '8.5x8.5', '6x9']),
    layout: distinct(input.layout, ['single', 'pair', 'double']),
    quality: distinct(input.quality, ['max', 'xhigh', 'high', 'medium']),
  };
  if (brief.concept.length < 10) throw new InputError('Enter a brief or story with at least 10 characters.');
  if (!validDesignCount(brief.count, brief.layout)) {
    throw new InputError(designRangeMessage(brief.layout));
  }
  return brief;
}

function printCopy(input) {
  const keywords = Array.isArray(input.keywords) ? input.keywords.map(word => text(word, 50)).filter(Boolean) : [];
  if (keywords.length !== 7 || new Set(keywords.map(word => word.toLowerCase())).size !== 7) {
    throw new InputError('Enter seven distinct keyword phrases, one per line.');
  }
  const title = text(input.title, 72);
  const description = text(input.description, 2400);
  const backBlurb = text(input.backBlurb, 450);
  if (!title || !description || !backBlurb) throw new InputError('A title, description, and back cover blurb are required.');
  return { title, subtitle: text(input.subtitle, 100), description, backBlurb, keywords };
}

async function readJson(req) {
  if (!/^application\/json(?:;|$)/i.test(req.headers['content-type'] || '')) throw new InputError('Expected a JSON request.', 415);
  const chunks = [];
  let size = 0;
  for await (const chunk of req) {
    size += chunk.length;
    if (size > 9_000_000) throw new InputError('Request is too large. Choose a reference image under 6 MB.', 413);
    chunks.push(chunk);
  }
  let value;
  try { value = JSON.parse(Buffer.concat(chunks).toString()); }
  catch { throw new InputError('The request contains invalid JSON.'); }
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw new InputError('Expected a JSON object.');
  return value;
}

async function save(book) {
  book.updated = new Date().toISOString();
  const file = join(dir(book.id), 'book.json');
  await writeFile(file + '.new', JSON.stringify(book, null, 2));
  await rename(file + '.new', file);
}

async function load(id) {
  try { return JSON.parse(await readFile(join(dir(id), 'book.json'), 'utf8')); }
  catch (error) {
    if (error.code === 'ENOENT') throw new InputError('Book not found.', 404);
    throw error;
  }
}

function current(book) {
  const job = jobs.get(book.id);
  return { ...book, job: job && { stage: job.stage, label: job.label, done: job.done, total: job.total, stopping: job.stopping } };
}

function checkIdle(id) {
  if (jobs.has(id)) throw new InputError('Wait for the current task to finish.', 409);
}

function start(book, stage, total, work) {
  checkIdle(book.id);
  const job = { stage, done: 0, total, label: 'Starting…', stopping: false };
  jobs.set(book.id, job);
  book.error = '';
  void (async () => {
    try {
      await save(book);
      await work(job);
    } catch (error) {
      book.error = error.message || 'Something went wrong. Try again.';
      await save(book).catch(console.error);
    } finally {
      jobs.delete(book.id);
    }
  })();
}

function startPlan(book) {
  requireKey();
  start(book, 'plan', 1, async job => {
    job.label = 'Planning scenes and listing copy';
    const plan = await planBook(book.brief);
    const copy = printCopy(plan);
    book.plan = {
      ...copy, coverPrompt: text(plan.coverPrompt, 1600),
      pages: plan.pages.map((page, index) => ({
        title: text(page.title, 100) || 'Design ' + (index + 1), prompt: text(page.prompt, 1600),
        ...(book.autoSearch && { searchQuery: text(page.searchQuery, 160) }),
      })),
    };
    if (!book.plan.coverPrompt || book.plan.pages.some(page => !page.prompt)) {
      book.plan = null;
      throw new Error('The outline contains an empty prompt. Try planning again.');
    }
    await save(book);
    if (book.autoBuild) await generateAll(book, job, tasksFor(book, 'pending'), true);
  });
}

async function referenceImage(value) {
  if (!value) return null;
  if (typeof value !== 'string' || !/^data:image\/(png|jpeg|webp);base64,[A-Za-z0-9+/=]+$/.test(value)) {
    throw new InputError('Choose a PNG, JPEG, or WebP reference image.');
  }
  const bytes = Buffer.from(value.split(',')[1], 'base64');
  if (bytes.length > 6_000_000) throw new InputError('Choose a reference image under 6 MB.');
  try {
    const image = sharp(bytes, { limitInputPixels: 25_000_000 });
    if (!['png', 'jpeg', 'webp'].includes((await image.metadata()).format)) throw new Error('Unsupported image.');
    return await image.rotate().resize({ width: 1536, height: 1536, fit: 'inside', withoutEnlargement: true }).flatten({ background: '#fff' }).png().toBuffer();
  } catch {
    throw new InputError('The reference could not be read or its dimensions are too large.');
  }
}

function tasksFor(book, selection) {
  const items = [];
  for (const [index, page] of book.plan.pages.entries()) {
    const key = 'p' + (index + 1);
    if ((selection === 'pending' && !page.image) || selection === key) {
      items.push({ key, page, mode: 'line' });
    }
    if (book.brief.layout === 'pair' && (
      (selection === 'pending' && !page.color) || selection === key || selection === key + '-color'
    )) items.push({ key: key + '-color', page, mode: 'color' });
  }
  if ((selection === 'pending' && !book.cover) || selection === 'cover') items.push({ key: 'cover', mode: 'cover' });
  return items;
}

function startArtwork(book, selection, autoReview) {
  requireKey();
  const items = tasksFor(book, selection);
  if (!items.length) throw new InputError('There is no matching artwork to generate.');
  start(book, 'art', items.length, job => generateAll(book, job, items, autoReview));
}

async function generateAll(book, job, items, autoReview) {
    Object.assign(job, { stage: 'art', done: 0, total: items.length });
    const folder = dir(book.id);
    const reference = book.reference ? await readFile(join(folder, 'reference.png')) : null;
    const usedLinks = new Set(book.plan.pages.map(page => page.source?.link).filter(Boolean));
    for (const item of items) {
      if (job.stopping) break;
      let inputImage = item.mode === 'color' ? await readFile(join(folder, item.page.image)) : reference;
      if (book.autoSearch && item.mode === 'line') {
        job.label = 'Finding a reference for ' + item.page.title;
        const query = item.page.searchQuery || text(item.page.title + ' ' + book.searchFallback, 160);
        const found = await findSceneReference(query, usedLinks);
        if (job.stopping) break;
        if (found) {
          inputImage = found.image;
          const { title, link, domain } = found.source;
          item.page.source = { title, link, domain };
          usedLinks.add(link);
        } else {
          delete item.page.source;
        }
      }
      job.label = item.mode === 'cover' ? 'Illustrating the front cover' : (item.mode === 'color' ? 'Painting ' : 'Drawing ') + item.page.title;
      const scene = item.mode === 'cover' ? book.plan.coverPrompt : item.page.prompt;
      const bytes = await generateArtwork(book.brief, scene, inputImage, null, item.mode);
      const name = item.key + '-' + randomUUID() + (item.mode === 'line' ? '.png' : '.jpg');
      const field = item.mode === 'cover' ? 'cover' : item.mode === 'color' ? 'color' : 'image';
      const target = item.page || book;
      const previous = [target[field]];
      if (field === 'image' && target.color) {
        previous.push(target.color);
        delete target.color;
      }
      await writeFile(join(folder, name), bytes);
      target[field] = name;
      book.review = null;
      await save(book);
      await Promise.all(previous.filter(Boolean).map(file => rm(join(folder, file), { force: true })));
      job.done++;
    }
    if (autoReview && !job.stopping && complete(book)) await review(book, job);
}

const complete = book => Boolean(book.cover && book.plan?.pages.every(page => page.image && (book.brief.layout !== 'pair' || page.color)));

async function review(book, job) {
  const folder = dir(book.id);
  const assets = book.plan.pages.flatMap((page, index) => {
    const id = 'p' + (index + 1);
    return [
      { id, title: page.title + ' — coloring page', file: join(folder, page.image) },
      ...(book.brief.layout === 'pair'
        ? [{ id: id + '-color', title: page.title + ' — matching color reference', file: join(folder, page.color) }]
        : []),
    ];
  });
  const coverAsset = { id: 'cover', title: 'Front cover artwork', file: join(folder, book.cover) };
  const issues = [];
  const { width, height } = printDimensions(book.brief);
  for (const asset of [...assets, coverAsset]) {
    if (job.stopping) return;
    const image = await sharp(asset.file).metadata();
    const fitted = Math.min((width - 63) / image.width, (height - 60) / image.height);
    if (asset.id !== 'cover' && 72 / fitted < 300) {
      issues.push({ asset: asset.id, severity: 'fix', message: 'Interior artwork is below 300 effective DPI.' });
    }
  }
  const batches = [];
  for (let i = 0; i < assets.length; i += 4) batches.push(assets.slice(i, i + 4));
  batches.push([coverAsset]);
  Object.assign(job, { stage: 'review', done: 0, total: batches.length });
  for (const [index, batch] of batches.entries()) {
    if (job.stopping) return;
    job.label = 'Checking artwork and listing · batch ' + (index + 1) + ' of ' + batches.length;
    const result = await reviewBatch(book.brief, book.plan, batch);
    const allowed = new Set(batch.map(asset => asset.id));
    if (allowed.has('cover')) allowed.add('listing');
    for (const item of result) {
      if (allowed.has(item.asset) && text(item.message, 350)) issues.push({ ...item, message: text(item.message, 350) });
    }
    job.done++;
  }
  book.review = { issues, date: new Date().toISOString() };
  await save(book);
}

async function exportBook(book, res, draft) {
  if (!complete(book) || !book.review) throw new InputError('Generate all artwork and run the final checks before exporting.', 409);
  if (!draft && book.review.issues.some(issue => issue.severity === 'fix')) {
    throw new InputError('Resolve the flagged fixes before downloading the final package. A review draft is available.', 409);
  }
  checkIdle(book.id);
  const printableOnly = pageCount(book.brief) < kdpMinPages;
  jobs.set(book.id, { stage: 'export', label: 'Preparing print files', done: 0, total: 1 });
  const folder = dir(book.id);
  const output = join(folder, 'export');
  try {
    await mkdir(output, { recursive: true });
    const paths = Object.fromEntries(['interior.pdf', 'wrap-cover.pdf', 'kdp-listing.txt', 'review.txt'].map(name => [name, join(output, name)]));
    await pdfFile(paths['interior.pdf'], doc => interior(doc, book, folder), { title: book.plan.title });
    await pdfFile(paths['wrap-cover.pdf'], doc => cover(doc, book, folder), { title: book.plan.title });
    await verifyPrintFiles(paths, book.brief);
    await writeFile(paths['kdp-listing.txt'], listing(book));
    await writeFile(paths['review.txt'], [
      'GPT artwork and listing review', 'Reviewed ' + book.review.date,
      'Export check passed: PDF dimensions and page counts match the print settings.', '',
      ...book.review.issues.map(item => item.severity.toUpperCase() + ' [' + item.asset + '] ' + item.message),
      ...(book.review.issues.length ? [] : ['No issues flagged.']),
      ...(book.autoSearch ? [
        '', 'Visual references from Google Images',
        ...book.plan.pages.map(page => page.title + (page.source ? ' — ' + page.source.link : ' — original illustration from the brief')),
      ] : []),
      '', printableOnly
        ? 'Printable edition. KDP paperback submission requires at least ' + kdpMinPages + ' interior pages.'
        : 'Use KDP Print Previewer to confirm the final layout and Amazon submission settings.',
    ].join('\n'));
    const filename = draft ? 'scenesprout-review-draft.zip' : printableOnly ? 'scenesprout-printable-book.zip' : 'scenesprout-kdp-book.zip';
    res.writeHead(200, { 'Content-Type': 'application/zip', 'Content-Disposition': 'attachment; filename="' + filename + '"' });
    await zipFiles(res, paths);
  } finally {
    jobs.delete(book.id);
  }
}

function json(res, body, status = 200) {
  res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8' });
  res.end(JSON.stringify(body));
}

async function streamFile(res, path, type) {
  const info = await stat(path);
  res.writeHead(200, { 'Content-Type': type, 'Content-Length': info.size });
  createReadStream(path).on('error', error => res.destroy(error)).pipe(res);
}

async function createBook(input, searchFallback = null) {
  const brief = normalizeBrief(input);
  const reference = await referenceImage(input.reference);
  const book = { id: randomUUID(), brief, reference: Boolean(reference), autoBuild: input.autoBuild === true, plan: null, review: null };
  if (searchFallback !== null) Object.assign(book, { autoSearch: true, searchFallback });
  await mkdir(dir(book.id));
  if (reference) await writeFile(join(dir(book.id), 'reference.png'), reference);
  await save(book);
  startPlan(book);
  return current(book);
}

async function saveScene(source, reference, detail) {
  const outline = await outlineScene(reference, detail);
  const id = randomUUID();
  const folder = join(scenes, id);
  await mkdir(folder, { recursive: true });
  const referenceFile = join(folder, 'reference.png');
  const drawingFile = join(folder, 'outline.png');
  await Promise.all([writeFile(referenceFile, reference), writeFile(drawingFile, outline)]);
  await pdfFile(join(folder, 'coloring-sheet.pdf'),
    doc => sceneSheet(doc, referenceFile, drawingFile, source), { title: 'Color the scene' });
  return { id, title: source.title, link: source.link, domain: source.domain };
}

async function sceneRoutes(req, res, path) {
  if (path === '/api/scenes/create' && req.method === 'POST') {
    requireKey();
    if (!process.env.SERPAPI_KEY?.trim()) throw new InputError('Connect Google Images search before starting.', 503);
    const input = await readJson(req);
    const prompt = text(input.prompt, 30000);
    if (prompt.length < 10) throw new InputError('Describe your scene or book in at least 10 characters.');
    if (drawingScene) throw new InputError('Wait for the current scene request to finish.', 409);
    drawingScene = true;
    try {
      const plan = await planSceneRequest(prompt);
      const query = text(plan.query, 160);
      if (plan.kind === 'book') {
        const layout = distinct(plan.layout, ['single', 'pair', 'double']);
        const count = plan.count === 0 ? minimumDesigns(layout) : plan.count;
        const book = await createBook({
          concept: prompt, count, layout, audience: plan.audience, style: plan.style, artDetail: plan.artDetail, autoBuild: true,
        }, query);
        return json(res, { kind: 'book', id: book.id }, 202);
      }
      const found = await findSceneReference(query || text(prompt, 160));
      if (!found) throw new InputError('No usable reference was found. Try describing the scene more specifically.', 404);
      const sheet = await saveScene(found.source, found.image, plan.artDetail === 'detailed' ? 'detailed' : 'bold');
      return json(res, { kind: 'sheet', ...sheet }, 201);
    } finally {
      drawingScene = false;
    }
  }
  if (path === '/api/scenes/search' && req.method === 'POST') {
    const input = await readJson(req);
    const query = text(input.query, 160);
    if (query.length < 3) throw new InputError('Enter a cartoon title or describe a scene.');
    return json(res, await searchScenes(query, input.rights === true));
  }
  if (path === '/api/scenes/draw' && req.method === 'POST') {
    requireKey();
    const input = await readJson(req);
    if (drawingScene) throw new InputError('Wait for the current coloring sheet to finish.', 409);
    const source = getSource(text(input.source, 36));
    drawingScene = true;
    try {
      const reference = await fetchSceneImage(source);
      return json(res, await saveScene(source, reference, input.detail === 'detailed' ? 'detailed' : 'bold'), 201);
    } finally {
      drawingScene = false;
    }
  }
  const preview = path.match(/^\/api\/scenes\/source\/([a-f0-9-]{36})$/)?.[1];
  if (preview && req.method === 'GET') {
    const image = await fetchSceneImage(getSource(preview), true);
    res.setHeader('Cache-Control', 'private, max-age=1200');
    res.writeHead(200, { 'Content-Type': 'image/png', 'Content-Length': image.length });
    return res.end(image);
  }
  const saved = path.match(/^\/api\/scenes\/([a-f0-9-]{36})\/(reference\.png|outline\.png|coloring-sheet\.pdf)$/);
  if (saved && req.method === 'GET') {
    const [, id, name] = saved;
    if (name.endsWith('.pdf')) res.setHeader('Content-Disposition', 'attachment; filename="scenesprout-coloring-sheet.pdf"');
    return streamFile(res, join(scenes, id, name), name.endsWith('.pdf') ? 'application/pdf' : 'image/png');
  }
  throw new InputError('Scene action not found.', 404);
}

async function handle(req, res) {
  if (req.headers.host !== new URL(origin).host) throw new InputError('Use ' + origin + ' to open SceneSprout.', 403);
  const url = new URL(req.url, origin);
  const path = url.pathname;
  if (!['GET', 'POST'].includes(req.method)) throw new InputError('Unsupported method.', 405);
  if (req.method === 'POST' && req.headers.origin !== origin) throw new InputError('Open the studio directly to send requests.', 403);
  if (req.method === 'GET' && staticFiles.has(path)) {
    const [file, type] = staticFiles.get(path);
    return streamFile(res, join(root, file), type);
  }
  if (path === '/api/status' && req.method === 'GET') {
    return json(res, { ready: Boolean(process.env.OPENAI_API_KEY?.trim()), searchReady: Boolean(process.env.SERPAPI_KEY?.trim()), model: imageModel });
  }
  if (path === '/api/setup' && req.method === 'POST') {
    const { key, provider } = await readJson(req);
    const names = new Map([['openai', 'OPENAI_API_KEY'], ['google', 'SERPAPI_KEY']]);
    const keyName = names.get(provider ?? 'openai');
    if (!keyName) throw new InputError('Unknown API provider.');
    const pattern = keyName === 'OPENAI_API_KEY' ? /^sk-[A-Za-z0-9_-]{16,297}$/ : /^[A-Za-z0-9_.-]{16,300}$/;
    if (typeof key !== 'string' || !pattern.test(key.trim())) {
      throw new InputError('Enter a valid API key for the selected service.');
    }
    if (keyName !== 'SERPAPI_KEY' && (jobs.size || drawingScene)) throw new InputError('Wait for your current artwork task to finish before changing image or planning keys.', 409);
    process.env[keyName] = key.trim();
    return json(res, { ready: true });
  }
  if (path.startsWith('/api/scenes/')) return sceneRoutes(req, res, path);
  if (path === '/api/books' && req.method === 'GET') {
    const ids = (await readdir(data, { withFileTypes: true }))
      .filter(entry => entry.isDirectory() && /^[a-f0-9-]{36}$/.test(entry.name))
      .map(entry => entry.name);
    const books = (await Promise.all(ids.map(id => load(id).catch(error => {
      if (error.status === 404) return null;
      throw error;
    })))).filter(Boolean);
    return json(res, books.sort((a, b) => b.updated.localeCompare(a.updated)).map(book => ({
      id: book.id, title: book.plan?.title || 'Untitled book', updated: book.updated,
      count: book.brief.count, pages: pageCount(book.brief), cover: book.cover, active: jobs.has(book.id),
    })));
  }
  if (path === '/api/books' && req.method === 'POST') {
    requireKey();
    return json(res, await createBook(await readJson(req)), 202);
  }
  const match = path.match(/^\/api\/books\/([a-f0-9-]{36})(?:\/(.*))?$/);
  if (!match) throw new InputError('Page not found.', 404);
  const [, id, action = ''] = match;
  const book = await load(id);
  if (req.method === 'GET') {
    if (action === '') return json(res, current(book));
    if (action === 'export') return exportBook(book, res, url.searchParams.get('draft') === '1');
    const asset = action.match(/^asset\/((?:p[0-9]+(?:-color)?|cover)-[a-f0-9-]{36}\.(?:png|jpg))$/)?.[1];
    if (asset && [book.cover, ...(book.plan?.pages.flatMap(page => [page.image, page.color]) ?? [])].includes(asset)) {
      res.setHeader('Cache-Control', 'private, max-age=604800, immutable');
      if (url.searchParams.get('preview') === '1') {
        const thumb = await sharp(join(dir(id), asset)).resize({ width: 480, withoutEnlargement: true })
          .webp({ quality: 83 }).toBuffer();
        res.writeHead(200, { 'Content-Type': 'image/webp', 'Content-Length': thumb.length });
        return res.end(thumb);
      }
      return streamFile(res, join(dir(id), asset), asset.endsWith('.png') ? 'image/png' : 'image/jpeg');
    }
  } else {
    const input = await readJson(req);
    if (action === 'stop') {
      const job = jobs.get(id);
      if (!['art', 'review'].includes(job?.stage)) throw new InputError('There is no running artwork or review task to pause.', 409);
      job.stopping = true;
      return json(res, current(book));
    }
    checkIdle(id);
    if (action === 'plan' && !book.plan) {
      startPlan(book);
    } else {
      if (!book.plan) throw new InputError('Plan the book first.', 409);
      if (action === 'generate') {
        const selection = text(input.selection, 24);
        if (/^p\d+-color$/.test(selection)) {
          const page = book.plan.pages[Number(selection.match(/\d+/)[0]) - 1];
          if (!page?.image) throw new InputError('Generate the line drawing first.');
        }
        startArtwork(book, selection, input.autoReview === true);
      } else if (action === 'review' && complete(book)) {
        requireKey();
        start(book, 'review', 1, job => review(book, job));
      } else if (action === 'copy') {
        Object.assign(book.plan, printCopy(input));
        book.review = null;
        await save(book);
      } else if (action === 'prompt') {
        const index = input.index;
        const prompt = text(input.prompt, 1600);
        const title = text(input.title, 100);
        if (!prompt) throw new InputError('Enter an illustration prompt.');
        if (index === 'cover') book.plan.coverPrompt = prompt;
        else {
          const page = Number.isInteger(index) && book.plan.pages[index];
          if (!page || !title) throw new InputError('Enter a scene title and prompt.');
          if (page.title !== title) book.review = null;
          Object.assign(page, { title, prompt });
        }
        await save(book);
      } else {
        throw new InputError('This action is unavailable for the current book.', 409);
      }
    }
    return json(res, current(book), 202);
  }
  throw new InputError('Page not found.', 404);
}

createServer((req, res) => {
  res.setHeader('Cache-Control', 'no-store');
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Referrer-Policy', 'no-referrer');
  res.setHeader('Cross-Origin-Resource-Policy', 'same-origin');
  res.setHeader('Content-Security-Policy', "default-src 'self'; img-src 'self' blob: data:; object-src 'none'; base-uri 'none'; frame-ancestors 'none'; form-action 'self'");
  handle(req, res).catch(error => {
    if (res.headersSent) return res.destroy(error);
    if (!error.status && error.code !== 'ENOENT') console.error(error);
    json(res, { error: error.status ? error.message : error.code === 'ENOENT' ? 'File not found.' : 'The studio could not complete this request.' }, error.status || (error.code === 'ENOENT' ? 404 : 500));
  });
}).listen(port, '127.0.0.1', () => console.log('SceneSprout is available at ' + origin));

