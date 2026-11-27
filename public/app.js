import { initScenes } from './scenes.js';
import { designRangeMessage, kdpMinPages, minimumDesigns, pageCount, validDesignCount } from './book-format.js';

const $ = selector => document.querySelector(selector);
const encode = value => String(value ?? '').replace(/[&<>"']/g, character => ({
  '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
})[character]);
const bookUrl = id => '/api/books/' + id;
const artUrl = (id, file) => bookUrl(id) + '/asset/' + encodeURIComponent(file);
const status = message => { $('#status').textContent = message; };
let book;
let stage = 'art';
let routeVersion = 0;
let poll;
let lastRender = '';
let working = false;
let apiConfigured;

const presets = {
  aladdin: {
    concept: "### Aladdin: *Nights of the Desert Palace*\n\n> I want to create an adult coloring book themed around *Aladdin*, featuring a bustling spice bazaar draped in patterned fabrics, a glittering treasure cavern, ornate palace courtyards with fountains and peacocks, and magic carpet flights over moonlit domes.\n>\n> - **Audience:** Adults and older teens.\n> - **Style:** Rich fairytale landscape art inspired by classical Arabian architecture, translated into intricate black-and-white coloring pages.\n> - **Number of pages:** 16 coloring pages (32 pages total if paired with full-color reference paintings).\n> - **Keep / Visual details:** Clean, precise black ink line art on a pure white background with no grayscale or shading. Emphasize geometric tilework, carved arches, hanging lanterns, and detailed marketplaces. Keep the characters (a street dreamer, a princess, and a flying carpet) framed within sweeping desert and palace panoramas. Overall mood: rich, adventurous, and warmly atmospheric.",
    count: 16, layout: 'pair', trim: '8.5x11', audience: 'Adults and older teens', artDetail: 'detailed', style: 'Intricate fairytale panorama, precise black ink',
  },
  cozy: {
    concept: 'Woodland Wonders. Cozy woodland animals in tiny everyday adventures around a forest cottage. Show a rabbit gathering mushrooms, a hedgehog watching the rain, a fox delivering letters, and related original scenes.',
    trim: '8.5x8.5', layout: 'single', audience: 'Kids and adults', artDetail: 'kids', style: 'Cozy picture-book characters, rounded contours, open shapes',
  },
  bold: {
    concept: 'Little Things to Color. Make each page a simple composition of familiar treasures such as a favorite teacup, a garden snail, a winding shell or a cozy reading lamp. Give each page generous room for markers.',
    trim: '8.5x8.5', layout: 'single', audience: 'Beginners, older kids, and adults', artDetail: 'kids', style: 'Bold even outlines, large closed shapes, minimal background',
  },
  seasonal: {
    concept: 'Lanterns in the Snow. Illustrate an original winter village with snowy woodland strolls, sled rides, little shops, candlelit windows and evenings around a kitchen table.',
    trim: '8.5x8.5', layout: 'single', audience: 'Kids and adults', artDetail: 'kids', style: 'Cozy winter scenes with rounded shapes and clear black outlines',
  },
  intricate: {
    concept: 'Gardens Beyond the Gate. Explore richly detailed walled gardens, arched conservatories, spiral staircases, fountains and hidden courtyards. Use plants and architecture as the focal subjects.',
    trim: '8.5x11', layout: 'single', audience: 'Adults and older teens', artDetail: 'detailed', style: 'Intricate landscape linework with architectural patterns and fine botanical details',
  },
};

async function api(path, payload) {
  const response = await fetch(path, payload === undefined ? undefined : {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(payload),
  });
  const result = await response.json();
  if (!response.ok) throw new Error(result.error || 'The studio could not complete the request.');
  return result;
}

function notice(element, message) {
  element.hidden = !message;
  element.textContent = message || '';
}

