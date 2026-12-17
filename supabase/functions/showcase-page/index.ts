// Serve album page images only to an enabled collection that lists them.
// Shared album pages (album/<driveId>/...) are served only when this collection lists
// that exact path under an album whose Drive link has the same file ID.
const cors = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': 'content-type', 'Access-Control-Allow-Methods': 'GET, OPTIONS' };
const uuid = '[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}';
const clientPath = new RegExp(`^${uuid}/${uuid}/[1-9][0-9]{0,2}\\.jpg$`, 'i');
const albumPath = new RegExp(`^album/([\\w-]{10,150})/${uuid}/[1-9][0-9]{0,2}\\.jpg$`, 'i');
type Album = { url?: string; pages?: string[] };
const driveIdOf = (url = '') => {
  try { const x = new URL(url); return x.hostname === 'drive.google.com' ? (x.pathname.match(/\/file\/d\/([\w-]+)/)?.[1] || x.searchParams.get('id')) : null; } catch { return null; }
};

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response(null, { headers: cors });
  if (req.method !== 'GET') return new Response('Method not allowed', { status: 405, headers: cors });
  const u = new URL(req.url), token = u.searchParams.get('token') || '', path = u.searchParams.get('path') || '';
  const shared = path.match(albumPath);
  if (!new RegExp(`^${uuid}$`, 'i').test(token) || (!shared && !clientPath.test(path))) return new Response('Invalid request', { status: 400, headers: cors });
  const base = Deno.env.get('SUPABASE_URL'), key = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY');
  if (!base || !key) return new Response('Unavailable', { status: 503, headers: cors });
  const headers = { apikey: key, Authorization: `Bearer ${key}` };
  const params = new URLSearchParams({ select: 'id,content', share_token: `eq.${token}`, enabled: 'eq.true', limit: '1' });
  const lookup = await fetch(`${base}/rest/v1/showcase_clients?${params}`, { headers });
  if (!lookup.ok) return new Response('Unavailable', { status: 503, headers: cors });
  const item = (await lookup.json())[0];
  const albums: Album[] = Array.isArray(item?.content?.pdfs) ? item.content.pdfs : [];
  const listed = albums.some((a) => Array.isArray(a.pages) && a.pages.includes(path) && (shared ? driveIdOf(a.url) === shared[1] : path.startsWith(item.id + '/')));
  if (!item || !listed) return new Response('Not found', { status: 404, headers: cors });
  const file = await fetch(`${base}/storage/v1/object/authenticated/showcase-previews/${path}`, { headers });
  if (!file.ok || !file.body) return new Response('Not found', { status: 404, headers: cors });
  return new Response(file.body, { headers: { ...cors, 'Content-Type': 'image/jpeg', 'Cache-Control': 'private, max-age=86400', 'X-Content-Type-Options': 'nosniff' } });
});
