// Authenticated admin-only page-image preparation.
const cors={'Access-Control-Allow-Origin':'*','Access-Control-Allow-Headers':'authorization, apikey, content-type','Access-Control-Allow-Methods':'POST, OPTIONS'};
const reply=(status:number,body:unknown)=>new Response(JSON.stringify(body),{status,headers:{...cors,'Content-Type':'application/json','Cache-Control':'no-store'}});
Deno.serve(async req=>{
 if(req.method==='OPTIONS')return new Response(null,{headers:cors});
 if(req.method!=='POST')return reply(405,{error:'Method not allowed'});
 const base=Deno.env.get('SUPABASE_URL'),service=Deno.env.get('SUPABASE_SERVICE_ROLE_KEY'),anon=Deno.env.get('SUPABASE_ANON_KEY'),auth=req.headers.get('authorization');
 if(!base||!service||!anon||!auth)return reply(401,{error:'Sign in as admin'});
 const check=await fetch(`${base}/rest/v1/rpc/is_admin`,{method:'POST',headers:{apikey:anon,Authorization:auth,'Content-Type':'application/json'},body:'{}'});
 if(!check.ok||await check.json()!==true)return reply(403,{error:'Admin access required'});
 const u=new URL(req.url),action=u.searchParams.get('action'),client=u.searchParams.get('client')||'',batch=u.searchParams.get('batch')||'',page=Number(u.searchParams.get('page'));
 const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
 if(!uuid.test(client)||!uuid.test(batch))return reply(400,{error:'Invalid request'});
 const adminHeaders={apikey:service,Authorization:`Bearer ${service}`,'Content-Type':'application/json'};
 const lookup=await fetch(`${base}/rest/v1/showcase_clients?id=eq.${client}&select=id&limit=1`,{headers:adminHeaders});
 if(!lookup.ok||(await lookup.json()).length!==1)return reply(404,{error:'Client unavailable'});
 const bucketUrl=`${base}/storage/v1/bucket/showcase-previews`;
 if(action==='init'){
   const existing=await fetch(bucketUrl,{headers:adminHeaders});
   if(existing.status===404||existing.status===400){const created=await fetch(`${base}/storage/v1/bucket`,{method:'POST',headers:adminHeaders,body:JSON.stringify({id:'showcase-previews',name:'showcase-previews',public:false,file_size_limit:2000000,allowed_mime_types:['image/jpeg']})});if(!created.ok)return reply(503,{error:'Could not create private album storage'});}
   else if(!existing.ok)return reply(503,{error:'Album storage unavailable'});
   else {const bucket=await existing.json();if(bucket.public!==false)return reply(503,{error:'Album storage must be private'});}
   return reply(200,{ok:true});
 }
 if(action!=='upload'||!Number.isInteger(page)||page<1||page>500||!req.headers.get('content-type')?.startsWith('image/jpeg'))return reply(400,{error:'Invalid image'});
 const bytes=await req.arrayBuffer();if(bytes.byteLength<4||bytes.byteLength>2000000)return reply(413,{error:'Image too large'});
 const magic=new Uint8Array(bytes);if(magic[0]!==0xff||magic[1]!==0xd8)return reply(400,{error:'Invalid JPEG'});
 const path=`${client}/${batch}/${page}.jpg`;
 const upload=await fetch(`${base}/storage/v1/object/showcase-previews/${path}`,{method:'POST',headers:{apikey:service,Authorization:`Bearer ${service}`,'Content-Type':'image/jpeg','x-upsert':'false'},body:bytes});
 return upload.ok?reply(200,{path}):reply(503,{error:'Could not save album page'});
});
