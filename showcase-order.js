// Pure logic for the Client Showcase admin: link parsing and video ordering.
// No imports, no DOM and no network code, so it runs in the browser and under `node --test`.

// ---------- link parsing ----------

// Moved unchanged from showcase-admin.js.
export function youtubeId(u) {
  try {
    const x = new URL(u);
    if (x.protocol !== 'https:') return null;
    if (x.hostname === 'youtu.be') return x.pathname.slice(1).split('/')[0] || null;
    if (/^(www\.|m\.)?youtube\.com$/.test(x.hostname)) return x.searchParams.get('v') || x.pathname.match(/^\/(?:embed|shorts|live)\/([\w-]+)/)?.[1] || null;
  } catch {}
  return null;
}

// Adds https:// when the scheme is missing and upgrades http:// to https://.
const withScheme = (u) => (/^https?:\/\//i.test(u) ? u.replace(/^http:/i, 'https:') : 'https://' + u);

// True when the link is a YouTube link whose path starts with /shorts/.
export function isShortsLink(url) {
  try {
    const x = new URL(withScheme(String(url ?? '').trim()));
    return /^(www\.|m\.)?youtube\.com$/.test(x.hostname) && x.pathname.startsWith('/shorts/');
  } catch { return false; }
}

// A YouTube URL anywhere in a line, with or without a scheme. Commas and quotes end a match
// so links joined by commas are read separately. The lookbehind stops "notyoutube.com" matching.
const LINK_RE = /(?<![\w.\-/])(?:https?:\/\/)?(?:www\.|m\.)?(?:youtube\.com|youtu\.be)\/[^\s,<>"']+/gi;
const trimTail = (s) => s.replace(/[,.)\]]+$/, '');
const trimPipes = (s) => s.replace(/^[\s|]+|[\s|]+$/g, '');

// Finds every YouTube link in pasted text.
// Returns { links: [{ url, id, kind: 'video'|'reel', title, category }], invalid }.
// Lines containing "|" are read as "title | link | category" (title and category optional).
export function extractLinks(text) {
  const links = [], seen = new Set();
  let invalid = 0;
  for (const line of String(text ?? '').split(/\r?\n/)) {
    const pipe = line.includes('|');
    let found = false, counted = false;
    for (const m of line.matchAll(LINK_RE)) {
      const raw = trimTail(m[0]);
      const url = withScheme(raw);
      const id = youtubeId(url);
      if (!id) { invalid++; counted = true; continue; }
      let title = '', category = '';
      if (pipe && !found) {
        title = trimPipes(line.slice(0, m.index));
        category = trimPipes(line.slice(m.index + m[0].length));
      }
      found = true;
      if (seen.has(id)) continue;
      seen.add(id);
      links.push({ url, id, kind: isShortsLink(url) ? 'reel' : 'video', title, category });
    }
    // A Line_Format line with no valid link counts once, unless an unreadable match on it already did.
    if (pipe && !found && !counted && line.trim()) invalid++;
  }
  return { links, invalid };
}

// Splits extracted links into those to add and a count of those already listed.
export function planImport(links, existingIds) {
  const existing = existingIds instanceof Set ? existingIds : new Set(existingIds || []);
  const add = [];
  let skipped = 0;
  for (const l of links || []) existing.has(l.id) ? skipped++ : add.push(l);
  return { add, skipped };
}

// ---------- ordering ----------

const TEASER_RE = /teaser|trailer|highlight|promo|save the date/i;
const PRE_WEDDING_RE = /pre.?wedding|couple shoot|song/i;
const HALFWAY = ' (50%)';

// 0 Teaser, 1 Pre_Wedding, 2 Full_Film. The category decides; the title is used only when the category is empty.
export function videoGroup(title, category) {
  const text = String(category ?? '').trim() || String(title ?? '');
  if (TEASER_RE.test(text)) return 0;
  if (PRE_WEDDING_RE.test(text)) return 1;
  return 2;
}

// Per-title watch counts from showcase events.
// events: [{ kind, item }] -> Map(title -> { opens, halfway, rate, proven })
export function watchStats(events) {
  const counts = new Map();
  const entry = (t) => {
    if (!counts.has(t)) counts.set(t, { opens: 0, halfway: 0 });
    return counts.get(t);
  };
  for (const e of events || []) {
    const item = String(e?.item ?? '');
    if (e?.kind === 'video') entry(item).opens++;
    else if (e?.kind === 'video_progress' && item.endsWith(HALFWAY)) entry(item.slice(0, -HALFWAY.length)).halfway++;
  }
  const stats = new Map();
  for (const [t, { opens, halfway }] of counts) {
    stats.set(t, { opens, halfway, rate: opens ? Math.min(1, halfway / opens) : 0, proven: opens >= 5 });
  }
  return stats;
}

// ---------- preset fit ----------

export const PRESET_ALIASES = {
  brahmin: ['iyer', 'iyengar'],
  christian: ['church'],
  muslim: ['nikah', 'nikkah'],
  'baby shower': ['seemantham', 'valaikappu'],
};