function layoutSummary() {
  const layout = $('#layout').value;
  const count = Number($('#count').value);
  $('#count').min = minimumDesigns(layout);
  const valid = validDesignCount(count, layout);
  const physical = pageCount({ count, layout });
  $('#page-count').textContent = valid
    ? physical + ' interior pages · ' + (physical < kdpMinPages
      ? 'KDP requires at least ' + kdpMinPages + ' pages' : layout === 'pair' ? 'premium color on white paper' : 'black ink on white paper')
    : designRangeMessage(layout);
  const requests = valid
    ? count * (layout === 'pair' ? 2 : 1) + 1 : null;
  const planFirst = $('#planFirst').checked;
  $('#create-label').textContent = planFirst ? 'Create outline' : 'Create my book';
  $('#build-hint').textContent = requests
    ? count + ' designs · ' + physical + ' print pages' + (physical < kdpMinPages ? ' · Printable edition' : '') +
      ' · ' + (planFirst ? 'Outline comes first' : requests + ' paid image requests')
    : 'Check the number of coloring designs in Book options.';
}

function applyPreset(key) {
  for (const [field, value] of Object.entries(presets[key])) $('#' + field).value = value;
  if (key !== 'aladdin' && Number($('#count').value) < minimumDesigns($('#layout').value)) $('#count').value = 16;
  layoutSummary();
  $('#concept').focus();
  status('Example loaded into the brief.');
}

function detectBriefSettings() {
  const value = $('#concept').value;
  const count = value.match(/(?:number of (?:pages|designs)|coloring designs)[^\d\n]{0,18}(\d{1,2})\b/i) ||
    value.match(/\b(\d{1,2})\s+coloring\s+(?:pages|designs)\b/i);
  if (/\b(?:pair(?:ed)? with|plus|with matching)\s+(?:full[- ]color|colou?r reference)\b/i.test(value)) $('#layout').value = 'pair';
  if (count && validDesignCount(Number(count[1]), $('#layout').value)) $('#count').value = count[1];
  layoutSummary();
}

function showDialog(title, html) {
  $('#dialog-title').textContent = title;
  $('#dialog-body').innerHTML = html;
  if (!$('#dialog').open) $('#dialog').showModal();
}

function showSetup(provider = 'openai') {
  const settings = {
    openai: { title: 'Connect OpenAI', name: 'OpenAI API key', note: 'OpenAI handles planning and review, plus image creation when GPT Image is selected. OpenAI API usage is billed to your API project.', link: 'https://platform.openai.com/api-keys', label: 'Manage OpenAI API keys' },
    google: { title: 'Connect Google Images search', name: 'SerpAPI key', note: 'SceneSprout uses SerpAPI for Google Images search.', link: 'https://serpapi.com/manage-api-key', label: 'Get a SerpAPI key' },
  };
  const { title, name, note, link, label } = settings[provider];
  showDialog(title, '<p>' + note + '</p>' +
    '<p class="hint">Use this key for the current studio session, or save it locally in .env for future sessions.</p>' +
    '<form id="setup-form" data-provider="' + provider + '"><label for="api-key">' + name + '</label>' +
    '<input id="api-key" type="password" name="key" maxlength="300" autocomplete="off" required>' +
    '<p id="setup-error" class="notice error" role="alert" hidden></p><button class="button primary" type="submit">Use this key</button></form>' +
    '<p class="hint"><a href="' + link + '" target="_blank" rel="noopener">' + label + '</a></p>');
}

function connectionReady(ready) {
  apiConfigured = ready;
  $('#connection').classList.toggle('ready', ready);
  $('#connection b').textContent = ready ? 'OpenAI configured' : 'OpenAI setup';
}

function projectHead(title, text, eyebrow) {
  return '<div class="project-head"><p class="eyebrow">' + eyebrow + '</p><h1 tabindex="-1">' + encode(title) + '</h1><p>' + encode(text) + '</p></div>';
}

