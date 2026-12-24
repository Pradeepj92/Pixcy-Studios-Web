// Pixcy client showcase: films (YouTube), reels and flipbook albums for one client link.
const API = 'https://pixcy-showcase-api.pixcy-studios-preview.workers.dev';
const PDFJS = 'https://cdnjs.cloudflare.com/ajax/libs/pdf.js/4.10.38/';

const main = document.querySelector('#main');
const actionsBar = document.querySelector('#actions');
const token = new URL(location.href).searchParams.get('c');
const sessionId = crypto.randomUUID();

// ---------- helpers ----------
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const clamp = (n, lo, hi) => Math.max(lo, Math.min(hi, n));
const coarse = () => window.matchMedia('(pointer: coarse)').matches;

function safeUrl(u) {
  try { const x = new URL(u); return x.protocol === 'https:' ? x.href : ''; } catch { return ''; }
}
function youtubeId(u) {
  try {
    const x = new URL(u);
    if (x.hostname === 'youtu.be') return x.pathname.slice(1).split('/')[0] || null;
    if (/^(www\.|m\.)?youtube\.com$/.test(x.hostname)) return x.searchParams.get('v') || x.pathname.match(/^\/(?:embed|shorts|live)\/([\w-]+)/)?.[1] || null;
  } catch {}
  return null;
}
function driveId(u) {
  try {
    const x = new URL(u);
    if (x.hostname !== 'drive.google.com') return null;
    return x.pathname.match(/\/file\/d\/([\w-]+)/)?.[1] || x.searchParams.get('id');
  } catch { return null; }
}
// Cloudinary images are resized and converted to WebP/AVIF on the fly.
function sized(url, width) {
  if (!/^https:\/\/res\.cloudinary\.com\/[^/]+\/image\/upload\//.test(url) || /\/upload\/[^/]*[,_](w|q|f)_/.test(url)) return url;
  return url.replace('/image/upload/', `/image/upload/f_auto,q_auto,w_${width}/`);
}
function coverOf(item, width = 640) {
  const c = item.cover || '';
  if (/^data:image\/jpeg;base64,[A-Za-z0-9+/=]{1,240000}$/.test(c)) return c; // older inline thumbnails
  if (safeUrl(c)) return sized(safeUrl(c), width);
  const y = youtubeId(item.url);
  if (y) return `https://i.ytimg.com/vi/${encodeURIComponent(y)}/hqdefault.jpg`;
  const g = driveId(item.url);
  return g ? `https://drive.google.com/thumbnail?id=${encodeURIComponent(g)}&sz=w${width}` : '';
}

async function gateway(payload) {
  const response = await fetch(`${API}/functions/v1/showcase-gateway`, {
    method: 'POST',
    headers: { 'Content-Type': 'text/plain;charset=UTF-8' },
    body: JSON.stringify({ token, ...payload }),
    keepalive: payload.action === 'event',
  });
  if (!response.ok) throw Error('Collection unavailable');
  return response.json();
}
function record(kind, item = '', amount = 0) {
  if (token) gateway({ action: 'event', session_id: sessionId, kind, item: String(item).slice(0, 200), amount }).catch(() => {});
}
const pageUrl = (path) => `${API}/functions/v1/showcase-page?token=${encodeURIComponent(token)}&path=${encodeURIComponent(path)}`;

// Swap broken or placeholder thumbnails (YouTube returns a 120px grey image when maxres is missing).
document.addEventListener('error', (e) => useFallback(e.target), true);
document.addEventListener('load', ({ target: img }) => {
  if (img.tagName !== 'IMG') return;
  if (img.dataset.fallback && img.naturalWidth <= 120) return useFallback(img);
  // Keep faces in frame on square or portrait covers. Leave 4:3 YouTube stills centered.
  if (img.closest('.poster') && img.naturalHeight >= img.naturalWidth) img.style.objectPosition = '50% 23%';
}, true);
function useFallback(img) {
  if (img?.tagName !== 'IMG') return;
  if (img.dataset.fallback) { img.src = img.dataset.fallback; delete img.dataset.fallback; }
  else if (img.dataset.onfail) img.dispatchEvent(new CustomEvent('thumbfail'));
}

// ---------- page ----------
async function start() {
  if (!/^[0-9a-f-]{36}$/i.test(token || '')) { main.innerHTML = '<p class="status">This collection link is not valid.</p>'; return; }
  const result = await gateway({ action: 'get' }).catch(() => null);
  const d = result?.content;
  if (!d) { main.innerHTML = '<p class="status">This collection is unavailable. Please contact Pixcy Studios for a new link.</p>'; return; }

  const films = Array.isArray(d.videos) ? d.videos.filter((v) => v?.url) : [];
  const reels = Array.isArray(d.reels) ? d.reels.filter((v) => v?.url) : [];
  const videos = [...films, ...reels];
  const pdfs = Array.isArray(d.pdfs) ? d.pdfs.filter((p) => p?.url) : [];
  const more = films.slice(1);
  const categories = [...new Set(more.map((v) => (v.category || '').trim()).filter(Boolean))];
  const featured = videos[0];
  const otherReels = films.length ? reels : reels.slice(1);
  const jump = document.querySelector('.menu');
  if (pdfs.length) jump.hidden = false;
  else if (more.length || otherReels.length) {
    jump.hidden = false;
    jump.href = more.length ? '#films' : '#reels';
    jump.textContent = more.length ? 'Films ↓' : 'Reels ↓';
  }

  // Hero: client cover photo, otherwise the featured film's large thumbnail.
  let heroImg = '';
  if (safeUrl(d.cover)) heroImg = `<img src="${esc(sized(safeUrl(d.cover), 1000))}" alt="Pixcy Studios photography" fetchpriority="high" decoding="async">`;
  else if (featured && youtubeId(featured.url) && !featured.cover) {
    const y = encodeURIComponent(youtubeId(featured.url));
    heroImg = `<img src="https://i.ytimg.com/vi/${y}/maxresdefault.jpg" data-fallback="https://i.ytimg.com/vi/${y}/hqdefault.jpg" width="1280" height="720" alt="" fetchpriority="high" decoding="async">`;
  } else if (featured && coverOf(featured, 1000)) heroImg = `<img src="${esc(coverOf(featured, 1000))}" alt="" fetchpriority="high" decoding="async">`;
  // A video thumbnail is shown whole in a 16:9 frame with the text below it; a cover photo fills the hero.
  const videoHero = !!heroImg && !safeUrl(d.cover);

  const card = (v, i, vertical = false) => {
    const src = coverOf(v, vertical ? 480 : 640), y = youtubeId(v.url);
    // Full-width film cards use YouTube's large thumbnail and fall back to the standard one.
    const big = !vertical && y && !v.cover;
    const image = big
      ? `<img src="https://i.ytimg.com/vi/${encodeURIComponent(y)}/sddefault.jpg" data-fallback="${esc(src)}" loading="lazy" decoding="async" width="640" height="480" alt="">`
      : src ? `<img src="${esc(src)}" loading="lazy" decoding="async" width="480" height="${vertical ? 853 : 270}" alt="">` : '<span class="placeholder">Film preview</span>';
    const play = '<span class="film-play" aria-hidden="true">&#9654;</span>';
    const title = esc(v.title || (vertical ? 'Reel' : 'Film'));
    if (vertical) return `<button class="film film-vertical" data-video="${i}">${image}<span class="film-label">${play}${title}</span></button>`;
    const category = esc((v.category || '').trim());
    return `<button class="film" data-video="${i}" data-category="${category}">
      <span class="poster">${image}${play}</span>
      <span class="caption"><span>${title}</span><small>${category}</small></span>
    </button>`;
  };
  const albumCover = (p) => safeUrl(p.cover) ? sized(safeUrl(p.cover), 500) : p.pages?.length ? pageUrl(p.pages[0]) : driveId(p.url) ? `https://drive.google.com/thumbnail?id=${encodeURIComponent(driveId(p.url))}&sz=w500` : '';

  main.innerHTML = `
    ${featured ? `<section class="opening${videoHero ? ' opening-video' : ''}">
      ${videoHero ? `<div class="opening-frame">${heroImg}</div>` : heroImg}
      <div class="intro">
        <div>${esc(featured.title)}</div>
        <h1>${esc(d.headline || 'Stories you can feel.')}</h1>
        <button data-video="0"><span aria-hidden="true">&#9654;</span> Watch ${!films.length ? 'reel' : /teaser/i.test(featured.title) ? 'teaser' : 'featured film'}</button>
      </div>
    </section>` : ''}
    ${more.length ? `<section class="section" id="films">
      <div class="film-heading"><h2>More to watch</h2><span id="film-count" aria-live="polite">${more.length} more film${more.length === 1 ? '' : 's'}</span></div>
      ${categories.length > 1 ? `<div class="categories" role="group" aria-label="Film categories"><button class="selected" aria-pressed="true" data-filter="">All</button>${categories.map((c) => `<button aria-pressed="false" data-filter="${esc(c)}">${esc(c)}</button>`).join('')}</div>` : ''}
      <div class="filmstrip" id="category-films">${more.map((v, i) => card(v, i + 1)).join('')}</div>
    </section>` : ''}
    ${otherReels.length ? `<section class="section" id="reels"><h2>Reels</h2><div class="filmstrip vertical-strip">${otherReels.map((v, i) => card(v, Math.max(1, films.length) + i, true)).join('')}</div></section>` : ''}
    <section class="section albums-section" id="albums" ${pdfs.length || !featured ? '' : 'hidden'}>
      <h2>Explore the albums</h2>
      ${pdfs.length ? `<div class="albums">${pdfs.map((p, i) => `<button class="album" data-pdf="${i}"><div class="album-placeholder">Album preview</div>${albumCover(p) ? `<img src="${esc(albumCover(p))}" data-onfail="1" alt="" loading="lazy" decoding="async">` : ''}<span>${esc(p.title)} <b>&#8594;</b></span></button>`).join('')}</div>` : '<p>Albums coming soon.</p>'}
    </section>
    <dialog id="viewer">
      <div class="viewer-top">
        <div class="viewer-bar"><h2></h2><button class="close" aria-label="Close">&#215;</button></div>
        <div class="player-wrap"></div>
        <div class="player-tools"><button class="player-fullscreen" type="button">&#x26F6; Fullscreen</button></div>
      </div>
      <div class="flipbook" hidden>
        <div class="book-viewport"><img class="book-preloaded" alt="" hidden><div class="book-page"><img class="prepared-page" alt="Album page" hidden><canvas class="book-first" aria-label="Album page"></canvas><canvas class="book-second" aria-label="Next album page" hidden></canvas></div></div>
        <div class="book-controls"><button class="book-prev" aria-label="Previous page">&#8592; Previous</button><span class="book-count"></span><button class="book-next" aria-label="Next page">Next &#8594;</button></div>
        <div class="book-zoom"><button class="zoom-out" aria-label="Zoom out">&#8722;</button><span class="zoom-level">100%</span><button class="zoom-in" aria-label="Zoom in">&#43;</button><button class="book-fullscreen">&#x26F6; Fullscreen</button></div>
        <div class="book-navigation"><label for="book-page-number">Go to page</label><input id="book-page-number" class="book-page-number" type="number" min="1" inputmode="numeric"><button class="book-go" type="button">Go</button><input class="book-slider" type="range" min="1" value="1" aria-label="Browse album pages"></div>
        <div class="book-motion-control"><button class="book-motion" type="button" aria-pressed="false"></button></div>
        <p class="book-error" role="status"></p>
      </div>
      <p class="hint"></p>
      <div class="next-films"></div>
    </dialog>`;

  const modal = main.querySelector('#viewer');
  const playerWrap = modal.querySelector('.player-wrap');
  const hint = modal.querySelector('.hint');
  const book = modal.querySelector('.flipbook');
  const albums = createAlbumViewer(book, modal, hint);
  let lastWatched = '';

  // ---------- contact bar ----------
  const whatsapp = /^\d{8,15}$/.test(d.whatsapp || '') ? d.whatsapp : '';
  const whatsappText = () => {
    const who = result.client_name ? `this is ${result.client_name}${result.client_code ? ` (${result.client_code})` : ''}` : 'I saw your showcase';
    return `Hi Pixcy Studios, ${who}. ${lastWatched ? `I loved "${lastWatched}". ` : ''}I'd like to talk about my event.`;
  };
  const icons = {
    Instagram: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><rect x="3" y="3" width="18" height="18" rx="5"/><circle cx="12" cy="12" r="4"/><circle cx="17.5" cy="6.5" r="1" fill="currentColor" stroke="none"/></svg>',
    'Google Reviews': '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><path d="M12 2l3 6.5 7 .8-5.2 4.8 1.4 7L12 17.6 5.8 21l1.4-6.9L2 9.3l7-.8z"/></svg>',
    WhatsApp: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><circle cx="12" cy="11" r="9"/><path d="M5 17l-1 4 4-1M9 7c.5 3 3 5.5 6 6l1.5-1.5 2 2c-.4 2-2 2.8-3.5 2.5-4.5-1-7-3.5-8-8-.3-1.5.5-3 2.5-3.5l2 2z"/></svg>',
  };
  const links = [
    ['Instagram', safeUrl(d.instagram)],
    ['Google Reviews', safeUrl(d.reviews) || 'https://www.google.com/maps/search/?api=1&query=Pixcy%20Studios%20Chennai&query_place_id=ChIJz8oDBv1jUjoRDe6MqHwaApI'],
    ['WhatsApp', whatsapp ? `https://wa.me/${whatsapp}` : ''],
  ].filter((x) => x[1]);
  actionsBar.innerHTML = links.map(([name, url]) => `<a href="${esc(url)}" data-contact="${esc(name)}" target="_blank" rel="noopener noreferrer"><span class="action-icon" aria-hidden="true">${icons[name]}</span>${name}</a>`).join('');
  actionsBar.addEventListener('click', (e) => {
    const a = e.target.closest('[data-contact]');
    if (!a) return;
    if (a.dataset.contact === 'WhatsApp') a.href = `https://wa.me/${whatsapp}?text=${encodeURIComponent(whatsappText())}`;
    record('contact', a.dataset.contact);
  });

  // ---------- video viewer ----------
  let yt = null, ytTimer = null, ytGeneration = 0;
  function stopTracking() { ytGeneration++; clearInterval(ytTimer); ytTimer = null; yt = null; }
  function loadYouTubeApi() {
    if (window.YT?.Player) return Promise.resolve();
    return new Promise((resolve) => {
      const previous = window.onYouTubeIframeAPIReady;
      window.onYouTubeIframeAPIReady = () => { if (typeof previous === 'function') previous(); resolve(); };
      if (!document.getElementById('youtube-api')) {
        const s = document.createElement('script');
        s.id = 'youtube-api'; s.src = 'https://www.youtube.com/iframe_api'; s.async = true;
        document.head.appendChild(s);
      }
    });
  }
  const watched = new Set();
  function trackYouTube(iframe, title, index) {
    const generation = ytGeneration;
    loadYouTubeApi().then(() => {
      if (generation !== ytGeneration || !modal.open) return;
      let started = false;
      const marks = new Set();
      try {
        yt = new window.YT.Player(iframe, { events: { onStateChange: (event) => {
          if (generation !== ytGeneration) return;
          if (event.data === 1) {
            if (!started) { started = true; record('video_play', title); }
            ytTimer ||= setInterval(() => {
              try {
                const pct = (yt.getCurrentTime() / yt.getDuration()) * 100;
                for (const mark of [25, 50, 75, 100]) if (pct >= mark - 1 && !marks.has(mark)) { marks.add(mark); record('video_progress', `${title} (${mark}%)`); }
              } catch {}
            }, 5000);
          } else {
            clearInterval(ytTimer);
            ytTimer = null;
            if (event.data === 0 && started) {
              if (!marks.has(100)) {
                marks.add(100);
                record('video_progress', `${title} (100%)`);
              }
              watched.add(index);
              main.querySelector(`#category-films [data-video="${index}"] .poster`)?.classList.add('watched');
              if (index === 0) main.querySelector('.intro button').textContent = '↻ Watch again';
              modal.querySelector('.next-films').innerHTML = nextList(index, true);
              modal.scrollTop = 0;
            }
          }
        } } });
      } catch {}
    });
  }

  function nextList(current, ended = false) {
    if (videos.length < 2) return '';
    const order = videos.map((_, i) => (current + 1 + i) % videos.length).slice(0, -1);
    order.sort((a, b) => Number(watched.has(a)) - Number(watched.has(b)));
    const heading = watched.has(order[0]) ? 'Watch again' : ended ? 'Watch next' : 'Up next';
    return `<h3>${heading}</h3><div class="next-list">` + order.slice(0, 2).map((i) => {
      const v = videos[i];
      return `<button class="next-card" data-video="${i}">${coverOf(v, 480) ? `<img src="${esc(coverOf(v, 480))}" loading="lazy" decoding="async" alt="">` : '<span class="next-placeholder"></span>'}<span class="next-card-copy"><strong>${esc(v.title)}</strong><span class="next-cta">Watch &#8594;</span></span></button>`;
    }).join('') + '</div>';
  }

  function openVideo(index) {
    const v = videos[index];
    const y = youtubeId(v.url), g = driveId(v.url);
    if (!y && !g) return;
    const vertical = index >= films.length;
    albums.close();
    stopTracking();
    modal.className = vertical ? 'vertical-video' : '';
    modal.querySelector('h2').textContent = v.title;
    const iframe = document.createElement('iframe');
    iframe.title = v.title;
    iframe.allow = 'autoplay; encrypted-media; fullscreen; picture-in-picture';
    iframe.allowFullscreen = true;
    iframe.src = y
      ? `https://www.youtube-nocookie.com/embed/${encodeURIComponent(y)}?autoplay=1&playsinline=1&rel=0&modestbranding=1&enablejsapi=1&origin=${encodeURIComponent(location.origin)}`
      : `https://drive.google.com/file/d/${encodeURIComponent(g)}/preview`;
    playerWrap.replaceChildren(iframe);
    playerWrap.hidden = false;
    const canFullscreen = !!(playerWrap.requestFullscreen || playerWrap.webkitRequestFullscreen);
    modal.querySelector('.player-tools').hidden = !canFullscreen;
    hint.textContent = canFullscreen ? '' : 'For full screen, tap the fullscreen icon inside the video.';
    modal.querySelector('.next-films').innerHTML = nextList(index);
    lastWatched = v.title;
    record('video', v.title);
    show();
    modal.scrollTo?.({ top: 0, behavior: 'smooth' });
    if (y) trackYouTube(iframe, v.title, index);
  }

  modal.querySelector('.player-fullscreen').addEventListener('click', () => {
    const request = playerWrap.requestFullscreen?.bind(playerWrap) || playerWrap.webkitRequestFullscreen?.bind(playerWrap);
    const fallback = () => { hint.textContent = 'Tap the fullscreen icon inside the video and turn your phone sideways.'; };
    if (!request) return fallback();
    Promise.resolve(request()).then(() => {
      if (!modal.classList.contains('vertical-video')) screen.orientation?.lock?.('landscape').catch(() => {});
    }).catch(fallback);
  });
  document.addEventListener('fullscreenchange', () => { if (!document.fullscreenElement) screen.orientation?.unlock?.(); });

  function openAlbum(index) {
    const p = pdfs[index];
    stopTracking();
    playerWrap.replaceChildren();
    playerWrap.hidden = true;
    modal.querySelector('.player-tools').hidden = true;
    modal.className = 'album-view';
    modal.querySelector('h2').textContent = p.title;
    modal.querySelector('.next-films').innerHTML = '';
    hint.textContent = 'Swipe or use the arrows to turn pages.' + (coarse() && innerWidth < innerHeight ? ' Turn your phone sideways for a bigger view.' : '');
    record('pdf', p.title);
    show();
    albums.open(p);
  }

  // The phone's back button closes the viewer instead of leaving the page.
  function show() {
    if (modal.open) return;
    modal.showModal();
    history.pushState({ pixcyViewer: true }, '');
  }
  addEventListener('popstate', () => { if (modal.open) modal.close(); });
  modal.querySelector('.close').addEventListener('click', () => modal.close());
  modal.addEventListener('close', () => {
    stopTracking();
    albums.close();
    playerWrap.replaceChildren();
    if (document.fullscreenElement) document.exitFullscreen?.().catch(() => {});
    if (history.state?.pixcyViewer) history.back();
  });

  // ---------- page interactions ----------
  main.addEventListener('click', (e) => {
    const filter = e.target.closest('[data-filter]');
    if (filter) {
      main.querySelectorAll('[data-filter]').forEach((b) => { b.classList.toggle('selected', b === filter); b.setAttribute('aria-pressed', String(b === filter)); });
      main.querySelectorAll('#category-films .film').forEach((c) => { c.hidden = !!filter.dataset.filter && c.dataset.category !== filter.dataset.filter; });
      const n = main.querySelectorAll('#category-films .film:not([hidden])').length;
      main.querySelector('#film-count').textContent = `${n} film${n === 1 ? '' : 's'}`;
      return;
    }
    const v = e.target.closest('[data-video]');
    if (v) return openVideo(Number(v.dataset.video));
    const a = e.target.closest('[data-pdf]');
    if (a) openAlbum(Number(a.dataset.pdf));
  });
  // Start downloading an unprepared album as soon as the finger touches it.
  main.addEventListener('pointerdown', (e) => {
    const a = e.target.closest('[data-pdf]');
    const p = a && pdfs[Number(a.dataset.pdf)];
    if (p && !p.pages?.length && driveId(p.url)) albums.warm(driveId(p.url));
  }, { passive: true });

  // If an album cover image fails, draw it from the PDF's first page.
  main.querySelectorAll('.album img[data-onfail]').forEach((img) => img.addEventListener('thumbfail', async () => {
    const p = pdfs[Number(img.closest('[data-pdf]').dataset.pdf)];
    const src = await albums.coverFromPdf(driveId(p.url)).catch(() => '');
    if (src) img.src = src; else img.hidden = true;
  }, { once: true }));

  // Warm the YouTube player connection once the page is idle.
  (window.requestIdleCallback || setTimeout)(() => {
    for (const href of ['https://www.youtube-nocookie.com', 'https://i.ytimg.com']) {
      const l = document.createElement('link'); l.rel = 'preconnect'; l.href = href; document.head.appendChild(l);
    }
  });

  // ---------- activity ----------
  record('visit');
  let tick = Date.now();
  setInterval(() => {
    const now = Date.now();
    if (document.visibilityState === 'visible') record('time', '', Math.min(30, Math.floor((now - tick) / 1000)));
    tick = now;
  }, 15000);
  document.addEventListener('visibilitychange', () => { tick = Date.now(); });
}

// ---------- flipbook ----------
function createAlbumViewer(book, modal, hint) {
  const $ = (s) => book.querySelector(s);
  const canvas = $('.book-first'), second = $('.book-second'), preparedImage = $('.prepared-page'), preview = $('.book-preloaded');
  const pageCount = $('.book-count'), status = $('.book-error'), zoomLabel = $('.zoom-level');
  const pageInput = $('.book-page-number'), slider = $('.book-slider'), motionButton = $('.book-motion');
  const pdfCache = new Map();
  let pages = null, pdfDoc = null, pageNumber = 1, step = 1, zoom = 1, generation = 0, renderId = 0, tasks = [], touchX = 0;
  let motion = !window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  function updateMotion() {
    motionButton.textContent = motion ? 'Page flip animation: On' : 'Turn on page flip animation';
    motionButton.setAttribute('aria-pressed', String(motion));
    book.classList.toggle('motion-enabled', motion);
  }
  motionButton.addEventListener('click', () => { motion = !motion; updateMotion(); });
  updateMotion();

  async function pdfjs() {
    const lib = await import(PDFJS + 'pdf.min.mjs');
    lib.GlobalWorkerOptions.workerSrc = PDFJS + 'pdf.worker.min.mjs';
    return lib;
  }
  function loadPdf(id) {
    if (!pdfCache.has(id)) {
      const promise = pdfjs().then((lib) => lib.getDocument({
        url: `${API}/functions/v1/showcase-pdf?token=${encodeURIComponent(token)}&id=${encodeURIComponent(id)}`,
        rangeChunkSize: 524288, disableAutoFetch: true, disableStream: true,
      }).promise);
      pdfCache.set(id, promise);
      promise.catch(() => pdfCache.delete(id));
    }
    return pdfCache.get(id);
  }
  async function coverFromPdf(id) {
    if (!id) return '';
    const doc = await loadPdf(id), page = await doc.getPage(1);
    const base = page.getViewport({ scale: 1 }), view = page.getViewport({ scale: Math.min(1, 450 / base.width) });
    const c = document.createElement('canvas'); c.width = view.width; c.height = view.height;
    await page.render({ canvasContext: c.getContext('2d'), viewport: view }).promise;
    return c.toDataURL('image/jpeg', 0.78);
  }

  const total = () => pages?.length || pdfDoc?.numPages || 0;
  function syncControls() {
    pageInput.max = slider.max = total();
    pageInput.value = slider.value = pageNumber;
  }
  function turnLeaf(snapshot, forward, prepared) {
    if (!motion || !snapshot) return;
    const leaf = document.createElement('div');
    leaf.className = 'turning-leaf' + (prepared ? ' prepared-turn' : '');
    if (prepared) Object.assign(leaf.style, { left: preparedImage.offsetLeft + 'px', top: preparedImage.offsetTop + 'px', width: preparedImage.offsetWidth + 'px', height: preparedImage.offsetHeight + 'px', transformOrigin: forward ? 'left center' : 'right center' });
    leaf.appendChild(snapshot);
    $('.book-page').appendChild(leaf);
    const a = forward ? -1 : 1;
    leaf.animate([
      { transform: 'perspective(1200px) rotateY(0deg)', opacity: 1 },
      { transform: `perspective(1200px) rotateY(${a * 60}deg)`, opacity: 1, offset: 0.6 },
      { transform: `perspective(1200px) rotateY(${a * 95}deg)`, opacity: 0 },
    ], { duration: 550, easing: 'ease-in-out', fill: 'forwards' }).finished.finally(() => leaf.remove());
  }

  // Prepared albums: one JPEG per page, served by showcase-page.
  function showPrepared(n) {
    const target = clamp(n, 1, pages.length);
    if (target === pageNumber && preparedImage.getAttribute('src')) return;
    const id = ++renderId, next = new Image();
    next.onload = () => {
      if (!pages || id !== renderId) return;
      const forward = target > pageNumber;
      const snapshot = preparedImage.getAttribute('src') ? preparedImage.cloneNode() : null;
      turnLeaf(snapshot, forward, true);
      preparedImage.src = next.src;
      pageNumber = target;
      pageCount.textContent = `${target} / ${pages.length}`;
      status.textContent = '';
      syncControls();
      for (const ahead of [target, target + 1]) if (ahead < pages.length) new Image().src = pageUrl(pages[ahead]);
    };
    next.onerror = () => { if (id === renderId) status.textContent = 'Could not load this page. Please try again.'; };
    status.textContent = target === pageNumber ? '' : 'Loading page…';
    next.src = pageUrl(pages[target - 1]);
  }

  // Unprepared albums: render the Drive PDF in the browser.
  async function renderPdf(n) {
    const doc = pdfDoc;
    if (!doc) return;
    const gen = generation, id = ++renderId, target = clamp(n, 1, doc.numPages);
    let snapshot = null;
    if (target !== pageNumber && canvas.width) {
      snapshot = document.createElement('canvas');
      snapshot.width = canvas.width; snapshot.height = canvas.height;
      snapshot.getContext('2d').drawImage(canvas, 0, 0);
    }
    const forward = target > pageNumber;
    tasks.forEach((t) => t.cancel()); tasks = [];
    pageNumber = target;
    status.textContent = 'Loading page…';
    try {
      const first = await doc.getPage(target);
      const base = first.getViewport({ scale: 1 });
      const width = $('.book-viewport').clientWidth;
      step = base.width < base.height && width > 600 ? 2 : 1; // two-page spread only on wide screens
      const other = step === 2 && target < doc.numPages ? await doc.getPage(target + 1) : null;
      if (gen !== generation || id !== renderId) return;
      second.hidden = !other;
      const px = Math.min(2400, Math.max(300, width) * Math.min(devicePixelRatio || 1, 2) * zoom / (other ? 2 : 1));
      for (const [c, p] of [[canvas, first], [second, other]]) {
        if (!p) continue;
        const v = p.getViewport({ scale: px / p.getViewport({ scale: 1 }).width });
        c.width = v.width; c.height = v.height; c.style.width = `${(100 * zoom) / (other ? 2 : 1)}%`;
        tasks.push(p.render({ canvasContext: c.getContext('2d'), viewport: v }));
      }
      await Promise.all(tasks.map((t) => t.promise));
      if (gen !== generation || id !== renderId) return;
      preview.hidden = true;
      pageCount.textContent = other ? `${target}–${target + 1} / ${doc.numPages}` : `${target} / ${doc.numPages}`;
      status.textContent = '';
      syncControls();
      turnLeaf(snapshot, forward, false);
      if (target + step <= doc.numPages) doc.getPage(target + step).catch(() => {}); // fetch the next page's data early
    } catch (e) {
      if (e?.name !== 'RenderingCancelledException' && id === renderId) status.textContent = 'Unable to display this page.';
    }
  }

  const go = (n) => (pages ? showPrepared(n) : renderPdf(n));
  function goToInput(value) {
    const n = Number(value);
    if (!total() || !Number.isInteger(n) || n < 1 || n > total()) { status.textContent = `Enter a page from 1 to ${total()}.`; return; }
    go(n);
  }
  $('.book-prev').addEventListener('click', () => go(pageNumber - (pages ? 1 : step)));
  $('.book-next').addEventListener('click', () => go(pageNumber + (pages ? 1 : step)));
  $('.book-go').addEventListener('click', () => goToInput(pageInput.value));
  pageInput.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); goToInput(pageInput.value); } });
  slider.addEventListener('change', () => goToInput(slider.value));
  book.addEventListener('touchstart', (e) => { touchX = e.changedTouches[0].screenX; }, { passive: true });
  book.addEventListener('touchend', (e) => {
    if (zoom > 1) return;
    const delta = e.changedTouches[0].screenX - touchX;
    if (Math.abs(delta) > 45) go(pageNumber + (delta < 0 ? 1 : -1) * (pages ? 1 : step));
  }, { passive: true });
  document.addEventListener('keydown', (e) => {
    if (book.hidden || !modal.open || e.target.matches('input')) return;
    if (e.key === 'ArrowRight') go(pageNumber + (pages ? 1 : step));
    if (e.key === 'ArrowLeft') go(pageNumber - (pages ? 1 : step));
  });
  for (const [selector, delta] of [['.zoom-out', -0.25], ['.zoom-in', 0.25]]) $(selector).addEventListener('click', () => {
    zoom = clamp(zoom + delta, 1, 3);
    zoomLabel.textContent = `${Math.round(zoom * 100)}%`;
    if (pages) {
      preparedImage.style.maxWidth = zoom === 1 ? '100%' : 'none';
      preparedImage.style.maxHeight = `${65 * zoom}vh`;
    } else renderPdf(pageNumber);
  });
  $('.book-fullscreen').addEventListener('click', () => {
    if (document.fullscreenElement) { document.exitFullscreen?.().catch(() => {}); return; }
    if (!modal.requestFullscreen) { hint.textContent = 'Turn your phone sideways for a bigger view.'; return; }
    modal.requestFullscreen().then(() => screen.orientation?.lock?.('landscape').catch(() => {})).catch(() => { hint.textContent = 'Turn your phone sideways for a bigger view.'; });
  });

  return {
    warm(id) { loadPdf(id).catch(() => {}); },
    coverFromPdf,
    close() { generation++; renderId++; pages = null; pdfDoc = null; book.hidden = true; },
    async open(album) {
      const gen = ++generation;
      renderId++;
      book.hidden = false;
      pages = Array.isArray(album.pages) && album.pages.length ? album.pages : null;
      pdfDoc = null; pageNumber = 1; zoom = 1; zoomLabel.textContent = '100%';
      preparedImage.hidden = !pages; canvas.hidden = !!pages; second.hidden = true;
      preparedImage.removeAttribute('src');
      Object.assign(preparedImage.style, { width: 'auto', maxWidth: '100%', maxHeight: 'min(65vh, 850px)' });
      canvas.width = 0;
      pageCount.textContent = '';
      if (pages) {
        pageNumber = 0;
        showPrepared(1);
        return;
      }
      const cover = safeUrl(album.cover);
      preview.hidden = !cover;
      if (cover) preview.src = cover;
      status.textContent = 'Opening album…';
      try {
        const doc = await loadPdf(driveId(album.url));
        if (gen !== generation) return;
        pdfDoc = doc;
        pageNumber = 0;
        await renderPdf(1);
      } catch {
        if (gen === generation) status.textContent = 'Album could not be opened. Please try again.';
      }
    },
  };
}

start().catch(() => { main.innerHTML = '<p class="status">Could not load this collection. Please try again.</p>'; });
