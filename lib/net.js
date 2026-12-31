// ربط الجوالات ببعض خارج Claude.
// كل لعبة لها رمز سري داخل الباركود. الرسائل تتشفر به قبل ما تطلع من الجوال،
// وتمر عبر خادمين عامين معًا، فإذا تعطل واحد كمّل الثاني.
{
const BROKERS=[['wss://broker.emqx.io:8084/mqtt'],['wss://public.cloud.shiftr.io:443/mqtt','public','public']];
const game=document.currentScript.dataset.game,store=(s,k,v)=>{try{return v===undefined?s.getItem(k):s.setItem(k,v)}catch{return null}};
const fresh=()=>[...crypto.getRandomValues(new Uint8Array(12))].map(b=>'abcdefghjkmnpqrstuvwxyz23456789'[b%31]).join('');
const inHash=(location.hash.match(/(?:^#|\.)([a-z0-9]{12})$/)||[])[1];
// المقدم: غرفة جهازه، وتتبدل لحالها إذا مر 3 ساعات بدون لعب. اللاعب: الغرفة اللي في الباركود
let code=inHash;
if(!code){const at=+store(localStorage,'room2-at-'+game)||0;code=store(localStorage,'room2-'+game);
  if(!code||Date.now()-at>108e5){code=fresh();store(localStorage,'room2-'+game,code)}
  const beat=()=>store(localStorage,'room2-at-'+game,String(Date.now()));beat();setInterval(beat,60000)}
document.addEventListener('click',e=>{if(e.target.closest('[data-newroom]')){store(localStorage,'room2-'+game,fresh());location.hash='';location.reload()}});

/* الرمز السري: يفتح اللعبة للمقدم، ويفك تشفير بنك الأسئلة. اللاعب بالباركود ما يحتاجه */
const LOCK={"salt": "6STSEv3arIYY9RI5gc12OQ==", "n": 600000, "ok": "NiZskGJR6rszl5lx3Mqh9CU+XVZ+AjN4Y5YRjc4l"};
const b64=t=>Uint8Array.from(atob(t),c=>c.charCodeAt(0)),unlock=async(k,t)=>{const d=b64(t);return new TextDecoder().decode(await crypto.subtle.decrypt({name:'AES-GCM',iv:d.slice(0,12)},k,d.slice(12)))};
const raw=b=>crypto.subtle.importKey('raw',b,'AES-GCM',false,['decrypt']);
async function fromCode(t){const d=t.replace(/[٠-٩]/g,c=>'٠١٢٣٤٥٦٧٨٩'.indexOf(c)).replace(/[^0-9]/g,'');
  const m=await crypto.subtle.importKey('raw',new TextEncoder().encode(d),'PBKDF2',false,['deriveBits']);
  return new Uint8Array(await crypto.subtle.deriveBits({name:'PBKDF2',hash:'SHA-256',salt:b64(LOCK.salt),iterations:LOCK.n},m,256))}
async function tryKey(bits){try{const k=await raw(bits);return await unlock(k,LOCK.ok)==='ok'?k:null}catch{return null}}
async function begin(k){
  const bank=document.getElementById('bank');if(bank)bank.textContent=k?await unlock(k,bank.dataset.enc):'#ا';
  if(!k)document.documentElement.classList.add('guest');
  const s=document.createElement('script');s.textContent=document.getElementById('game').textContent;document.body.append(s);
}
function ask(){
  const d=document.createElement('div');d.id='gate';
  d.innerHTML='<form><h2>اللعبة مقفلة</h2><p>اكتب الرمز السري عشان تفتح لعبة. وإذا أنت لاعب، صوّر باركود المقدم وتدخل على طول.</p><label for="gc">الرمز السري<input id="gc" inputmode="numeric" autocomplete="off" required></label><button>افتح</button><p id="gs" role="status"></p></form>';
  document.body.append(d);const f=d.firstChild,b=f.querySelector('button'),say=d.querySelector('#gs');
  f.onsubmit=async e=>{e.preventDefault();b.disabled=true;say.textContent='لحظة';const bits=await fromCode(d.querySelector('#gc').value),k=await tryKey(bits);b.disabled=false;
    if(!k){say.textContent='الرمز غلط. اطلبه من راشد.';return}
    store(localStorage,'rg-key',btoa(String.fromCharCode(...bits)));d.remove();begin(k)};
}
document.addEventListener('DOMContentLoaded',async()=>{
  const st=store(localStorage,'rg-key');let k=null;if(st)try{k=await tryKey(b64(st))}catch{}
  if(k||inHash)begin(k);else ask();
});

/* الباركود */
const qr=link=>{const q=qrcode(0,'M');q.addData(link);q.make();const n=q.getModuleCount();let d='';for(let r=0;r<n;r++)for(let c=0;c<n;c++)if(q.isDark(r,c))d+=`M${c+4} ${r+4}h1v1h-1z`;
  return `<svg viewBox="0 0 ${n+8} ${n+8}" role="img" aria-label="باركود الدخول" shape-rendering="crispEdges"><rect width="100%" height="100%" fill="#fff"/><path d="${d}"/></svg>`};
const base=location.origin+location.pathname;
for(const root of [document,...[...document.querySelectorAll('template')].map(t=>t.content)])
  root.querySelectorAll('[data-qr]').forEach(e=>{e.outerHTML=qr(base+'#'+(e.dataset.qr?e.dataset.qr+'.':'')+code)});

/* الغرفة */
const me=fresh(),enc=new TextEncoder(),dec=new TextDecoder(),P=new Map(),subs=[],seen=new Map();
let mine={},seq=Date.now(),key,topic,clients=[];
const crypt=(async()=>{
  const h=async s=>new Uint8Array(await crypto.subtle.digest('SHA-256',enc.encode(s)));
  topic='rg2/'+[...(await h('topic:'+game+code)).slice(0,12)].map(b=>b.toString(16).padStart(2,'0')).join('');
  key=await crypto.subtle.importKey('raw',await h('key:'+game+code),'AES-GCM',false,['encrypt','decrypt']);
})();
const list=()=>[...P.values()].map(x=>x.peer);
function tell(kind,peer){const c={peers:list(),joined:[],updated:[],left:[]};c[kind].push(peer);subs.forEach(f=>{try{f(c)}catch(e){console.error(e)}})}
function put(id,presence,n){const old=P.get(id);const peer={peer:id,presence,isMe:id===me,sameTab:id===me,kind:'viewer',guest:false,by:null,updatedAt:Date.now()};
  const same=old&&JSON.stringify(old.peer.presence)===JSON.stringify(presence);P.set(id,{peer:same?old.peer:peer,at:Date.now(),n});if(!same)tell(old?'updated':'joined',peer)}
function drop(id){const o=P.get(id);if(o&&id!==me){P.delete(id);tell('left',o.peer)}}
async function send(t){
  await crypt;const m={t,id:me,n:++seq};if(t!=='bye')m.p=mine;
  const iv=crypto.getRandomValues(new Uint8Array(12)),body=new Uint8Array(await crypto.subtle.encrypt({name:'AES-GCM',iv},key,enc.encode(JSON.stringify(m)))),o=new Uint8Array(12+body.length);
  o.set(iv);o.set(body,12);clients.forEach(c=>c.connected&&c.publish(topic,o));
}
async function got(b){
  let m;try{m=JSON.parse(dec.decode(await crypto.subtle.decrypt({name:'AES-GCM',iv:b.slice(0,12)},key,b.slice(12))))}catch{return}
  if(typeof m.id!=='string'||m.id===me||typeof m.n!=='number'||m.n<=(seen.get(m.id)||0))return;seen.set(m.id,m.n);
  if(m.t==='bye')return drop(m.id);
  if(m.p&&typeof m.p==='object')put(m.id,m.p,m.n);
  if(m.t==='hi')send('p');
}
let timer=0;
const room={
  peers:list,
  onPeers(f){subs.push(f);queueMicrotask(()=>f({peers:list(),joined:list(),updated:[],left:[]}));return()=>subs.splice(subs.indexOf(f),1)},
  async presence(x){mine={...mine,...x};for(const k in mine)if(mine[k]===null)delete mine[k];mine=JSON.parse(JSON.stringify(mine));put(me,mine,0);
    clearTimeout(timer);timer=setTimeout(()=>send('p'),15)}
};
let ready;const opened=new Promise(r=>ready=r);
crypt.then(()=>{
  clients=BROKERS.map(([u,username,password])=>{const c=mqtt.connect(u,{username,password,clientId:'rg'+fresh()+fresh().slice(0,6),keepalive:30,reconnectPeriod:2000,connectTimeout:8000,clean:true});
    c.on('connect',()=>c.subscribe(topic,e=>{if(!e){ready(room);send('hi')}}));c.on('message',(t,b)=>got(new Uint8Array(b)));c.on('error',()=>{});return c});
}).catch(()=>ready(null));
setTimeout(()=>ready(null),20000);
put(me,{},0);
setInterval(()=>{send('p');const now=Date.now();P.forEach((x,id)=>{if(id!==me&&now-x.at>20000)drop(id)})},4000);
document.addEventListener('visibilitychange',()=>{if(!document.hidden){clients.forEach(c=>c.connected||c.reconnect());send('hi')}});
addEventListener('pagehide',()=>send('bye'));
window.claude={use:n=>n==='room'?opened:Promise.resolve(null)};
}
