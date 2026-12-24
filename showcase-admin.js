import { supabase, dbGet, uploadImage } from './config.js?v=admin-route-1';
import { youtubeId, extractLinks, planImport, watchStats, bestOrder, mergePresetContent, splitPresetContent } from './showcase-order.js?v=bulk-2';

const area = document.querySelector('#showcase-admin');
const SHARED = '__showcase_shared__';
const PDFJS = 'https://cdnjs.cloudflare.com/ajax/libs/pdf.js/4.10.38/';
let presets = [], clients = [], visits = new Map(), current = null, mode = '', sharedPreset = null, saveBusy = false, uploading = 0;
// Watch_Stats by title, and a counter for each editor render so late results only label the editor that asked.
let stats = new Map(), editorRender = 0;

// ---------- helpers ----------
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const value = (id) => area.querySelector('#' + id).value.trim();
const fail = (e) => alert(e?.message || String(e));
// Per_Preset_Fields from the preset (falling back to Shared_Settings), everything else from Shared_Settings.
const presetContent = (p) => mergePresetContent(p.content || {}, sharedPreset?.content || {});
function driveId(u) {
  try {
    const x = new URL(u);
    if (x.protocol !== 'https:' || x.hostname !== 'drive.google.com') return null;
    return x.pathname.match(/\/file\/d\/([\w-]+)/)?.[1] || (x.pathname === '/open' ? x.searchParams.get('id') : null);
  } catch { return null; }
}
function guessCategory(title) {
  const rules = [[/reception/i, 'Reception'], [/teaser|trailer|highlight/i, 'Teaser'], [/engagement|nichayathartham/i, 'Engagement'], [/pre.?wedding|save the date|couple shoot/i, 'Pre-wedding'], [/wedding|marriage|kalyanam|muhurtham/i, 'Wedding'], [/birthday/i, 'Birthday'], [/baby shower|seemantham|valaikappu|maternity/i, 'Baby shower']];
  return rules.find(([r]) => r.test(title))?.[1] || '';
}
async function youtubeTitle(url) {
  try {
    const r = await fetch(`https://www.youtube.com/oembed?format=json&url=${encodeURIComponent(url)}`);
    return r.ok ? ((await r.json()).title || '').trim() : '';
  } catch { return ''; }
}
const timeAgo = (date) => {
  const s = (Date.now() - new Date(date)) / 1000;
  if (s < 3600) return `${Math.max(1, Math.round(s / 60))} min ago`;
  if (s < 86400) return `${Math.round(s / 3600)} h ago`;
  return new Date(date).toLocaleDateString();
};

