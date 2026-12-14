// Public, read-only PDF proxy for files explicitly listed in an enabled showcase.
const cors = {'Access-Control-Allow-Origin':'*','Access-Control-Allow-Headers':'authorization, x-client-info, apikey, content-type, range','Access-Control-Allow-Methods':'GET, OPTIONS'};
Deno.serve(async req => {
  if (req.method === 'OPTIONS') return new Response(null,{headers:cors});
  if (req.method !== 'GET') return new Response('Method not allowed',{status:405,headers:cors});
  const u=new URL(req.url), token=u.searchParams.get('token')||'', id=u.searchParams.get('id')||'';
  if (!/^[0-9a-f-]{36}$/i.test(token) || !/^[\w-]{10,150}$/.test(id)) return new Response('Invalid request',{status:400,headers:cors});
  const base=Deno.env.get('SUPABASE_URL'), key=Deno.env.get('SUPABASE_SERVICE_ROLE_KEY');
  if (!base || !key) return new Response('Not configured',{status:503,headers:cors});
  const params=new URLSearchParams({select:'content',share_token:`eq.${token}`,enabled:'eq.true',limit:'1'});
  const lookup=await fetch(`${base}/rest/v1/showcase_clients?${params}`,{headers:{apikey:key,Authorization:`Bearer ${key}`}});
  if(!lookup.ok) return new Response('Collection unavailable',{status:404,headers:cors});
  const rows=await lookup.json(),content=rows[0]?.content;
  const allowed=Array.isArray(content?.pdfs)&&content.pdfs.some((pdf:{url?:string})=>{try{const x=new URL(pdf.url||'');return x.hostname==='drive.google.com'&&(x.pathname.match(/\/file\/d\/([\w-]+)/)?.[1]||x.searchParams.get('id'))===id;}catch{return false;}});
  if(!allowed) return new Response('Album unavailable',{status:404,headers:cors});
  const range=req.headers.get('range');if(range&&!/^bytes=\d+-\d*$/.test(range))return new Response('Invalid range',{status:416,headers:cors});
  const response=await fetch(`https://drive.google.com/uc?export=download&id=${encodeURIComponent(id)}`,{redirect:'follow',headers:range?{Range:range}:{},signal:AbortSignal.timeout(120000)});
  const length=Number(response.headers.get('content-length')||0), totalSize=Number((response.headers.get('content-range')||'').match(/\/(\d+)$/)?.[1]||length), limit=100_000_000;
  if(!response.ok || !response.body) return new Response('Drive file could not be fetched. Check sharing permissions.',{status:422,headers:cors});
  if(totalSize>limit){await response.body.cancel();return new Response('PDF exceeds 100 MB',{status:413,headers:cors});}
  const reader=response.body.getReader();let first:Uint8Array;try{const result=await reader.read();if(result.done||!result.value){return new Response('Empty file',{status:422,headers:cors});}first=result.value;}catch{return new Response('Drive file could not be read',{status:422,headers:cors});}
  const startsAtZero=!range||range.startsWith('bytes=0-')||response.status===200;
  if(startsAtZero && (first.length<5 || new TextDecoder().decode(first.slice(0,5))!=='%PDF-')){await reader.cancel();return new Response('Drive did not provide a PDF. Check file sharing.',{status:422,headers:cors});}
  if(u.searchParams.get('check')==='1'){const beginning=new TextDecoder('latin1').decode(first.slice(0,2048));await reader.cancel();return new Response(JSON.stringify({ok:true,size:totalSize||null,status:response.status,range:response.headers.get('content-range'),linearized:beginning.includes('/Linearized')}),{headers:{...cors,'Content-Type':'application/json','Cache-Control':'no-store'}});}
  let total=first.byteLength, sentFirst=false;
  const stream=new ReadableStream({async pull(controller){if(!sentFirst){sentFirst=true;controller.enqueue(first);return;}const {done,value}=await reader.read();if(done){controller.close();return;}total+=value.byteLength;if(total>limit){await reader.cancel();controller.error(new Error('PDF exceeds 100 MB'));return;}controller.enqueue(value);},cancel(){return reader.cancel();}});
  const headers=new Headers({...cors,'Content-Type':'application/pdf','Cache-Control':'private, max-age=300','X-Content-Type-Options':'nosniff','Access-Control-Expose-Headers':'Accept-Ranges, Content-Length, Content-Range'});
  for(const name of ['content-length','content-range','accept-ranges']){const value=response.headers.get(name);if(value)headers.set(name,value);}
  return new Response(stream,{status:response.status,headers});
});
