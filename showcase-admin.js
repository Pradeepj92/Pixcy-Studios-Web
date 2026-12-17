import { supabase, dbGet } from './config.js?v=admin-route-1';

const area = document.querySelector('#showcase-admin');
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
let presets = [], clients = [], current = null, mode = '', sharedPreset = null, saveBusy = false;
const sharedName='__showcase_shared__';
const presetContent=p=>({...p.content,...(sharedPreset?.content||{}),videos:p.content?.videos||[]});
const value = id => area.querySelector('#'+id).value.trim();
const fail = e => alert(e?.message || String(e));
const list = text => text.split('\n').map(x => x.trim()).filter(Boolean).map(line => { const [title,url,cover,category]=line.split('|').map(x=>x.trim()); return {title,url:url||title,cover:cover||'',category:category||''}; });
const lines = a => (a || []).map(x => `${x.title} | ${x.url}${x.cover || x.category ? ` | ${x.cover || ""}` : ""}${x.category ? ` | ${x.category}` : ""}`).join('\n');

function mediaRow(kind, item={}) {return `<div class="sc-media-row" data-kind="${kind}" data-original="${esc(item.url||'')}" data-pages="${esc(encodeURIComponent(JSON.stringify(item.pages||[])))}"><label>Title<input class="sc-title" value="${esc(item.title||'')}" placeholder="e.g. Wedding highlights"></label><label>${kind==='pdf'?'Google Drive PDF link':'YouTube or Google Drive video link'}<input class="sc-url" value="${esc(item.url||'')}" placeholder="Paste link here"></label><label>Cover image link <small>Optional</small><input class="sc-cover" value="${esc(item.cover||'')}" placeholder="Optional image link"></label>${kind!=='pdf'?'<label>Or upload a thumbnail<input class="sc-cover-file" type="file" accept="image/jpeg,image/png,image/webp"><small class="sc-cover-status">Automatic thumbnail used when empty.</small></label>':''}${kind!=='pdf'?`<label>Category <small>Optional</small><input class="sc-category" value="${esc(item.category||'')}" placeholder="e.g. Wedding"></label>`:''}<button type="button" data-action="remove-media">Remove</button></div>`;}
function mediaValues(kind){return [...area.querySelectorAll(`.sc-media-row[data-kind="${kind}"]`)].map(row=>{const url=row.querySelector('.sc-url').value.trim();return {title:row.querySelector('.sc-title').value.trim(),url,cover:row.querySelector('.sc-cover').value.trim(),category:row.querySelector('.sc-category')?.value.trim()||'',pages:url===row.dataset.original?JSON.parse(decodeURIComponent(row.dataset.pages||'%5B%5D')):[]}}).filter(x=>x.title||x.url||x.cover||x.category);}
async function load() {
  area.textContent = 'Loading collections.';
  const [p,c] = await Promise.all([supabase.from('showcase_presets').select('*').order('created_at'),supabase.from('showcase_clients').select('*').order('created_at',{ascending:false})]);
  if (p.error || c.error) { area.textContent = 'Showcase setup is not ready. Run showcase-setup.sql in Supabase first.'; return; }
  sharedPreset=p.data.find(x=>x.name===sharedName)||null; presets=p.data.filter(x=>x.name!==sharedName); clients=c.data; home();
}
function home() {
  area.innerHTML = `<h2>Client showcase</h2><p>Choose a preset to create a client link, or edit your saved collections.</p><h3>Presets</h3><div class="sc-list">${presets.map(p=>`<div><strong>${esc(p.name)}</strong><span><button data-action="new" data-id="${p.id}">Create client</button> <button data-action="preset" data-id="${p.id}">Edit</button> <button data-action="copy" data-id="${p.id}">Copy preset</button></span></div>`).join('')}</div><h3>Clients</h3><div class="sc-list">${clients.length ? clients.map(c=>`<div><strong>${esc(c.client_code)} � ${esc(c.client_name)}</strong><small>${esc(c.preset_name)} � ${c.enabled?'Active':'Disabled'}</small><span><button data-action="edit" data-id="${c.id}">Edit</button> <button data-action="prepare" data-id="${c.id}">Prepare albums</button> <button data-action="activity" data-id="${c.id}">Activity</button> <button data-action="link" data-id="${c.id}">Copy link</button> <button data-action="toggle" data-id="${c.id}">${c.enabled?'Disable':'Enable'}</button></span></div>`).join(''):'<p>No clients yet. Choose a preset above.</p>'}</div><p class="sc-note">Links can be forwarded. Activity counts are estimates, not proof of identity.</p>`;
}
function editor(obj, type, isCopy=false) {
  current=obj; mode=type; const d=type==='preset'?presetContent(obj):(obj.content||{});
  area.innerHTML=`<button data-action="home"> Back</button><h2>${type==='client'?'Client collection':'Preset'}</h2><label>${type==='client'?'Client name':'Preset name'}<input id="sc-name" value="${esc(type==='client'?(obj.client_name||''):(isCopy?obj.name+' copy':obj.name))}"></label><label>Page headline<input id="sc-headline" value="${esc(d.headline||'The moments that stay.')}"></label><label>Cover photo URL <small>(optional)</small><input id="sc-cover" value="${esc(d.cover||'')}"></label><h3>Videos</h3><p>${type==='preset'?'Videos are specific to this preset. All other fields below are shared by every preset.':'Add YouTube or Google Drive video links.'}</p><div id="sc-video-rows">${(d.videos||[]).map(v=>mediaRow('video',v)).join('')}</div><button type="button" data-action="add-video">+ Add film</button><h3>Reels</h3><p>Add vertical reels using YouTube or Google Drive video links.</p><div id="sc-reel-rows">${(d.reels||[]).map(v=>mediaRow('reel',v)).join('')}</div><button type="button" data-action="add-reel">+ Add reel</button><h3>PDF albums</h3><p>Add up to three Google Drive PDF links. PDFs are prepared automatically when you save a client; keep this page open until preparation finishes.</p><div id="sc-pdf-rows">${(d.pdfs||[]).map(v=>mediaRow('pdf',v)).join('')}</div><button type="button" data-action="add-pdf">+ Add album</button><label>Instagram link<input id="sc-instagram" value="${esc(d.instagram||'')}"></label><label>Google Reviews link<input id="sc-reviews" value="${esc(d.reviews||'')}"></label><label>WhatsApp number <small>Include country code, e.g. 91</small><input id="sc-whatsapp" value="${esc(d.whatsapp||'')}"></label><button class="btn-save" data-action="save">Save ${type}</button><p id="sc-status"></p>`;
}

