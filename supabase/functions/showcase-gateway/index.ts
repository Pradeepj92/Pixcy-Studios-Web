// A share token grants access only to its enabled collection and events.
const cors = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': 'content-type', 'Access-Control-Allow-Methods': 'POST, OPTIONS' };
const json = (status: number, data: unknown) =>
  new Response(JSON.stringify(data), { status, headers: { ...cors, 'Content-Type': 'application/json', 'Cache-Control': 'no-store' } });
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const kinds = ['visit', 'video', 'pdf', 'time', 'video_play', 'video_progress', 'contact'];

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response(null, { headers: cors });
  if (req.method !== 'POST') return json(405, { error: 'Method not allowed' });
  const raw = await req.text();
  if (raw.length > 4096) return json(413, { error: 'Request too large' });
  let input;
  try { input = JSON.parse(raw); } catch { return json(400, { error: 'Invalid request' }); }
  const { token, action, session_id, kind, item, amount } = input || {};
  if (typeof token !== 'string' || !uuid.test(token)) return json(400, { error: 'Invalid request' });
  const base = Deno.env.get('SUPABASE_URL'), key = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY');
  if (!base || !key) return json(503, { error: 'Not configured' });
  const headers = { apikey: key, Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' };
  const params = new URLSearchParams({ select: 'id,content,client_code,client_name', share_token: `eq.${token}`, enabled: 'eq.true', limit: '1' });
  const lookup = await fetch(`${base}/rest/v1/showcase_clients?${params}`, { headers });
  if (!lookup.ok) return json(503, { error: 'Collection unavailable' });
  const collection = (await lookup.json())[0];
  if (!collection) return json(404, { error: 'Collection unavailable' });
  if (action === 'get') return json(200, { content: collection.content, client_code: collection.client_code, client_name: collection.client_name });
  if (action !== 'event' || typeof session_id !== 'string' || !uuid.test(session_id) || !kinds.includes(kind) || typeof item !== 'string' || item.length > 200 || !Number.isInteger(amount) || amount < 0 || amount > 60) return json(400, { error: 'Invalid event' });
  const response = await fetch(`${base}/rest/v1/showcase_events`, { method: 'POST', headers: { ...headers, Prefer: 'return=minimal' }, body: JSON.stringify({ client_id: collection.id, session_id, kind, item, amount }) });
  return response.ok ? json(200, { ok: true }) : json(503, { error: 'Event could not be saved' });
});
