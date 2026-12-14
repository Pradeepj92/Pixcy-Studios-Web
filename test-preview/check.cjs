const fs=require('fs'),vm=require('vm'),assert=require('assert');
async function run(token, data) {
 const calls=[],listeners={},intervals=[]; let playerEvents;
 const fakeWindow={addEventListener(){},YT:{Player:class {constructor(frame,options){playerEvents=options.events} getDuration(){return 100} getCurrentTime(){return 75}}}};
 const main={innerHTML:'', querySelector:()=>({addEventListener(){},scrollBy(){},clientWidth:400}), addEventListener:(n,f)=>listeners[n]=f};
 const frame={src:''}; const book={querySelector:()=>({style:{},addEventListener(){},getContext(){return {}},textContent:''}),addEventListener(){},classList:{add(){},remove(){}}}; const modal={classList:{toggle(){}},querySelector:q=>q==='iframe'?frame:q==='h2'?modal.heading:q==='.hint'?modal.hint:q==='.close'?modal.closeButton:q==='.next-films'?modal.next:q==='.flipbook'?book:null, heading:{},hint:{},next:{innerHTML:''},closeButton:{addEventListener(){}},addEventListener(){},showModal(){this.open=true}};
 const actions={innerHTML:''};
 const document={head:{appendChild(){}},createElement:()=>({}),getElementById:()=>null,visibilityState:'visible',querySelector:q=>q==='#main'?main:q==='#actions'?actions:q==='#viewer'?modal:null,addEventListener(){}};
 const ctx=vm.createContext({document,location:{href:'https://example.com/showcase.html'+token},URL,crypto:{randomUUID:()=> '11111111-1111-4111-8111-111111111111'},setInterval(fn){intervals.push(fn);return intervals.length},clearInterval(){},window:fakeWindow,fetch:async(url,options)=>{const args=JSON.parse(options.body);calls.push({name:args.action==='get'?'get_showcase':'record_showcase_event',args});return {ok:true,json:async()=>({content:data})}},console});
 const mod=new vm.SourceTextModule(fs.readFileSync('showcase.js','utf8'),{context:ctx});
 const fake=new vm.SyntheticModule(['supabase'],function(){this.setExport('supabase',{rpc:async(name,args)=>{calls.push({name,args});return name==='get_showcase'?{data}:{data:null}}})},{context:ctx});
 await mod.link(()=>fake);await mod.evaluate();await new Promise(r=>setImmediate(r));
 return {calls,listeners,main,modal,frame,actions,intervals,get playerEvents(){return playerEvents}};
}
(async()=>{
 let x=await run('',{});assert.match(x.main.innerHTML,/not valid/);assert.equal(x.calls.length,0);
 x=await run('?c=11111111-1111-4111-8111-111111111111',null);assert.match(x.main.innerHTML,/unavailable/);
 const data={headline:'Stories <script>',videos:[{title:'Film one',url:'https://www.youtube.com/watch?v=abcdefghijk'}],pdfs:[{title:'Album one',url:'https://drive.google.com/file/d/example/view'}],instagram:'https://instagram.com/',reviews:'https://google.com/',whatsapp:'919999999999'};
 x=await run('?c=11111111-1111-4111-8111-111111111111',data);assert.match(x.main.innerHTML,/Stories &lt;script&gt;/);assert.match(x.main.innerHTML,/Film one/);assert.match(x.main.innerHTML,/Album one/);assert.match(x.actions.innerHTML,/Google Reviews/);assert(x.calls.some(c=>c.name==='record_showcase_event'&&c.args.kind==='visit'));
 x.listeners.click({target:{closest:(selector)=>selector==='[data-category]'?null:({hasAttribute:()=>true,dataset:{video:'0'}})}});assert.match(x.frame.src,/youtube-nocookie/);assert(x.calls.some(c=>c.args.kind==='video'));assert(x.modal.open);x.playerEvents.onStateChange({data:1});assert(x.calls.some(c=>c.args.kind==='video_play'));x.intervals[x.intervals.length-1]();assert(x.calls.some(c=>c.args.kind==='video_progress'&&c.args.item.includes('75%')));
 x.listeners.click({target:{closest:(selector)=>selector==='[data-category]'?null:({hasAttribute:()=>false,dataset:{pdf:'0'}})}});assert.equal(x.frame.src,'about:blank');assert.equal(x.frame.hidden,true);assert(x.calls.some(c=>c.args.kind==='pdf'));
 console.log('PASS: invalid links, unavailable collection, escaping, rendering, visit, video open, simulated YouTube play and 75% progress, PDF open, three social links.');
})().catch(e=>{console.error(e);process.exitCode=1});