// ---------- media rows ----------
const ytThumb = (url) => { const id = youtubeId(url || ''); return id ? `https://i.ytimg.com/vi/${id}/mqdefault.jpg` : ''; };
function mediaRow(kind, item = {}) {
  const isPdf = kind === 'pdf', isFilm = kind === 'video';
  const legacyDrive = !isPdf && driveId(item.url || '');
  const thumb = item.cover && /^https:/.test(item.cover) ? item.cover : ytThumb(item.url);
  return `<div class="sc-media-row" data-kind="${kind}" data-original="${esc(item.url || '')}" data-pages="${esc(encodeURIComponent(JSON.stringify(item.pages || [])))}">
    ${legacyDrive ? '<p class="sc-warn">Google Drive videos are no longer supported. Replace this with a YouTube link.</p>' : ''}
    ${isPdf && item.pages?.length ? `<p class="sc-ok">Prepared: ${item.pages.length} pages (opens fast)</p>` : ''}
    <div class="sc-row-head">
      ${isPdf ? '' : `<img class="sc-thumb" ${thumb ? `src="${esc(thumb)}"` : 'hidden'} alt="">`}
      <div class="sc-row-main">
        ${isFilm ? '<span class="sc-hero-badge" hidden>★ Hero video</span>' : ''}
        <input class="sc-title" value="${esc(item.title || '')}" placeholder="Title (filled in from YouTube)" aria-label="Title">
        <input class="sc-url" value="${esc(item.url || '')}" placeholder="${isPdf ? 'Google Drive PDF link' : 'YouTube link'}" aria-label="Link">
      </div>
    </div>
    <div class="sc-row-actions">
      <button type="button" data-action="up" title="Move up">&#8593; Up</button>
      <button type="button" data-action="down" title="Move down">&#8595; Down</button>
      ${isFilm ? '<button type="button" data-action="make-hero" class="sc-make-hero">★ Make hero</button>' : ''}
      <button type="button" data-action="remove-media" class="sc-delete">Delete</button>
    </div>
    <details class="sc-more"><summary>More options</summary>
      <label>Cover image link <small>Optional. Leave empty to use the YouTube thumbnail.</small><input class="sc-cover" value="${esc(item.cover || '')}"></label>
      ${isPdf ? '' : `<label>Or upload a thumbnail<input class="sc-cover-file" type="file" accept="image/jpeg,image/png,image/webp"><small class="sc-cover-status"></small></label>
      <label>Category <small>Optional, e.g. Wedding</small><input class="sc-category" value="${esc(item.category || '')}"></label>`}
    </details>
  </div>`;
}
function mediaValues(kind) {
  return [...area.querySelectorAll(`.sc-media-row[data-kind="${kind}"]`)].map((row) => {
    const url = row.querySelector('.sc-url').value.trim();
    return {
      title: row.querySelector('.sc-title').value.trim(), url,
      cover: row.querySelector('.sc-cover').value.trim(),
      category: row.querySelector('.sc-category')?.value.trim() || '',
      pages: url === row.dataset.original ? JSON.parse(decodeURIComponent(row.dataset.pages || '%5B%5D')) : [],
    };
  }).filter((x) => x.title || x.url || x.cover || x.category);
}
// The first film is the hero video shown at the top of the client page.
function refreshHero() {
  area.querySelectorAll('#sc-video-rows .sc-media-row').forEach((row, i) => {
    row.querySelector('.sc-hero-badge').hidden = i !== 0;
    row.classList.toggle('sc-is-hero', i === 0);
    row.querySelector('.sc-make-hero').hidden = i === 0;
  });
}
area.addEventListener('input', (e) => {
  if (!e.target.matches('.sc-url')) return;
  const row = e.target.closest('.sc-media-row'), img = row.querySelector('.sc-thumb');
  if (!img) return;
  const src = ytThumb(e.target.value);
  img.hidden = !src; if (src) img.src = src;
});
const bulkBox = () => `<details class="sc-bulk" open><summary>Paste many YouTube links at once</summary>
  <textarea rows="5" data-bulk="video" placeholder="Paste YouTube links: one per line, or all together. Shorts go to Reels."></textarea>
  <button type="button" data-action="bulk" data-kind="video" class="sc-primary">Done</button> <small class="sc-bulk-status"></small></details>`;

