import { supabase, dbGet } from './config.js';

const area = document.querySelector('#showcase-admin');
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
let presets = [], clients = [], current = null, mode = '';
const value = id => area.querySelector('#'+id).value.trim();
const fail = e => alert(e?.message || String(e));
const list = text => text.split('\n').map(x => x.trim()).filter(Boolean).map(line => { const [title,url,cover,category]=line.split('|').map(x=>x.trim()); return {title,url:url||title,cover:cover||'',category:category||''}; });
const lines = a => (a || []).map(x => `${x.title} | ${x.url}${x.cover || x.category ? ` | ${x.cover || ""}` : ""}${x.category ? ` | ${x.category}` : ""}`).join('\n');

async function load() {
  area.textContent = 'Loading collections…';
  const [p,c] = await Promise.all([supabase.from('showcase_presets').select('*').order('created_at'),supabase.from('showcase_clients').select('*').order('created_at',{ascending:false})]);
  if (p.error || c.error) { area.textContent = 'Showcase setup is not ready. Run showcase-setup.sql in Supabase first.'; return; }
  presets=p.data; clients=c.data; home();
}
function home() {
  area.innerHTML = `<h2>Client showcase</h2><p>Choose a preset to create a client link, or edit your saved collections.</p><h3>Presets</h3><div class="sc-list">${presets.map(p=>`<div><strong>${esc(p.name)}</strong><span><button data-action="new" data-id="${p.id}">Create client</button> <button data-action="preset" data-id="${p.id}">Edit</button> <button data-action="copy" data-id="${p.id}">Copy preset</button></span></div>`).join('')}</div><h3>Clients</h3><div class="sc-list">${clients.length ? clients.map(c=>`<div><strong>${esc(c.client_code)} · ${esc(c.client_name)}</strong><small>${esc(c.preset_name)} · ${c.enabled?'Active':'Disabled'}</small><span><button data-action="edit" data-id="${c.id}">Edit</button> <button data-action="activity" data-id="${c.id}">Activity</button> <button data-action="link" data-id="${c.id}">Copy link</button> <button data-action="toggle" data-id="${c.id}">${c.enabled?'Disable':'Enable'}</button></span></div>`).join(''):'<p>No clients yet. Choose a preset above.</p>'}</div><p class="sc-note">Links can be forwarded. Activity counts are estimates, not proof of identity.</p>`;
}
function editor(obj, type, isCopy=false) {
  current=obj; mode=type; const d=obj.content||{};
  area.innerHTML=`<button data-action="home">← Back</button><h2>${type==='client'?'Client collection':'Preset'}</h2><label>${type==='client'?'Client name':'Preset name'}<input id="sc-name" value="${esc(type==='client'?(obj.client_name||''):(isCopy?obj.name+' copy':obj.name))}"></label><label>Page headline<input id="sc-headline" value="${esc(d.headline||'The moments that stay.')}"></label><label>Cover photo URL <small>(optional)</small><input id="sc-cover" value="${esc(d.cover||'')}"></label><label>Videos <small>One per line: Title | video link | optional cover URL | optional category</small><textarea id="sc-videos" rows="6">${esc(lines(d.videos))}</textarea></label><label>PDF albums <small>One per line: Title | Google Drive PDF link | optional image URL (up to 3)</small><textarea id="sc-pdfs" rows="4">${esc(lines(d.pdfs))}</textarea></label><label>Instagram link<input id="sc-instagram" value="${esc(d.instagram||'')}"></label><label>Google Reviews link<input id="sc-reviews" value="${esc(d.reviews||'')}"></label><label>WhatsApp number <small>Include country code, e.g. 91</small><input id="sc-whatsapp" value="${esc(d.whatsapp||'')}"></label><button class="btn-save" data-action="save">Save ${type}</button><p id="sc-status"></p>`;
}
async function save() {
  const name=value('sc-name'), videos=list(value('sc-videos')), pdfs=list(value('sc-pdfs'));
  if(!name) throw Error('Please enter a name.');
  if(pdfs.length>3) throw Error('Please add up to three PDFs.');
  const drive = u => { try { const x=new URL(u); return x.protocol==='https:' && x.hostname==='drive.google.com' && (/\/file\/d\/[\w-]+/.test(x.pathname) || (x.pathname==='/open' && /^[\w-]+$/.test(x.searchParams.get('id')||''))); } catch { return false; } };
  const yt = u => { try { const x=new URL(u); return x.protocol==='https:' && (x.hostname==='youtu.be' || x.hostname==='youtube.com' || x.hostname==='www.youtube.com'); } catch {return false;} };
  if(videos.some(x=>!drive(x.url)&&!yt(x.url)) || pdfs.some(x=>!drive(x.url))) throw Error('Use valid YouTube or Google Drive file links. PDFs must be Google Drive links.');
  const content={headline:value('sc-headline'),cover:value('sc-cover'),videos,pdfs,instagram:value('sc-instagram'),reviews:value('sc-reviews'),whatsapp:value('sc-whatsapp').replace(/\D/g,'')};
  const table=mode==='client'?'showcase_clients':'showcase_presets';
  const row=mode==='client'?{client_name:name,preset_name:current.preset_name,content}:{name,content};
  const result=current.id ? await supabase.from(table).update(row).eq('id',current.id) : await supabase.from(table).insert(row);
  if(result.error) throw result.error; await load();
}
async function activity(c) {
 const {data,error}=await supabase.from('showcase_events').select('kind,item,amount,created_at,session_id').eq('client_id',c.id).order('created_at',{ascending:false}).limit(10000);
 if(error) throw error;
 const visits=data.filter(e=>e.kind==='visit'), seconds=data.filter(e=>e.kind==='time').reduce((n,e)=>n+e.amount,0);
 const counts=kind=>Object.entries(data.filter(e=>e.kind===kind).reduce((o,e)=>(o[e.item]=(o[e.item]||0)+1,o),{})).map(([name,n])=>`<li>${esc(name)}: ${n}</li>`).join('')||'<li>None yet</li>';
 area.innerHTML=`<button data-action="home">← Back</button><h2>${esc(c.client_code)} · ${esc(c.client_name)}</h2><p>Link opens: <strong>${visits.length}</strong><br>Last visit: ${visits[0]?esc(new Date(visits[0].created_at).toLocaleString()):'Not opened yet'}<br>Approximate visible time: ${Math.floor(seconds/60)} min ${seconds%60} sec</p><h3>Videos opened</h3><ul>${counts('video')}</ul><h3>YouTube plays</h3><ul>${counts('video_play')}</ul><h3>YouTube progress</h3><ul>${counts('video_progress')}</ul><h3>PDFs opened</h3><ul>${counts('pdf')}</ul><p class="sc-note">Video opens do not guarantee playback. YouTube progress is approximate; Drive playback progress is unavailable. Activity is approximate and can include people a link is forwarded to. Showing up to the latest 10,000 events.</p>`;
}
area.addEventListener('click',async e=>{const b=e.target.closest('[data-action]');if(!b)return;try {const id=b.dataset.id, p=presets.find(x=>x.id===id), c=clients.find(x=>x.id===id);switch(b.dataset.action){
 case 'home':home();break;case 'new':{const contact=await dbGet('contact')||{};editor({preset_name:p.name,content:{instagram:contact.instagram||'',whatsapp:contact.whatsapp||'',...p.content}},'client');break;}
 case 'preset':editor(p,'preset');break;case 'copy':editor({...p,id:null},'preset',true);break;case 'edit':editor(c,'client');break;case 'save':await save();break;
 case 'link':await navigator.clipboard.writeText(new URL('showcase.html?c='+c.share_token,location.href).href);alert('Client link copied.');break;
 case 'toggle':{const r=await supabase.from('showcase_clients').update({enabled:!c.enabled}).eq('id',c.id);if(r.error)throw r.error;await load();break;}
 case 'activity':await activity(c);break;
 }}catch(err){fail(err);}});
document.querySelector('[data-tab="showcase"]').addEventListener('click',load);