async function route() {
  const version = ++routeVersion;
  clearTimeout(poll);
  book = null;
  stage = 'art';
  lastRender = '';
  const hash = location.hash.slice(1);
  const id = hash.match(/^book\/([a-f0-9-]{36})$/)?.[1];
  const library = hash === 'library';
  const scene = hash === 'scene';
  $('#new-view').hidden = Boolean(id || library || scene);
  $('#library-view').hidden = !library;
  $('#book-view').hidden = !id;
  $('#scene-view').hidden = !scene;
  const active = scene ? $('#nav-scene') : library || id ? $('#nav-library') : $('#nav-new');
  for (const nav of document.querySelectorAll('nav a')) {
    if (nav === active) nav.setAttribute('aria-current', 'page');
    else nav.removeAttribute('aria-current');
  }
  notice($('#global-error'), '');
  try {
    if (library) {
      $('#library-view').innerHTML = projectHead('My books', 'Pick up a saved project or start a new book.', 'WORKSPACE') + '<p class="notice">Loading books…</p>';
      const books = await api('/api/books');
      if (version !== routeVersion) return;
      const cards = books.map(item => '<a class="panel library-card" href="#book/' + item.id + '">' +
        (item.cover ? '<img src="' + artUrl(item.id, item.cover) + '?preview=1" alt="">' : '<span class="model-icon" aria-hidden="true">✦</span>') +
        '<div><h3>' + encode(item.title) + '</h3><p>' + item.count + ' designs · ' + item.pages + ' pages' + (item.active ? ' · Working' : '') + '</p></div></a>').join('');
      $('#library-view').innerHTML = projectHead('My books', 'Pick up a saved project or start a new book.', 'WORKSPACE') +
        (cards ? '<div class="library-list">' + cards + '</div>' : '<div class="panel empty-panel"><p>No books saved yet.</p><p><a class="button primary" href="#new">Create a book</a></p></div>');
    }
    if (id) {
      $('#book-view').innerHTML = '<p class="notice">Opening your book…</p>';
      const result = await api(bookUrl(id));
      if (version !== routeVersion) return;
      book = result;
      renderBook();
      schedulePoll();
    }
    if (hash && version === routeVersion) document.querySelector('main section:not([hidden]) h1')?.focus({ preventScroll: true });
  } catch (error) {
    if (version !== routeVersion) return;
    notice($('#global-error'), error.message);
    if (id) $('#book-view').textContent = '';
  }
}

function schedulePoll() {
  clearTimeout(poll);
  if (!book?.job) return;
  const id = book.id;
  const version = routeVersion;
  poll = setTimeout(async () => {
    try {
      const result = await api(bookUrl(id));
      if (version !== routeVersion || book?.id !== id || working) return;
      const previous = book.job;
      book = result;
      if (previous && !book.job && !book.error && book.review) stage = 'review';
      renderBook();
      if (previous?.stage !== book.job?.stage) status(book.job ? book.job.label : book.error || 'Task finished.');
    } catch (error) {
      if (version === routeVersion) notice($('#global-error'), error.message);
    } finally {
      if (version === routeVersion && !working) schedulePoll();
    }
  }, 1800);
}

const button = (label, action, value, disabled, type = 'secondary') =>
  '<button type="button" class="button ' + type + '" data-action="' + action + '" data-key="' + encode(value) + '"' + (disabled ? ' disabled' : '') + '>' + encode(label) + '</button>';

function renderProgress(job) {
  if (!job) return '';
  return '<section class="panel progress-panel" aria-label="Task progress"><div class="row-between"><b>' +
    encode(job.label) + '</b><span>' + job.done + ' / ' + job.total + '</span></div><progress aria-label="Completed tasks" max="' +
    job.total + '" value="' + job.done + '"></progress>' +
    (['art', 'review'].includes(job.stage)
      ? (job.stopping ? '<p class="hint">Pausing after the current request.</p>' : '<p>' + button('Pause after current request', 'stop', '', false) + '</p>')
      : '') + '</section>';
}

function artwork(file, label) {
  if (!file) return '<div class="image-placeholder">' + encode(label) + ' pending</div>';
  return '<button type="button" class="image-button" data-action="view-art" data-key="' + encode(file) +
    '" data-label="' + encode(label) + '" aria-label="Preview ' + encode(label) + '"><img loading="lazy" src="' + artUrl(book.id, file) + '?preview=1" alt=""></button>';
}