// Lowercased, trimmed, whitespace collapsed, one trailing word "copy" removed ("Hindu copy" -> "hindu").
const presetBase = (name) => String(name ?? '').trim().toLowerCase().replace(/\s+/g, ' ').replace(/\s+copy$/, '');

// The preset's base name plus its aliases. Empty name -> [].
export function presetKeywords(name) {
  const base = presetBase(name);
  return base ? [base, ...(PRESET_ALIASES[base] || [])] : [];
}

const escapeRe = (s) => s.replace(/[.*+?^${}()|[\]\\/]/g, '\\$&');

// One whole-word, case-insensitive regex for a list of keywords. Spaces inside a keyword match any whitespace run.
// Letter/digit boundaries (not \b) so "Hinduja" doesn't match "hindu" and non-ASCII letters count as word characters.
function keywordRe(keywords) {
  const parts = keywords.filter(Boolean).map((k) => k.split(' ').map(escapeRe).join('\\s+'));
  return parts.length ? new RegExp(`(?<![\\p{L}\\p{N}])(?:${parts.join('|')})(?![\\p{L}\\p{N}])`, 'iu') : null;
}

// Builds a (title, category) -> 'own' | 'neutral' | 'other' function, compiling the regexes once.
function presetMatcher(current, presets) {
  const base = presetBase(current);
  if (!base) return () => 'neutral';
  const ownRe = keywordRe(presetKeywords(base));
  const others = new Set();
  for (const name of Array.isArray(presets) ? presets : []) {
    const b = presetBase(name);
    if (!b || b === base) continue;
    for (const k of presetKeywords(b)) others.add(k);
  }
  const otherRe = keywordRe([...others]);
  return (title, category) => {
    const text = String(title ?? '') + ' ' + String(category ?? '');
    if (ownRe.test(text)) return 'own';
    if (otherRe && otherRe.test(text)) return 'other';
    return 'neutral';
  };
}

// 'own' if a keyword of the current preset matches, else 'other' if a keyword of another preset matches, else 'neutral'.
export function presetMatch(title, category, current, presets) {
  return presetMatcher(current, presets)(title, category);
}

// ---------- best order ----------

// Same objects in Best_Order: by group, then Strong / New / Weak, then rate high to low.
// With options.preset: Other rows go after everything else, and Own rows lead within each group.
// The sort is stable, so ties keep their current order. The input array is not changed.
export function bestOrder(items, stats, options = {}) {
  const map = stats instanceof Map ? stats : new Map();
  const preset = typeof options?.preset === 'string' && presetBase(options.preset) ? options.preset : '';
  const match = preset ? presetMatcher(preset, options.presets || []) : null;
  const keyed = (items || []).map((item) => {
    const s = map.get(item?.title);
    const rate = s?.rate ?? 0;
    const tier = !s?.proven ? 1 : rate >= 0.2 ? 0 : 2;
    const m = match ? match(item?.title, item?.category) : 'neutral';
    return {
      item,
      part: m === 'other' ? 1 : 0,
      group: videoGroup(item?.title, item?.category),
      fit: match ? (m === 'own' ? 0 : 1) : 0,
      tier,
      score: tier === 1 ? 0 : -rate,
    };
  });
  keyed.sort((a, b) => a.part - b.part || a.group - b.group || a.fit - b.fit || a.tier - b.tier || a.score - b.score);
  return keyed.map((k) => k.item);
}

// ---------- per-preset content ----------

// Fields that belong to one preset. Everything else in a preset's content is shared by all presets.
export const PER_PRESET = ['videos', 'reels', 'cover', 'headline'];

const asObject = (o) => (o && typeof o === 'object' ? o : {});

// Copies the given keys from obj, skipping keys whose value is undefined.
const pickDefined = (obj, keys) => {
  const out = {};
  for (const k of keys) if (obj[k] !== undefined) out[k] = obj[k];
  return out;
};

// Content shown when a preset is opened: shared keys from Shared_Settings,
// Per_Preset_Fields from the preset when it has them and from Shared_Settings otherwise.
// Films always come from the preset. Inputs are not changed.
export function mergePresetContent(own, shared) {
  const o = asObject(own), s = asObject(shared);
  return { ...o, ...s, ...pickDefined(o, PER_PRESET), videos: Array.isArray(o.videos) ? o.videos : [] };
}

// Splits a preset save: the preset keeps the full content, and Shared_Settings gets this save's
// shared keys plus the reels, cover and headline it already held (as a fallback for other presets).
// The shared part never contains videos. Inputs are not changed.
export function splitPresetContent(content, oldShared) {
  const c = asObject(content), old = asObject(oldShared);
  const rest = {};
  for (const k of Object.keys(c)) if (!PER_PRESET.includes(k)) rest[k] = c[k];
  return { own: c, shared: { ...pickDefined(old, PER_PRESET.filter((k) => k !== 'videos')), ...rest } };
}
