import { randomUUID } from 'node:crypto';
import sharp from 'sharp';

const sources = new Map();

function https(value) {
  try {
    const url = new URL(value);
    return url.protocol === 'https:' && !url.username && !url.password && !url.port ? url : null;
  } catch {
    return null;
  }
}

function thumbnail(value) {
  const url = https(value);
  if (!url) return null;
  const google = /^encrypted-tbn[0-9]+\.gstatic\.com$/.test(url.hostname) && url.pathname === '/images';
  const serp = url.hostname === 'serpapi.com' && /^\/searches\/[a-f0-9/]+\/images\/[a-f0-9]+\.(jpeg|jpg|png|webp)$/i.test(url.pathname);
  return google || serp ? url.href : null;
}

function publicArtwork(value) {
  const url = https(value);
  return url?.hostname === 'upload.wikimedia.org' && url.pathname.startsWith('/wikipedia/') ? url.href : null;
}

export async function searchScenes(query, rights) {
  const key = process.env.SERPAPI_KEY?.trim();
  if (!key) throw Object.assign(new Error('Connect a Google Images search key before searching.'), { status: 503 });
  const params = new URLSearchParams({ engine: 'google_images', q: query, safe: 'active', hl: 'en', api_key: key });
  if (rights) params.set('licenses', 'fmc');
  let result;
  try {
    const response = await fetch(new URL('/search.json?' + params, 'https://serpapi.com'), {
      redirect: 'error', signal: AbortSignal.timeout(30000),
    });
    if (response.status === 401 || response.status === 403) {
      throw new Error('Google Images search rejected the SerpAPI key.');
    }
    if (response.status === 429) throw new Error('The Google Images search quota is exhausted.');
    if (!response.ok) throw new Error('Google Images search is temporarily unavailable.');
    result = await response.json();
  } catch (error) {
    throw Object.assign(new Error(error instanceof TypeError || error.name === 'TimeoutError'
      ? 'Could not reach Google Images search. Try again.' : error.message), { status: 502 });
  }
  if (result.error) {
    if (/hasn.t returned any results|no results/i.test(result.error)) return [];
    throw Object.assign(new Error('Google Images search could not complete this query.'), { status: 502 });
  }

  const expires = Date.now() + 45 * 60 * 1000;
  for (const [id, source] of sources) {
    if (source.expires < Date.now() || sources.size >= 200) sources.delete(id);
  }
  const items = Array.isArray(result.images_results) ? result.images_results : [];
  return items.flatMap(hit => {
    const preview = thumbnail(hit.thumbnail);
    const link = https(hit.link);
    if (!preview || !link) return [];
    const title = typeof hit.title === 'string' ? hit.title.trim().slice(0, 130) : '';
    const { hostname } = link;
    return [{ title: title || hostname, link: link.href, domain: hostname, preview, original: publicArtwork(hit.original) }];
  }).slice(0, 16).map(({ preview, original, ...info }) => {
    const id = randomUUID();
    sources.set(id, { ...info, preview, original, expires });
    return { id, ...info };
  });
}

export function getSource(id) {
  const source = sources.get(id);
  if (!source || source.expires < Date.now()) {
    throw Object.assign(new Error('This image result expired. Search again.'), { status: 404 });
  }
  return source;
}

export async function fetchSceneImage(source, previewOnly = false) {
  for (const url of [!previewOnly && source.original, source.preview].filter(Boolean)) {
    try {
      const response = await fetch(url, { redirect: 'error', signal: AbortSignal.timeout(15000) });
      const type = response.headers.get('content-type')?.split(';')[0];
      if (!response.ok || !['image/png', 'image/jpeg', 'image/webp', 'image/gif'].includes(type)) {
        await response.body?.cancel();
        continue;
      }
      const chunks = [];
      let size = 0;
      for await (const chunk of response.body) {
        size += chunk.length;
        if (size > 9_000_000) throw new Error('Image too large.');
        chunks.push(chunk);
      }
      const image = sharp(Buffer.concat(chunks), { limitInputPixels: 25_000_000 });
      const { format } = await image.metadata();
      if (!['png', 'jpeg', 'webp', 'gif'].includes(format)) continue;
      const edge = previewOnly ? 520 : 1536;
      return await image.rotate().resize({width:edge,height:edge,fit:'inside',withoutEnlargement:true})
        .flatten({background:'#ffffff'}).png().toBuffer();
    } catch {
      // If the source image is unavailable, use the Google result thumbnail.
    }
  }
  throw Object.assign(new Error('The image could not be downloaded. Choose a different result.'), { status: 502 });
}

export async function findSceneReference(query, usedLinks = new Set()) {
  if (!query) return null;
  const results = await searchScenes(query, true);
  for (const match of results.filter(result => !usedLinks.has(result.link)).slice(0, 4)) {
    try {
      const source = getSource(match.id);
      return { source, image: await fetchSceneImage(source) };
    } catch (error) {
      if (![404, 502].includes(error.status)) throw error;
    }
  }
  return null;
}