function renderArtwork() {
  const busy = Boolean(book.job);
  const pages = book.plan.pages.map((page, index) => {
    const key = 'p' + (index + 1);
    return '<article class="panel scene"><p class="scene-index">DESIGN ' + (index + 1) + '</p><h3>' + encode(page.title) + '</h3><div class="scene-images">' +
      artwork(page.image, page.title + ' line art') + (book.brief.layout === 'pair' ? artwork(page.color, page.title + ' color reference') : '') +
      '</div>' + (!page.image ? '<p class="scene-prompt">' + encode(page.prompt) + '</p>' : '') +
      (page.source ? '<p class="hint">Reference: <a href="' + encode(page.source.link) + '" target="_blank" rel="noopener noreferrer">' + encode(page.source.domain) + '</a></p>' : '') +
      '<div class="action-group">' + button('Edit scene', 'edit-scene', index, busy) +
      button(page.image ? 'Redraw' : 'Draw', 'generate', key, busy) +
      (page.image && book.brief.layout === 'pair' ? button(page.color ? 'Recolor' : 'Paint', 'generate', key + '-color', busy) : '') + '</div></article>';
  }).join('');
  return '<div class="scene-list"><article class="panel scene"><p class="scene-index">COVER</p><h3>Front cover artwork</h3>' +
    artwork(book.cover, 'front cover artwork') + '<div class="action-group">' + button('Edit prompt', 'edit-scene', 'cover', busy) +
    button(book.cover ? 'Redraw cover' : 'Draw cover', 'generate', 'cover', busy) + '</div></article>' + pages + '</div>';
}

function renderListing() {
  const { title, subtitle, description, backBlurb, keywords } = book.plan;
  return '<form id="copy-form" class="panel edit-copy"><fieldset' + (book.job ? ' disabled' : '') + '><legend class="sr-only">Edit listing copy</legend>' +
    '<label for="title">Book title</label><input id="title" name="title" maxlength="72" value="' + encode(title) + '" required>' +
    '<label for="subtitle">Subtitle</label><input id="subtitle" name="subtitle" maxlength="100" value="' + encode(subtitle) + '">' +
    '<label for="description">Description</label><textarea id="description" name="description" maxlength="2400" required>' + encode(description) + '</textarea>' +
    '<label for="backBlurb">Back cover blurb</label><textarea id="backBlurb" name="backBlurb" maxlength="450" required>' + encode(backBlurb) + '</textarea>' +
    '<label for="keywords">Seven keyword phrases, one per line</label><textarea id="keywords" name="keywords" required spellcheck="false">' +
    encode(keywords.join('\n')) + '</textarea><p id="copy-error" class="notice error" role="alert" hidden></p><button type="submit" class="button primary">Save listing copy</button></fieldset></form>';
}

function issueName(asset) {
  const index = asset.match(/^p(\d+)(-color)?$/);
  if (index) return 'Design ' + index[1] + (index[2] ? ' color reference' : '');
  return asset === 'cover' ? 'Cover artwork' : 'Listing copy';
}

function renderReview() {
  if (!book.review) return '<section class="panel review-panel"><h2>Final checks</h2><p>When the artwork is complete, GPT checks the pages, cover art, and listing together with an interior resolution check.</p></section>';
  const issues = book.review.issues;
  const printHint = pageCount(book.brief) < kdpMinPages
    ? 'KDP paperbacks require at least ' + kdpMinPages + ' interior pages.'
    : 'Check the exported files in Amazon KDP Print Previewer before submitting.';
  return '<section class="panel review-panel"><h2>Final checks</h2>' +
    (issues.length ? '<ul>' + issues.map(item => '<li><strong>' + encode(issueName(item.asset)) + '</strong> · ' +
      (item.severity === 'fix' ? 'Fix' : 'Note') + ' — ' + encode(item.message) + '</li>').join('') + '</ul>' : '<p class="notice">No issues flagged in the automated review.</p>') +
    '<p class="hint">' + printHint + '</p></section>';
}

