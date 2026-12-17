// Admin-only album preparation.
// Pages are stored once per Drive album (album/<driveId>/<batch>/<n>.jpg) and reused by every
// client that lists that album. The legacy per-client layout (<clientId>/<batch>/<n>.jpg) still works.
const cors = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};
const reply = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), { status, headers: { ...cors, 'Content-Type': 'application/json', 'Cache-Control': 'no-store' } });
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const driveId = /^[\w-]{10,150}$/;
const PDF_LIMIT = 100_000_000;

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response(null, { headers: cors });
  if (req.method !== 'POST') return reply(405, { error: 'Method not allowed' });

  const base = Deno.env.get('SUPABASE_URL'), service = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY'), anon = Deno.env.get('SUPABASE_ANON_KEY');
  const auth = req.headers.get('authorization');
  if (!base || !service || !anon || !auth) return reply(401, { error: 'Sign in as admin' });
  const check = await fetch(`${base}/rest/v1/rpc/is_admin`, { method: 'POST', headers: { apikey: anon, Authorization: auth, 'Content-Type': 'application/json' }, body: '{}' });
  if (!check.ok || (await check.json()) !== true) return reply(403, { error: 'Admin access required' });

  const u = new URL(req.url);
  const action = u.searchParams.get('action');
  const album = u.searchParams.get('album') || '';
  const client = u.searchParams.get('client') || '';
  const batch = u.searchParams.get('batch') || '';
  const page = Number(u.searchParams.get('page'));
  const adminHeaders = { apikey: service, Authorization: `Bearer ${service}`, 'Content-Type': 'application/json' };

  // Stream a Drive PDF to the signed-in admin so it can be rendered into page images.
  if (action === 'source') {
    if (!driveId.test(album)) return reply(400, { error: 'Invalid album' });
    const response = await fetch(`https://drive.google.com/uc?export=download&id=${encodeURIComponent(album)}`, { redirect: 'follow', signal: AbortSignal.timeout(120000) });
    if (!response.ok || !response.body) return reply(422, { error: 'Drive file could not be fetched. Check that it is shared with "Anyone with the link".' });
    const size = Number(response.headers.get('content-length') || 0);
    if (size > PDF_LIMIT) { await response.body.cancel(); return reply(413, { error: 'PDF exceeds 100 MB' }); }
    const bytes = new Uint8Array(await response.arrayBuffer());
    if (bytes.byteLength > PDF_LIMIT) return reply(413, { error: 'PDF exceeds 100 MB' });
    if (new TextDecoder().decode(bytes.slice(0, 5)) !== '%PDF-') return reply(422, { error: 'Drive did not return a PDF. Check file sharing.' });
    return new Response(bytes, { headers: { ...cors, 'Content-Type': 'application/pdf', 'Cache-Control': 'no-store' } });
  }

  if (!uuid.test(batch)) return reply(400, { error: 'Invalid request' });
  let prefix: string;
  if (album) {
    if (!driveId.test(album)) return reply(400, { error: 'Invalid album' });
    prefix = `album/${album}`;
  } else {
    if (!uuid.test(client)) return reply(400, { error: 'Invalid request' });
    const lookup = await fetch(`${base}/rest/v1/showcase_clients?id=eq.${client}&select=id&limit=1`, { headers: adminHeaders });
    if (!lookup.ok || (await lookup.json()).length !== 1) return reply(404, { error: 'Client unavailable' });
    prefix = client;
  }

  if (action === 'init') {
    const bucketUrl = `${base}/storage/v1/bucket/showcase-previews`;
    const existing = await fetch(bucketUrl, { headers: adminHeaders });
    if (existing.status === 404 || existing.status === 400) {
      const created = await fetch(`${base}/storage/v1/bucket`, { method: 'POST', headers: adminHeaders, body: JSON.stringify({ id: 'showcase-previews', name: 'showcase-previews', public: false, file_size_limit: 2000000, allowed_mime_types: ['image/jpeg'] }) });
      if (!created.ok) return reply(503, { error: 'Could not create private album storage' });
    } else if (!existing.ok) return reply(503, { error: 'Album storage unavailable' });
    else if ((await existing.json()).public !== false) return reply(503, { error: 'Album storage must be private' });
    return reply(200, { ok: true });
  }

  if (action !== 'upload' || !Number.isInteger(page) || page < 1 || page > 500 || !req.headers.get('content-type')?.startsWith('image/jpeg')) return reply(400, { error: 'Invalid image' });
  const bytes = await req.arrayBuffer();
  if (bytes.byteLength < 4 || bytes.byteLength > 2000000) return reply(413, { error: 'Image too large' });
  const magic = new Uint8Array(bytes);
  if (magic[0] !== 0xff || magic[1] !== 0xd8) return reply(400, { error: 'Invalid JPEG' });
  const path = `${prefix}/${batch}/${page}.jpg`;
  const upload = await fetch(`${base}/storage/v1/object/showcase-previews/${path}`, { method: 'POST', headers: { apikey: service, Authorization: `Bearer ${service}`, 'Content-Type': 'image/jpeg', 'x-upsert': 'false' }, body: bytes });
  return upload.ok ? reply(200, { path }) : reply(503, { error: 'Could not save album page' });
});