// YouTube IDs of every film and reel Row, so a paste never adds a video twice.
function listedIds() {
  return new Set([...area.querySelectorAll('.sc-media-row .sc-url')].map((input) => {
    const u = input.value.trim();
    return youtubeId(u) || youtubeId('https://' + u.replace(/^https?:\/\//i, ''));
  }).filter(Boolean));
}
const plural = (n, one, many) => `${n} ${n === 1 ? one : many}`;
function importSummary(films, reels, skipped, invalid) {
  const parts = [films && plural(films, 'film', 'films'), reels && plural(reels, 'reel', 'reels')].filter(Boolean);
  return `Added ${parts.join(' and ') || '0'}.`
    + (skipped ? ` ${skipped} already listed.` : '')
    + (invalid ? ` ${invalid === 1 ? '1 not a YouTube link' : `${invalid} not YouTube links`}.` : '');
}

// Turns pasted text into film and reel Rows. Saving is left to the Save button.
async function bulkAdd(button) {
  const box = button.closest('.sc-bulk').querySelector('textarea'), status = button.parentElement.querySelector('.sc-bulk-status');
  const { links, invalid } = extractLinks(box.value);
  if (!links.length) { status.textContent = 'No YouTube links found.'; return; }
  const { add, skipped } = planImport(links, listedIds());
  const lists = { video: area.querySelector('#sc-video-rows'), reel: area.querySelector('#sc-reel-rows') };
  let films = 0, reels = 0;
  button.disabled = true;
  try {
    for (const [n, link] of add.entries()) {
      status.textContent = `Adding ${n + 1} of ${add.length}…`;
      const title = link.title || await youtubeTitle(link.url) || (link.kind === 'reel' ? 'Untitled reel' : 'Untitled film');
      lists[link.kind].insertAdjacentHTML('beforeend', mediaRow(link.kind, { title, url: link.url, category: link.category || guessCategory(title) }));
      link.kind === 'reel' ? reels++ : films++;
    }
  } finally {
    button.disabled = false;
  }
  box.value = '';
  refreshHero();
  labelRows();
  const summary = importSummary(films, reels, skipped, invalid);
  status.textContent = films + reels ? `${summary} ${applyBestOrder()}` : summary;
}
// Puts the Film_List and Reel_List in Best_Order by moving the Row nodes (typed values stay as they are).
// Uses whatever stats holds now; an empty Map orders by Video_Group only.
// Rows for the Current_Preset lead and rows for other presets go last.
function applyBestOrder() {
  const preset = mode === 'client' ? (current?.preset_name || '') : (area.querySelector('#sc-name')?.value.trim() || current?.name || '');
  const options = { preset, presets: presets.map((p) => p.name) };
  for (const container of [area.querySelector('#sc-video-rows'), area.querySelector('#sc-reel-rows')]) {
    if (!container) continue;
    const items = [...container.querySelectorAll(':scope > .sc-media-row')].map((row) => ({
      row,
      title: row.querySelector('.sc-title').value.trim(),
      category: row.querySelector('.sc-category')?.value.trim() || '',
    }));
    container.append(...bestOrder(items, stats, options).map((i) => i.row));
  }
  refreshHero();
  labelRows();
  return 'Put in best order. Use Up, Down or Make hero to change it, then Save.';
}
// Paste one link to make it the hero video (moves it to the top if it is already listed).
async function setHero(button) {
  const input = area.querySelector('#sc-hero-url'), status = area.querySelector('#sc-hero-status'), url = input.value.trim(), id = youtubeId(url);
  if (!id) { status.textContent = 'Paste a YouTube link.'; return; }
  const rows = area.querySelector('#sc-video-rows');
  const existing = [...rows.querySelectorAll('.sc-media-row')].find((r) => youtubeId(r.querySelector('.sc-url').value.trim()) === id);
  button.disabled = true;
  if (existing) rows.prepend(existing);
  else { const title = await youtubeTitle(url) || 'Featured film'; rows.insertAdjacentHTML('afterbegin', mediaRow('video', { title, url, category: guessCategory(title) })); }
  button.disabled = false; input.value = ''; refreshHero();
  status.textContent = 'Hero video set. Save to apply.';
}

// ---------- watch stats ----------
// Loads Watch_Stats from the latest 10,000 film and reel events across all clients.
// stats is always updated; Rows are labelled only if the same editor is still open.
async function loadStats() {
  const render = editorRender;
  let failed = false;
  try {
    const { data, error } = await supabase.from('showcase_events').select('kind,item')
      .in('kind', ['video', 'video_progress']).order('created_at', { ascending: false }).limit(10000);
    if (error) throw error;
    stats = watchStats(data || []);
  } catch {
    stats = new Map(); failed = true;
  }
  if (render !== editorRender) return;
  const note = area.querySelector('#sc-stats-note');
  if (note) note.hidden = !failed;
  labelRows();
}
// Writes "Watched halfway by X% of N opens" on each Proven Row and removes it from the rest.
function labelRows() {
  area.querySelectorAll('#sc-video-rows .sc-media-row, #sc-reel-rows .sc-media-row').forEach((row) => {
    const s = stats.get(row.querySelector('.sc-title').value.trim());
    let label = row.querySelector('.sc-stat');
    if (!s?.proven) { label?.remove(); return; }
    if (!label) {
      label = document.createElement('small');
      label.className = 'sc-stat';
      row.querySelector('.sc-row-main').append(label);
    }
    label.textContent = `Watched halfway by ${Math.round(s.rate * 100)}% of ${s.opens} opens`;
  });
}

// ---------- home ----------
async function load() {
  area.textContent = 'Loading collections…';
  const [p, c, v] = await Promise.all([
    supabase.from('showcase_presets').select('*').order('created_at'),
    supabase.from('showcase_clients').select('*').order('created_at', { ascending: false }),
    supabase.from('showcase_events').select('client_id,created_at').eq('kind', 'visit').order('created_at', { ascending: false }).limit(5000),
  ]);
  if (p.error || c.error) { area.textContent = 'Showcase setup is not ready. Run showcase-setup.sql in Supabase first.'; return; }
  sharedPreset = p.data.find((x) => x.name === SHARED) || null;
  presets = p.data.filter((x) => x.name !== SHARED);
  visits = new Map();
  for (const e of v.data || []) {
    const s = visits.get(e.client_id) || { count: 0, last: e.created_at };
    s.count++; visits.set(e.client_id, s);
  }
  clients = c.data.sort((a, b) => (visits.get(b.id)?.last || b.created_at).localeCompare(visits.get(a.id)?.last || a.created_at));
  home();
}
function home() {
  const library = sharedPreset?.content?.pdfs || [];
  const unprepared = library.filter((a) => !a.pages?.length).length;
  area.innerHTML = `<h2>Client showcase</h2><p>Choose a preset to create a client link, or edit your saved collections.</p>
  <h3>Presets</h3><div class="sc-list">${presets.map((p) => `<div><strong>${esc(p.name)}</strong><small>${(p.content?.videos || []).length} films</small><span><button data-action="new" data-id="${p.id}">Create client</button> <button data-action="preset" data-id="${p.id}">Edit</button> <button data-action="copy" data-id="${p.id}">Copy preset</button></span></div>`).join('')}</div>
  ${library.length ? `<p class="sc-note">Shared albums: ${library.length}. ${unprepared ? `<strong>${unprepared} not prepared yet</strong>, so they open slowly for clients. <button data-action="prepare-library">Prepare shared albums</button>` : 'All prepared, so new clients get fast albums.'}</p>` : ''}
  <h3>Clients</h3><div class="sc-list">${clients.length ? clients.map((c) => {
    const s = visits.get(c.id), seen = localStorage.getItem('sc-seen-' + c.id) || '';
    const fresh = s && s.last > seen;
    return `<div><strong>${esc(c.client_code)} · ${esc(c.client_name)}${fresh ? ' <span class="sc-new">New activity</span>' : ''}</strong><small>${esc(c.preset_name)} · ${c.enabled ? 'Active' : 'Disabled'} · ${s ? `Opened ${s.count}× · last ${timeAgo(s.last)}` : 'Not opened yet'}</small><span><button data-action="edit" data-id="${c.id}">Edit</button> <button data-action="prepare" data-id="${c.id}">Prepare albums</button> <button data-action="activity" data-id="${c.id}">Activity</button> <button data-action="link" data-id="${c.id}">Copy link</button> <button data-action="toggle" data-id="${c.id}">${c.enabled ? 'Disable' : 'Enable'}</button> <button data-action="remove-client" data-id="${c.id}" class="sc-delete">Remove</button></span></div>`;
  }).join('') : '<p>No clients yet. Choose a preset above.</p>'}</div>
  <p class="sc-note">Links can be forwarded. Activity counts are estimates, not proof of identity.</p>`;
}

// ---------- editor ----------
function editor(obj, type, isCopy = false) {
  current = obj; mode = type;
  const d = type === 'preset' ? presetContent(obj) : (obj.content || {});
  const name = type === 'client' ? (obj.client_name || '') : (isCopy ? obj.name + ' copy' : obj.name);
  area.innerHTML = `<button data-action="home">← Back</button>
  <h2>${type === 'client' ? 'Client collection' : 'Preset'}</h2>
  <label>${type === 'client' ? 'Client name' : 'Preset name'}<input id="sc-name" value="${esc(name)}"></label>
  <label>Page headline<input id="sc-headline" value="${esc(d.headline || 'The moments that stay.')}"></label>
  ${type === 'preset' ? '<p class="sc-note">Films, reels, cover photo and headline belong to this preset. Albums and contact links are shared by all presets.</p>' : ''}
  <label>Cover photo URL <small>Optional. When empty, the first film's thumbnail is used.</small><input id="sc-cover" value="${esc(d.cover || '')}"></label>
  ${bulkBox()}
  <h3>Films</h3>
  <p class="sc-note" id="sc-stats-note" hidden>Watch history unavailable. Ordering by video type only.</p>
  ${type === 'preset' ? `<p>These films belong to this preset only. The first film is the hero video at the top of the page.</p>
  <label class="sc-hero-paste">Hero video <small>Paste a YouTube link to make it the hero video</small><span class="sc-inline"><input id="sc-hero-url" placeholder="https://youtu.be/…"><button type="button" data-action="set-hero">Set as hero</button></span><small id="sc-hero-status"></small></label>` : '<p>YouTube links only. The first film is the hero video.</p>'}
  <div id="sc-video-rows">${(d.videos || []).map((v) => mediaRow('video', v)).join('')}</div>
  <button type="button" data-action="add-video">+ Add one film</button>
  <button type="button" data-action="best-order" class="sc-best-order">Best order</button> <small id="sc-order-status"></small>
  <h3>Reels</h3><p>Vertical videos. YouTube Shorts links work.</p>
  <div id="sc-reel-rows">${(d.reels || []).map((v) => mediaRow('reel', v)).join('')}</div>
  <button type="button" data-action="add-reel">+ Add one reel</button>  <h3>PDF albums</h3><p>Up to three Google Drive PDFs. Each album is prepared once and reused for every client, so it opens fast. Keep this page open while preparation runs.</p>
  <div id="sc-pdf-rows">${(d.pdfs || []).map((v) => mediaRow('pdf', v)).join('')}</div>
  <button type="button" data-action="add-pdf">+ Add album</button>
  <label>Instagram link<input id="sc-instagram" value="${esc(d.instagram || '')}"></label>
  <label>Google Reviews link<input id="sc-reviews" value="${esc(d.reviews || '')}"></label>
  <label>WhatsApp number <small>Include country code, e.g. 91. Clients get a pre-filled message with their name and client ID.</small><input id="sc-whatsapp" value="${esc(d.whatsapp || '')}"></label>
  <button class="btn-save" data-action="save">Save ${type}</button><p id="sc-status"></p>`;
  editorRender++;
  labelRows();
  loadStats();
}

// Thumbnails are resized in the browser, then uploaded to Cloudinary (keeps client pages light).
area.addEventListener('change', async (e) => {
  const input = e.target;
  if (!input.matches('.sc-cover-file') || !input.files?.length) return;
  const row = input.closest('.sc-media-row'), status = row.querySelector('.sc-cover-status'), file = input.files[0];
  if (!['image/jpeg', 'image/png', 'image/webp'].includes(file.type) || file.size > 15 * 1024 * 1024) { status.textContent = 'Choose a JPG, PNG or WebP image under 15 MB.'; input.value = ''; return; }
  uploading++; status.textContent = 'Uploading thumbnail…';
  let url;
  try {
    url = URL.createObjectURL(file);
    const image = new Image();
    await new Promise((resolve, reject) => { image.onload = resolve; image.onerror = reject; image.src = url; });
    const scale = Math.min(1, 1280 / Math.max(image.width, image.height)), canvas = document.createElement('canvas');
    canvas.width = Math.round(image.width * scale); canvas.height = Math.round(image.height * scale);
    canvas.getContext('2d').drawImage(image, 0, 0, canvas.width, canvas.height);
    const blob = await new Promise((r) => canvas.toBlob(r, 'image/jpeg', 0.85));
    row.querySelector('.sc-cover').value = await uploadImage(blob);
    status.textContent = 'Thumbnail uploaded. Save to apply it.';
  } catch { status.textContent = 'Upload failed. Please try another image.'; }
  finally { if (url) URL.revokeObjectURL(url); uploading--; }
});

async function save() {
  if (uploading) throw Error('Please wait for the thumbnail upload to finish.');
  const name = value('sc-name'), videos = mediaValues('video'), reels = mediaValues('reel'), pdfs = mediaValues('pdf');
  if (!name) throw Error('Please enter a name.');
  if ([...videos, ...reels, ...pdfs].some((x) => !x.title || !x.url)) throw Error('Each film, reel and album needs a title and a link.');
  if (pdfs.length > 3) throw Error('Please add up to three albums.');
  const notYoutube = [...videos, ...reels].filter((x) => !youtubeId(x.url));
  if (notYoutube.length) throw Error('Films and reels must be YouTube links. Fix: ' + notYoutube.map((x) => x.title).join(', '));
  if (pdfs.some((x) => !driveId(x.url))) throw Error('Albums must be Google Drive PDF file links.');
  // Reuse pages already prepared for the same album.
  for (const p of pdfs) if (!p.pages.length) p.pages = libraryPages(driveId(p.url));
  const content = { ...(current.content || {}), headline: value('sc-headline'), cover: value('sc-cover'), videos, reels, pdfs, instagram: value('sc-instagram'), reviews: value('sc-reviews'), whatsapp: value('sc-whatsapp').replace(/\D/g, '') };

  if (mode === 'preset') {
    if (!sharedPreset) throw Error('Shared showcase settings are unavailable. Refresh the page and try again.');
    // Shared_Settings keeps its own cover, headline and reels as a fallback; this preset's go to its own row below.
    const { shared } = splitPresetContent(content, sharedPreset.content || {});
    const r = await supabase.from('showcase_presets').update({ content: shared }).eq('id', sharedPreset.id);
    if (r.error) throw r.error;
    sharedPreset.content = shared;
  }
  const table = mode === 'client' ? 'showcase_clients' : 'showcase_presets';
  const row = mode === 'client' ? { client_name: name, preset_name: current.preset_name, content } : { name, content };
  const query = current.id ? supabase.from(table).update(row).eq('id', current.id) : supabase.from(table).insert(row);
  const result = mode === 'client' ? await query.select('*').single() : await query;
  if (result.error) throw result.error;
  if (mode === 'client') current = result.data;
  try {
    if (pdfs.some((p) => !p.pages.length)) {
      if (mode === 'client') await prepareClient(result.data);
      else await prepareLibrary();
    }
  } catch (e) {
    await load();
    alert('Saved, but album preparation did not finish: ' + (e?.message || String(e)));
    return;
  }
  await load();
}

// ---------- album preparation ----------
function libraryPages(id) {
  const hit = (sharedPreset?.content?.pdfs || []).find((a) => driveId(a.url) === id && a.pages?.length);
  return hit ? [...hit.pages] : [];
}
async function accessToken() {
  const { data } = await supabase.auth.getSession();
  const access = data?.session?.access_token;
  if (!access) throw Error('Please sign in again.');
  return access;
}
class LegacyBackend extends Error {}
async function failureText(response, fallback) {
  const body = await response.text().catch(() => '');
  let message = '';
  try { const j = JSON.parse(body); message = j.error || j.message || j.msg || ''; } catch { message = body.slice(0, 120); }
  return ` (HTTP ${response.status})`;
}
async function prepareApi(access, params, body) {
  const q = new URLSearchParams(params);
  const response = await fetch(`${supabase.supabaseUrl}/functions/v1/showcase-prepare?${q}`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${access}`, apikey: supabase.supabaseKey, 'Content-Type': body ? 'image/jpeg' : 'application/json' },
    body: body || '{}',
  });
  if (params.action === 'source') {
    if (response.status === 400) throw new LegacyBackend();
    if (!response.ok) throw Error('Download step failed: ' + await failureText(response, 'Could not download the album.'));
    return response.arrayBuffer();
  }
  const result = await response.json().catch(() => ({}));
  if (!response.ok) throw Error(`Step '${params.action}' failed: ${result.error || result.message || result.msg || ('HTTP ' + response.status)} (HTTP ${response.status})`);
  return result;
}
// Renders every page to JPEG and uploads it. target = {album: driveId} (shared) or {client, token} (older backend).
async function renderPages(album, target, access, status) {
  const id = driveId(album.url);
  if (!id) throw Error('Invalid Drive album link.');
  const lib = await import(PDFJS + 'pdf.min.mjs');
  lib.GlobalWorkerOptions.workerSrc = PDFJS + 'pdf.worker.min.mjs';
  status.textContent = `Downloading ${album.title}…`;
  const source = target.album
    ? { data: new Uint8Array(await prepareApi(access, { action: 'source', album: id })) }
    : { url: `${supabase.supabaseUrl}/functions/v1/showcase-pdf?token=${encodeURIComponent(target.token)}&id=${encodeURIComponent(id)}`, disableRange: true };
  const batch = crypto.randomUUID(), base = target.album ? { album: id, batch } : { client: target.client, batch };
  await prepareApi(access, { action: 'init', ...base });
  const doc = await lib.getDocument(source).promise;
  const pages = [];
  try {
    if (doc.numPages > 500) throw Error('Albums can have at most 500 pages.');
    for (let n = 1; n <= doc.numPages; n++) {
      status.textContent = `Preparing ${album.title}: page ${n} of ${doc.numPages}. Keep this page open.`;
      const page = await doc.getPage(n), v0 = page.getViewport({ scale: 1 }), v = page.getViewport({ scale: Math.min(2, 1400 / v0.width) });
      const canvas = document.createElement('canvas');
      canvas.width = v.width; canvas.height = v.height;
      await page.render({ canvasContext: canvas.getContext('2d'), viewport: v }).promise;
      const blob = await new Promise((r) => canvas.toBlob(r, 'image/jpeg', 0.78));
      canvas.width = 0; canvas.height = 0;
      if (!blob) throw Error('Could not render album page.');
      pages.push((await prepareApi(access, { action: 'upload', ...base, page: String(n) }, blob)).path);
    }
  } finally { await doc.destroy(); }
  return pages;
}
function progressLine() {
  const p = document.createElement('p');
  p.className = 'sc-progress';
  area.prepend(p);
  return p;
}
async function saveLibraryPages(id, pages) {
  const { data, error } = await supabase.from('showcase_presets').select('*').eq('id', sharedPreset.id).single();
  if (error) throw error;
  const content = { ...data.content, pdfs: (data.content?.pdfs || []).map((a) => driveId(a.url) === id ? { ...a, pages } : a) };
  const r = await supabase.from('showcase_presets').update({ content }).eq('id', sharedPreset.id);
  if (r.error) throw r.error;
  sharedPreset.content = content;
}
async function prepareLibrary() {
  if (!sharedPreset) throw Error('Shared settings are unavailable. Refresh and try again.');
  const access = await accessToken(), status = progressLine();
  for (const album of (sharedPreset.content?.pdfs || []).filter((a) => !a.pages?.length)) {
    let pages;
    try { pages = await renderPages(album, { album: true }, access, status); }
    catch (e) { if (e instanceof LegacyBackend) throw Error('The album service needs the latest update (showcase-prepare) before shared albums can be prepared.'); throw e; }
    await saveLibraryPages(driveId(album.url), pages);
  }
  status.textContent = 'Shared albums prepared.';
}
async function prepareClient(c) {
  const access = await accessToken();
  const { data: fresh, error } = await supabase.from('showcase_clients').select('*').eq('id', c.id).single();
  if (error) throw error;
  if (!fresh.enabled) throw Error('Enable this client link before preparing albums.');
  const albums = fresh.content?.pdfs || [];
  if (!albums.length) throw Error('Add an album to this client first.');
  const status = progressLine();
  for (let i = 0; i < albums.length; i++) {
    if (albums[i].pages?.length) continue;
    const id = driveId(albums[i].url);
    let pages = libraryPages(id);
    if (!pages.length) {
      try {
        pages = await renderPages(albums[i], { album: true }, access, status);
        if ((sharedPreset?.content?.pdfs || []).some((a) => driveId(a.url) === id)) await saveLibraryPages(id, pages);
      } catch (e) {
        if (!(e instanceof LegacyBackend)) throw e;
        pages = await renderPages(albums[i], { client: fresh.id, token: fresh.share_token }, access, status);
      }
    }
    const updated = { ...fresh.content, pdfs: albums.map((p, j) => (j === i ? { ...p, pages } : p)) };
    const saved = await supabase.from('showcase_clients').update({ content: updated }).eq('id', fresh.id).eq('content', JSON.stringify(fresh.content)).select('id');
    if (saved.error || !saved.data?.length) throw Error('Client changed during preparation. Refresh and try again.');
    fresh.content = updated; albums[i] = updated.pdfs[i];
  }
  status.textContent = 'Albums prepared.';
  await load();
}

// ---------- activity ----------
async function activity(c) {
  const { data, error } = await supabase.from('showcase_events').select('kind,item,amount,created_at,session_id').eq('client_id', c.id).order('created_at', { ascending: false }).limit(10000);
  if (error) throw error;
  localStorage.setItem('sc-seen-' + c.id, new Date().toISOString());
  const opens = data.filter((e) => e.kind === 'visit'), seconds = data.filter((e) => e.kind === 'time').reduce((n, e) => n + e.amount, 0);
  const counts = (kind) => Object.entries(data.filter((e) => e.kind === kind).reduce((o, e) => ((o[e.item] = (o[e.item] || 0) + 1), o), {}))
    .sort((a, b) => b[1] - a[1]).map(([name, n]) => `<li>${esc(name)}: ${n}</li>`).join('') || '<li>None yet</li>';
  area.innerHTML = `<button data-action="home">← Back</button><h2>${esc(c.client_code)} · ${esc(c.client_name)}</h2>
  <p>Link opens: <strong>${opens.length}</strong> (${new Set(opens.map((e) => e.session_id)).size} sessions)<br>Last visit: ${opens[0] ? esc(new Date(opens[0].created_at).toLocaleString()) : 'Not opened yet'}<br>Approximate visible time: ${Math.floor(seconds / 60)} min ${seconds % 60} sec</p>
  <h3>Contact taps</h3><ul>${counts('contact')}</ul>
  <h3>Films opened</h3><ul>${counts('video')}</ul>
  <h3>Films played</h3><ul>${counts('video_play')}</ul>
  <h3>How far they watched</h3><ul>${counts('video_progress')}</ul>
  <h3>Albums opened</h3><ul>${counts('pdf')}</ul>
  <p class="sc-note">Watch progress is approximate. Activity can include people the link is forwarded to. Showing up to the latest 10,000 events.</p>`;
}

// ---------- actions ----------
area.addEventListener('click', async (e) => {
  const b = e.target.closest('[data-action]');
  if (!b) return;
  try {
    const id = b.dataset.id, p = presets.find((x) => x.id === id), c = clients.find((x) => x.id === id);
    switch (b.dataset.action) {
      case 'home': home(); break;
      case 'add-video': area.querySelector('#sc-video-rows').insertAdjacentHTML('beforeend', mediaRow('video')); refreshHero(); break;
      case 'add-reel': area.querySelector('#sc-reel-rows').insertAdjacentHTML('beforeend', mediaRow('reel')); break;
      case 'add-pdf':
        if (area.querySelectorAll('.sc-media-row[data-kind=pdf]').length >= 3) throw Error('You can add up to three albums.');
        area.querySelector('#sc-pdf-rows').insertAdjacentHTML('beforeend', mediaRow('pdf')); break;
      case 'bulk': await bulkAdd(b); break;
      case 'best-order': area.querySelector('#sc-order-status').textContent = applyBestOrder(); break;
      case 'remove-media': b.closest('.sc-media-row').remove(); refreshHero(); break;
      case 'up': { const r = b.closest('.sc-media-row'); r.previousElementSibling?.before(r); refreshHero(); break; }
      case 'down': { const r = b.closest('.sc-media-row'); r.nextElementSibling?.after(r); refreshHero(); break; }
      case 'make-hero': { const r = b.closest('.sc-media-row'); r.parentElement.prepend(r); refreshHero(); r.scrollIntoView({ block: 'center', behavior: 'smooth' }); break; }
      case 'set-hero': await setHero(b); break;
      case 'new': {
        const contact = (await dbGet('contact')) || {}, content = presetContent(p);
        editor({ preset_name: p.name, content: { ...content, instagram: content.instagram || contact.instagram || '', whatsapp: content.whatsapp || contact.whatsapp || '' } }, 'client');
        break;
      }
      case 'preset': editor(p, 'preset'); break;
      case 'copy': editor({ ...p, id: null }, 'preset', true); break;
      case 'edit': editor(c, 'client'); break;
      case 'save': {
        if (saveBusy) return;
        saveBusy = true; b.disabled = true;
        const original = b.textContent, status = area.querySelector('#sc-status');
        b.textContent = 'Saving…';
        if (status) status.textContent = 'Saving. If albums need preparation, please keep this page open.';
        try { await save(); } finally { saveBusy = false; b.disabled = false; b.textContent = original; if (status) status.textContent = ''; }
        break;
      }
      case 'link': await navigator.clipboard.writeText(new URL('showcase.html?c=' + c.share_token, location.href).href); alert('Client link copied.'); break;
      case 'remove-client': {
        if (!confirm(`Remove ${c.client_code} · ${c.client_name}?\n\nTheir link stops working and their activity history is deleted. This cannot be undone.`)) break;
        const r = await supabase.from('showcase_clients').delete().eq('id', c.id).select('id');
        if (r.error) throw r.error;
        if (!r.data?.length) throw Error('Could not remove this client. Please try again.');
        localStorage.removeItem('sc-seen-' + c.id);
        await load(); break;
      }
      case 'toggle': { const r = await supabase.from('showcase_clients').update({ enabled: !c.enabled }).eq('id', c.id); if (r.error) throw r.error; await load(); break; }
      case 'prepare': b.disabled = true; try { await prepareClient(c); } finally { b.disabled = false; } break;
      case 'prepare-library': b.disabled = true; try { await prepareLibrary(); await load(); } finally { b.disabled = false; } break;
      case 'activity': await activity(c); break;
    }
  } catch (err) { fail(err); }
});
document.querySelector('[data-tab="showcase"]').addEventListener('click', load);