function renderBook(force = false) {
  const { brief, plan, job, review, error } = book;
  const signature = JSON.stringify([book.updated, job?.stage, job?.label, job?.done, job?.stopping, review?.date, error, stage]);
  if (!force && signature === lastRender) return;
  lastRender = signature;
  const view = $('#book-view');
  const mainHeadingFocused = view.contains(document.activeElement) && document.activeElement?.tagName === 'H1';
  const title = plan?.title || 'Your new coloring book';
  const physical = pageCount(brief);
  const printableOnly = physical < kdpMinPages;
  const head = projectHead(title, brief.count + ' coloring designs · ' + physical + ' interior pages · ' +
    brief.trim.replace('x', ' × ') + ' in' + (printableOnly ? ' · Printable edition' : ''), 'BOOK PROJECT');
  const alert = error ? '<p class="notice error" role="alert">' + encode(error) + '</p>' : '';
  if (!plan) {
    view.innerHTML = head + alert + renderProgress(job) + (!job ? button('Retry plan', 'retry', '', false, 'primary') : '');
    if (mainHeadingFocused) view.querySelector('h1').focus({ preventScroll: true });
    return;
  }
  const expected = brief.count * (brief.layout === 'pair' ? 2 : 1) + 1;
  const remaining = expected - (Number(Boolean(book.cover)) + plan.pages.reduce((sum, page) => sum + Number(Boolean(page.image)) + Number(Boolean(page.color)), 0));
  const fixes = review?.issues.some(item => item.severity === 'fix');
  const panel = stage === 'art' ? renderArtwork() : stage === 'copy' ? renderListing() : renderReview();
  const tabs = [['art', 'Artwork'], ['copy', 'KDP listing'], ['review', 'Final checks']].map(([key, label]) =>
    '<button type="button" class="button secondary" aria-pressed="' + (key === stage) + '" data-action="stage" data-key="' + key + '">' + label + '</button>').join('');
  const actions = remaining
    ? button(job ? 'Building your book…' : 'Draw and check (' + remaining + ' images)', 'generate', 'pending', Boolean(job), 'primary')
    : button(review ? 'Run checks again' : 'Run final checks', 'review', '', Boolean(job), review ? 'secondary' : 'primary');
  const downloadLabel = fixes ? 'Download review draft' : printableOnly ? 'Download printable package' : 'Download KDP package';
  const downloadKey = fixes ? 'draft' : printableOnly ? 'printable' : '';
  const download = review && !job ? button(downloadLabel, 'download', downloadKey, false, fixes ? 'secondary' : 'primary') : '';
  view.innerHTML = head + alert + renderProgress(job) +
    '<div class="project-toolbar"><div class="stage-nav" aria-label="Project sections">' + tabs + '</div><div class="action-group">' +
    actions + download + '</div></div>' +
    (fixes ? '<p class="notice warning"><strong>Review flagged fixes.</strong> Correct or redraw those items, then rerun the checks before submission.</p>' : '') + panel;
  if (mainHeadingFocused) view.querySelector('h1').focus({ preventScroll: true });
}

async function bookAction(action, payload = {}, nextStage = stage) {
  if (!book || working) return;
  const id = book.id;
  const version = routeVersion;
  working = true;
  notice($('#global-error'), '');
  try {
    const result = await api(bookUrl(id) + '/' + action, payload);
    if (version !== routeVersion) return;
    book = result;
    stage = nextStage;
    renderBook();
    status(book.job ? book.job.label : 'Saved.');
  } finally {
    working = false;
    schedulePoll();
  }
}

function editScene(key) {
  const cover = key === 'cover';
  const page = cover ? { prompt: book.plan.coverPrompt } : book.plan.pages[Number(key)];
  showDialog(cover ? 'Edit cover prompt' : 'Edit scene', '<form id="scene-form" data-key="' + encode(key) + '">' +
    (cover ? '' : '<label for="scene-title">Scene title</label><input name="title" id="scene-title" value="' + encode(page.title) + '" maxlength="100" required>') +
    '<label for="scene-prompt">Illustration prompt</label><textarea name="prompt" id="scene-prompt" maxlength="1600" required>' +
    encode(page.prompt) + '</textarea><p class="hint">Save the prompt, then draw the scene to apply it.</p><p id="scene-error" class="notice error" role="alert" hidden></p>' +
    '<button type="submit" class="button primary">Save prompt</button></form>');
}

async function download(key, control) {
  const label = control.textContent;
  control.disabled = true;
  control.textContent = 'Preparing download…';
  const title = book.plan.title;
  const id = book.id;
  try {
    const response = await fetch(bookUrl(id) + '/export' + (key === 'draft' ? '?draft=1' : ''));
    if (!response.ok) throw new Error((await response.json()).error || 'The package could not be prepared.');
    const file = URL.createObjectURL(await response.blob());
    const link = document.createElement('a');
    link.href = file;
    link.download = (title.replace(/[^a-z0-9]+/gi, '-').replace(/^-|-$/g, '').toLowerCase() || 'coloring-book') +
      (key === 'draft' ? '-review-draft.zip' : key === 'printable' ? '-printable.zip' : '-kdp.zip');
    link.click();
    setTimeout(() => URL.revokeObjectURL(file), 30000);
    status('Book package downloaded.');
  } finally {
    control.disabled = false;
    control.textContent = label;
  }
}

