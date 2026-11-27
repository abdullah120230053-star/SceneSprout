const aliceExample = "### Alice in Wonderland: *The Curious Garden*\n\n> I want to create an adult coloring book themed around *Alice in Wonderland*, featuring a whimsical tree-root rabbit hole lined with books, an overflowing outdoor tea party table, a twilight forest of giant mushrooms, and a manicured royal rose labyrinth.\n>\n> - **Audience:** kids who enjoy imaginative details.\n> - **Style:** Classic storybook fantasy illustration with rich, surreal botanical detail rendered as clean black-and-white coloring art.\n> - **Number of pages:** 12 coloring pages (24 pages total if paired with full-color reference paintings).\n> - **Keep / Visual details:** Sharp, clean black outlines on a pure white background with no grayscale or shading. Pack the scenes with intricate props like ornate teapots, pocket watches, twisting vines, and blooming roses. Keep the curious heroine, white rabbit, and tea-party guests integrated into lush garden compositions. Overall mood: whimsical, playful, and dreamlike.";

export function initScenes({ api, encode, notice, status, showSetup, openAIReady }) {
  const view = document.querySelector('#scene-view');
  const form = view.querySelector('#scene-search-form');
  const prompt = view.querySelector('#scene-query');
  const errorBox = view.querySelector('#scene-search-error');
  const title = view.querySelector('#scene-output-title');
  const credit = view.querySelector('#scene-credit');
  const reference = view.querySelector('#scene-reference');
  const outline = view.querySelector('#scene-outline');
  const actions = view.querySelector('#scene-download');
  const connect = view.querySelector('#search-connect');
  const create = form.querySelector('button[type=submit]');
  let searchReady;

  view.querySelector('#scene-example-button').addEventListener('click', () => {
    prompt.value = aliceExample;
    prompt.focus();
  });

  function renderSheet(sheet) {
    const base = '/api/scenes/' + sheet.id + '/';
    reference.closest('.scene-comparison').classList.remove('portrait-sample');
    for (const image of [reference, outline]) {
      image.removeAttribute('width');
      image.removeAttribute('height');
    }
    title.textContent = sheet.title;
    credit.innerHTML = 'Source <a href="' + encode(sheet.link) + '" target="_blank" rel="noopener noreferrer">' + encode(sheet.domain) + '</a>';
    reference.src = base + 'reference.png';
    reference.alt = 'Full-color reference for ' + sheet.title;
    outline.src = base + 'outline.png';
    outline.alt = 'Coloring page for ' + sheet.title;
    actions.innerHTML = '<a class="button primary" href="' + base + 'coloring-sheet.pdf">Download printable PDF</a>' +
      '<a class="button secondary" href="' + base + 'outline.png" download="coloring-page.png">Download outline</a>';
    if (location.hash === '#scene') actions.querySelector('a').focus();
    status('Your coloring sheet is ready.');
  }

  form.addEventListener('submit', async event => {
    event.preventDefault();
    if (create.disabled) return;
    if (searchReady === false || openAIReady() === false) {
      showSetup(searchReady === false ? 'google' : 'openai');
      return;
    }
    const description = prompt.value;
    create.disabled = true;
    create.textContent = 'Working on your prompt…';
    notice(errorBox, '');
    status('Planning your artwork and finding references.');
    try {
      const result = await api('/api/scenes/create', { prompt: description });
      if (result.kind === 'book') {
        status('Your book project is ready to open.');
        location.hash = 'book/' + result.id;
      } else {
        renderSheet(result);
      }
    } catch (error) {
      notice(errorBox, error.message);
    } finally {
      create.disabled = false;
      create.textContent = 'Find references and create';
    }
  });

  return ready => {
    searchReady = ready;
    connect.textContent = ready ? 'Search settings' : 'Connect Google Images search';
  };
}

