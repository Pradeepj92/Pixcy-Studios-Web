// Serve only pages referenced by an enabled collection's unlisted token.
const cors={'Access-Control-Allow-Origin':'*','Access-Control-Allow-Headers':'content-type','Access-Control-Allow-Methods':'GET, OPTIONS'};
Deno.serve(async req=>{
 if(req.method==='OPTIONS')return new Response(null,{headers:cors});
 if(req.method!=='GET')return new Response('Method not allowed',{status:405,headers:cors});
 const u=new URL(req.url),token=u.searchParams.get('token')||'',path=u.searchParams.get('path')||'';
 const uuid='[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}';
 if(!new RegExp(`^${uuid}$`,'i').test(token)||!new RegExp(`^${uuid}/${uuid}/[1-9][0-9]{0,2}\\.jpg$`,'i').test(path))return new Response('Invalid request',{status:400,headers:cors});
 const base=Deno.env.get('SUPABASE_URL'),key=Deno.env.get('SUPABASE_SERVICE_ROLE_KEY');if(!base||!key)return new Response('Unavailable',{status:503,headers:cors});
 const headers={apikey:key,Authorization:`Bearer ${key}`};
 const params=new URLSearchParams({select:'id,content',share_token:`eq.${token}`,enabled:'eq.true',limit:'1'});
 const lookup=await fetch(`${base}/rest/v1/showcase_clients?${params}`,{headers});if(!lookup.ok)return new Response('Unavailable',{status:503,headers:cors});
 const rows=await lookup.json(),item=rows[0];
 if(!item||!path.startsWith(item.id+'/')||!Array.isArray(item.content?.pdfs)||!item.content.pdfs.some((album:{pages?:string[]})=>Array.isArray(album.pages)&&album.pages.includes(path)))return new Response('Not found',{status:404,headers:cors});
 const file=await fetch(`${base}/storage/v1/object/authenticated/showcase-previews/${path}`,{headers});if(!file.ok||!file.body)return new Response('Not found',{status:404,headers:cors});
 return new Response(file.body,{headers:{...cors,'Content-Type':'image/jpeg','Cache-Control':'private, max-age=300','X-Content-Type-Options':'nosniff'}});
});