document.addEventListener('click', async event => {
  const button = event.target.closest('button[data-action]');
  if (!button) return;
  const { action, key } = button.dataset;
  try {
    if (action === 'preset') applyPreset(key);
    if (action === 'setup') showSetup();
    if (action === 'setup-google') showSetup('google');
    if (action === 'close') $('#dialog').close();
    if (action === 'sample') {
      showDialog('Aladdin: Nights of the Desert Palace', '<div class="aladdin-pairs">' + $('#aladdin-pairs').innerHTML + '</div>');
    }
    if (action === 'retry') await bookAction('plan');
    if (action === 'generate') await bookAction('generate', { selection: key, autoReview: key === 'pending' });
    if (action === 'review') await bookAction('review', {}, 'review');
    if (action === 'stop') await bookAction('stop');
    if (action === 'download') await download(key, button);
    if (action === 'view-art') showDialog(button.dataset.label, '<img class="large-art" src="' + artUrl(book.id, key) + '" alt="' + encode(button.dataset.label) + '">');
    if (action === 'edit-scene') editScene(key);
    if (action === 'stage') {
      stage = key;
      renderBook(true);
      document.querySelector('[data-action="stage"][data-key="' + key + '"]')?.focus();
    }
  } catch (error) {
    notice($('#global-error'), error.message);
    $('#global-error').scrollIntoView({ block: 'nearest' });
  }
});

function readReference(file) {
  if (!file) return Promise.resolve('');
  if (file.size > 6000000) throw new Error('Choose a reference image under 6 MB.');
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result);
    reader.onerror = () => reject(new Error('The reference file could not be opened.'));
    reader.readAsDataURL(file);
  });
}

document.addEventListener('submit', async event => {
  const form = event.target;
  if (!['brief-form', 'scene-form', 'copy-form', 'setup-form'].includes(form.id)) return;
  event.preventDefault();
  const input = Object.fromEntries(new FormData(form));
  const submits = [...form.querySelectorAll('[type=submit]')];
  const errorBox = form.querySelector('.error');
  for (const submit of submits) submit.disabled = true;
  notice(errorBox, '');
  try {
    if (form.id === 'setup-form') {
      const provider = form.dataset.provider;
      const connection = await api('/api/setup', { key: input.key, provider });
      form.reset();
      if (provider === 'google') setSearchReady(connection.ready);
      else connectionReady(connection.ready);
      $('#dialog').close();
      status('Key set for this session.');
    }
    if (form.id === 'brief-form') {
      if (apiConfigured === false) {
        showSetup();
        return;
      }
      input.autoBuild = !$('#planFirst').checked;
      input.reference = await readReference($('#reference').files[0]);
      const result = await api('/api/books', input);
      location.hash = 'book/' + result.id;
    }
    if (form.id === 'scene-form') {
      input.index = form.dataset.key === 'cover' ? 'cover' : Number(form.dataset.key);
      await bookAction('prompt', input);
      $('#dialog').close();
    }
    if (form.id === 'copy-form') {
      input.keywords = input.keywords.split('\n').map(word => word.trim()).filter(Boolean);
      await bookAction('copy', input);
    }
  } catch (error) {
    notice(errorBox, error.message);
  } finally {
    for (const submit of submits) submit.disabled = false;
  }
});

$('#concept').addEventListener('change', detectBriefSettings);
$('#brief-form').addEventListener('invalid', event => {
  const options = event.target.closest('details');
  if (options) options.open = true;
}, true);
$('#count').addEventListener('input', layoutSummary);
$('#planFirst').addEventListener('change', layoutSummary);
$('#layout').addEventListener('change', () => {
  const minimum = minimumDesigns($('#layout').value);
  if (Number($('#count').value) < minimum) $('#count').value = minimum;
  layoutSummary();
});
window.addEventListener('hashchange', route);
const setSearchReady = initScenes({ api, encode, notice, status, showSetup, openAIReady: () => apiConfigured });
layoutSummary();
void route();
api('/api/status').then(result => {
  connectionReady(result.ready);
  setSearchReady(result.searchReady);
})
  .catch(error => notice($('#global-error'), error.message));

