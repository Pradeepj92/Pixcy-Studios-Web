// Public, read-only PDF proxy for files explicitly listed in an enabled showcase.
const cors = {'Access-Control-Allow-Origin':'*','Access-Control-Allow-Headers':'authorization, x-client-info, apikey, content-type','Access-Control-Allow-Methods':'GET, OPTIONS'};
Deno.serve(async req => {
  if (req.method === 'OPTIONS') return new Response(null,{headers:cors});
  if (req.method !== 'GET') return new Response('Method not allowed',{status:405,headers:cors});
  const u=new URL(req.url), token=u.searchParams.get('token')||'', id=u.searchParams.get('id')||'';
  if (!/^[0-9a-f-]{36}$/i.test(token) || !/^[\w-]{10,150}$/.test(id)) return new Response('Invalid request',{status:400,headers:cors});
  const base=Deno.env.get('SUPABASE_URL'), key=Deno.env.get('SUPABASE_ANON_KEY');
  if (!base || !key) return new Response('Not configured',{status:503,headers:cors});
  const lookup=await fetch(`${base}/rest/v1/rpc/get_showcase`,{method:'POST',headers:{apikey:key,Authorization:`Bearer ${key}`,'Content-Type':'application/json'},body:JSON.stringify({token})});
  if(!lookup.ok) return new Response('Collection unavailable',{status:404,headers:cors});
  const content=await lookup.json();
  const allowed=Array.isArray(content?.pdfs)&&content.pdfs.some((pdf:{url?:string})=>{try{const x=new URL(pdf.url||'');return x.hostname==='drive.google.com'&&(x.pathname.match(/\/file\/d\/([\w-]+)/)?.[1]||x.searchParams.get('id'))===id;}catch{return false;}});
  if(!allowed) return new Response('Album unavailable',{status:404,headers:cors});
  const response=await fetch(`https://drive.google.com/uc?export=download&id=${encodeURIComponent(id)}`,{redirect:'follow',signal:AbortSignal.timeout(15000)});
  const length=Number(response.headers.get('content-length')||0);
  if(!response.ok || !response.headers.get('content-type')?.toLowerCase().includes('application/pdf')) return new Response('Drive did not provide a public PDF. Check link sharing and file size.',{status:422,headers:cors});
  if(length>20000000) return new Response('PDF exceeds 20 MB',{status:413,headers:cors});
  if(!response.body) return new Response('Empty PDF',{status:422,headers:cors});
  let total=0; const reader=response.body.getReader();
  const stream=new ReadableStream({async pull(controller){const {done,value}=await reader.read();if(done){controller.close();return;}total+=value.byteLength;if(total>20000000){await reader.cancel();controller.error(new Error('PDF exceeds 20 MB'));return;}controller.enqueue(value);},cancel(){return reader.cancel();}});
  return new Response(stream,{headers:{...cors,'Content-Type':'application/pdf','Cache-Control':'private, max-age=300','X-Content-Type-Options':'nosniff'}});
});