let thumbnailProcessing=0;
area.addEventListener('change',async e=>{
 const input=e.target;if(!input.matches('.sc-cover-file')||!input.files?.length)return;
 const row=input.closest('.sc-media-row'),status=row.querySelector('.sc-cover-status'),file=input.files[0];
 if(!['image/jpeg','image/png','image/webp'].includes(file.type)||file.size>10*1024*1024){status.textContent='Choose a JPG, PNG or WebP image under 10 MB.';input.value='';return;}
 thumbnailProcessing++;status.textContent='Preparing thumbnail.';let url;
 try{url=URL.createObjectURL(file);const image=new Image();await new Promise((resolve,reject)=>{image.onload=resolve;image.onerror=reject;image.src=url});
 const scale=Math.min(1,600/Math.max(image.width,image.height)),canvas=document.createElement('canvas');canvas.width=Math.max(1,Math.round(image.width*scale));canvas.height=Math.max(1,Math.round(image.height*scale));canvas.getContext('2d').drawImage(image,0,0,canvas.width,canvas.height);
 let result=canvas.toDataURL('image/jpeg',.72);if(result.length>240000)result=canvas.toDataURL('image/jpeg',.5);if(result.length>240000)throw Error('Image too large');row.querySelector('.sc-cover').value=result;status.textContent='Thumbnail ready. Save to apply it.';
 }catch{status.textContent='Could not prepare this image. Please try another.';}finally{if(url)URL.revokeObjectURL(url);thumbnailProcessing--;}
});
async function save() {
  if(thumbnailProcessing) throw Error('Please wait for the thumbnail to finish preparing.');
  const name=value('sc-name'), videos=mediaValues('video'), reels=mediaValues('reel'), pdfs=mediaValues('pdf');
  if(!name) throw Error('Please enter a name.');
  if([...videos,...reels,...pdfs].some(x=>!x.title||!x.url)) throw Error('Each video and album needs a title and a link.');
  if(pdfs.length>3) throw Error('Please add up to three PDFs.');
  const drive = u => { try { const x=new URL(u); return x.protocol==='https:' && x.hostname==='drive.google.com' && (/\/file\/d\/[\w-]+/.test(x.pathname) || (x.pathname==='/open' && /^[\w-]+$/.test(x.searchParams.get('id')||''))); } catch { return false; } };
  const yt = u => { try { const x=new URL(u); return x.protocol==='https:' && (x.hostname==='youtu.be' || x.hostname==='youtube.com' || x.hostname==='www.youtube.com'); } catch {return false;} };
  if([...videos,...reels].some(x=>!drive(x.url)&&!yt(x.url)) || pdfs.some(x=>!drive(x.url))) throw Error('Use valid YouTube or Google Drive file links. PDFs must be Google Drive links.');
  const content={...(current.content||{}),headline:value('sc-headline'),cover:value('sc-cover'),videos,reels,pdfs,instagram:value('sc-instagram'),reviews:value('sc-reviews'),whatsapp:value('sc-whatsapp').replace(/\D/g,'')};
  if(mode==='preset'){
    if(!sharedPreset) throw Error('Shared showcase settings are unavailable. Refresh the page and try again.');
    const {videos:ignored,...shared}=content;
    const sharedResult=await supabase.from('showcase_presets').update({content:shared}).eq('id',sharedPreset.id);
    if(sharedResult.error) throw sharedResult.error;
  }
  const table=mode==='client'?'showcase_clients':'showcase_presets';
  const row=mode==='client'?{client_name:name,preset_name:current.preset_name,content}:{name,content};
  let query=current.id ? supabase.from(table).update(row).eq('id',current.id) : supabase.from(table).insert(row);
  const result=mode==='client'?await query.select('*').single():await query;
  if(result.error) throw result.error;
  if(mode==='client') current=result.data;
  if(mode==='client' && pdfs.some(p=>!p.pages?.length)) { try { await prepareAlbums(result.data); } catch(e) { await load(); alert('Collection saved, but album preparation did not finish: '+(e?.message||String(e))); } return; }
  await load();
}
async function prepareAlbums(c){
 const {data:sessionData}=await supabase.auth.getSession();const access=sessionData?.session?.access_token;if(!access)throw Error('Please sign in again.');
 const {data:fresh,error}=await supabase.from('showcase_clients').select('*').eq('id',c.id).single();if(error)throw error;
 if(!fresh.enabled)throw Error('Enable this client link before preparing albums.');
 const albums=fresh.content?.pdfs||[];if(!albums.length)throw Error('Add an album to this client first.');
 const pdfjs=await import('https://cdnjs.cloudflare.com/ajax/libs/pdf.js/4.10.38/pdf.min.mjs');pdfjs.GlobalWorkerOptions.workerSrc='https://cdnjs.cloudflare.com/ajax/libs/pdf.js/4.10.38/pdf.worker.min.mjs';
 const status=document.createElement('p');status.className='sc-progress';area.prepend(status);
 const api=async(action,batch,page,blob)=>{const q=new URLSearchParams({action,client:fresh.id,batch});if(page)q.set('page',String(page));const response=await fetch(`${supabase.supabaseUrl}/functions/v1/showcase-prepare?${q}`,{method:'POST',headers:{Authorization:`Bearer ${access}`,apikey:supabase.supabaseKey,'Content-Type':blob?'image/jpeg':'application/json'},body:blob||'{}'});const result=await response.json().catch(()=>({}));if(!response.ok)throw Error(result.error||'Could not prepare the album.');return result;};
 for(let i=0;i<albums.length;i++){
  const album=albums[i];if(album.pages?.length)continue;const match=album.url.match(/\/file\/d\/([\w-]+)/)||album.url.match(/[?&]id=([\w-]+)/);if(!match)throw Error('Invalid Drive album link.');
  const batch=crypto.randomUUID();status.textContent=`Preparing album ${i+1} of ${albums.length}.`;await api('init',batch);
  const source=`${supabase.supabaseUrl}/functions/v1/showcase-pdf?token=${encodeURIComponent(fresh.share_token)}&id=${encodeURIComponent(match[1])}`;
  const doc=await pdfjs.getDocument({url:source,disableRange:true}).promise;if(doc.numPages>500){await doc.destroy();throw Error('Albums can have at most 500 pages.');}
  const pages=[];
  try{for(let n=1;n<=doc.numPages;n++){
    status.textContent=`Preparing ${album.title}: page ${n} of ${doc.numPages}. Keep this page open.`;
    const page=await doc.getPage(n),v0=page.getViewport({scale:1}),v=page.getViewport({scale:Math.min(2,1400/v0.width)}),canvas=document.createElement('canvas');canvas.width=v.width;canvas.height=v.height;
    await page.render({canvasContext:canvas.getContext('2d'),viewport:v}).promise;
    const blob=await new Promise(resolve=>canvas.toBlob(resolve,'image/jpeg',.78));canvas.width=0;canvas.height=0;if(!blob)throw Error('Could not render album page.');
    const saved=await api('upload',batch,n,blob);pages.push(saved.path);
  }}finally{await doc.destroy();}
  const updated={...fresh.content,pdfs:albums.map((p,j)=>j===i?{...p,pages}:p)};
  const saved=await supabase.from('showcase_clients').update({content:updated}).eq('id',fresh.id).eq('content',JSON.stringify(fresh.content)).select('id');
  if(saved.error||!saved.data?.length)throw Error('Client changed during preparation. Refresh and try again.');fresh.content=updated;albums[i]=updated.pdfs[i];
 }
 status.textContent='Albums prepared.';await load();
}
async function activity(c) {
 const {data,error}=await supabase.from('showcase_events').select('kind,item,amount,created_at,session_id').eq('client_id',c.id).order('created_at',{ascending:false}).limit(10000);
 if(error) throw error;
 const visits=data.filter(e=>e.kind==='visit'), seconds=data.filter(e=>e.kind==='time').reduce((n,e)=>n+e.amount,0);
 const counts=kind=>Object.entries(data.filter(e=>e.kind===kind).reduce((o,e)=>(o[e.item]=(o[e.item]||0)+1,o),{})).map(([name,n])=>`<li>${esc(name)}: ${n}</li>`).join('')||'<li>None yet</li>';
 area.innerHTML=`<button data-action="home"> Back</button><h2>${esc(c.client_code)} � ${esc(c.client_name)}</h2><p>Link opens: <strong>${visits.length}</strong><br>Last visit: ${visits[0]?esc(new Date(visits[0].created_at).toLocaleString()):'Not opened yet'}<br>Approximate visible time: ${Math.floor(seconds/60)} min ${seconds%60} sec</p><h3>Videos opened</h3><ul>${counts('video')}</ul><h3>YouTube plays</h3><ul>${counts('video_play')}</ul><h3>YouTube progress</h3><ul>${counts('video_progress')}</ul><h3>PDFs opened</h3><ul>${counts('pdf')}</ul><p class="sc-note">Video opens do not guarantee playback. YouTube progress is approximate; Drive playback progress is unavailable. Activity is approximate and can include people a link is forwarded to. Showing up to the latest 10,000 events.</p>`;
}
area.addEventListener('click',async e=>{const b=e.target.closest('[data-action]');if(!b)return;try {const id=b.dataset.id, p=presets.find(x=>x.id===id), c=clients.find(x=>x.id===id);switch(b.dataset.action){
 case 'home':home();break;case 'add-reel':area.querySelector('#sc-reel-rows').insertAdjacentHTML('beforeend',mediaRow('reel'));break;case 'add-video':area.querySelector('#sc-video-rows').insertAdjacentHTML('beforeend',mediaRow('video'));break;case 'add-pdf':if(area.querySelectorAll('.sc-media-row[data-kind=pdf]').length>=3)throw Error('You can add up to three albums.');area.querySelector('#sc-pdf-rows').insertAdjacentHTML('beforeend',mediaRow('pdf'));break;case 'remove-media':b.closest('.sc-media-row').remove();break;case 'new':{const contact=await dbGet('contact')||{};editor({preset_name:p.name,content:{instagram:contact.instagram||'',whatsapp:contact.whatsapp||'',...presetContent(p)}},'client');break;}
 case 'preset':editor(p,'preset');break;case 'copy':editor({...p,id:null},'preset',true);break;case 'edit':editor(c,'client');break;case 'save':{if(saveBusy)return;saveBusy=true;b.disabled=true;const original=b.textContent;b.textContent='Saving.';const status=area.querySelector('#sc-status');if(status)status.textContent='Saving. If albums need preparation, please keep this page open.';try{await save();}finally{saveBusy=false;b.disabled=false;b.textContent=original;if(status)status.textContent='';}break;}
 case 'link':await navigator.clipboard.writeText(new URL('showcase.html?c='+c.share_token,location.href).href);alert('Client link copied.');break;
 case 'toggle':{const r=await supabase.from('showcase_clients').update({enabled:!c.enabled}).eq('id',c.id);if(r.error)throw r.error;await load();break;}
 case 'prepare':b.disabled=true;try{await prepareAlbums(c)}finally{b.disabled=false}break;case 'activity':await activity(c);break;
 }}catch(err){fail(err);}});
document.querySelector('[data-tab="showcase"]').addEventListener('click',load);

