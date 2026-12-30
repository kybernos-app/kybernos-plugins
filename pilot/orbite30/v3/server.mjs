// Local-only pilot. No public listener, live keys or payment data.
import {createServer} from 'node:http'
import {DatabaseSync} from 'node:sqlite'
import {mkdirSync,readFileSync} from 'node:fs'
import {homedir} from 'node:os'
import {join} from 'node:path'
import {randomBytes,randomUUID,createHash,timingSafeEqual,scrypt} from 'node:crypto'
import {promisify} from 'node:util'
import {packs,stripeMode,createCheckout,verifyEvent} from './stripe.mjs'
process.umask(0o077)
const port=Number(process.env.PICO_PORT||4387), host=`127.0.0.1:${port}`, origin=`http://${host}`, mode=stripeMode()
const dir=process.env.PICO_DATA||join(homedir(),'.pico-v3')
mkdirSync(dir,{recursive:true,mode:0o700})
const db=new DatabaseSync(join(dir,mode+'.sqlite'))
db.exec(`PRAGMA foreign_keys=ON; PRAGMA busy_timeout=3000;
CREATE TABLE IF NOT EXISTS players(id TEXT PRIMARY KEY,email TEXT UNIQUE NOT NULL,name TEXT NOT NULL,salt TEXT NOT NULL,hash TEXT NOT NULL,progress TEXT NOT NULL,skin INTEGER DEFAULT 0);
CREATE TABLE IF NOT EXISTS sessions(token TEXT PRIMARY KEY,uid TEXT REFERENCES players,expires INTEGER);
CREATE TABLE IF NOT EXISTS ledger(id INTEGER PRIMARY KEY,uid TEXT REFERENCES players,ref TEXT UNIQUE NOT NULL,label TEXT NOT NULL,delta INTEGER NOT NULL,at INTEGER NOT NULL);
CREATE INDEX IF NOT EXISTS owner ON ledger(uid,id);
CREATE TABLE IF NOT EXISTS orders(id TEXT PRIMARY KEY,uid TEXT REFERENCES players,coins INTEGER,cents INTEGER,sid TEXT UNIQUE,paid INTEGER DEFAULT 0);`)
const get=(s,...a)=>db.prepare(s).get(...a),run=(s,...a)=>db.prepare(s).run(...a)
function atomic(fn){db.exec('BEGIN IMMEDIATE');try{const result=fn();db.exec('COMMIT');return result}catch(e){db.exec('ROLLBACK');throw e}}
function check(ok,status=400,message='Demande invalide.'){if(!ok)throw Object.assign(new Error(message),{status})}
const digest=t=>createHash('sha256').update(t).digest('hex')
const derive=(pw,salt)=>promisify(scrypt)(pw,salt,64,{N:32768,r:8,p:3,maxmem:64*1024*1024})
const skins=[['Pico',0,'Renard facteur'],['Moki',60,'Lièvre menthe'],['Plume',120,'Chouette de minuit'],['Sol',180,'Dragon solaire']]
const skills=[['Sans pouvoir',0,'Parcours classique'],['Brise',40,'Maintiens le saut pour planer en descente.'],['Pas de lune',70,'Saute plus longtemps après avoir quitté le bord.'],['Bulle',90,'Le premier choc ou la première chute du niveau ne coûte aucun cœur.']]
db.exec('CREATE TABLE IF NOT EXISTS gear(uid TEXT PRIMARY KEY REFERENCES players,skill INTEGER NOT NULL)')
const start={open:0,coins:[],won:[],items:[],bank:100}
const balance=uid=>get('SELECT coalesce(sum(delta),0) AS n FROM ledger WHERE uid=?',uid).n
const record=(uid,ref,label,delta)=>run('INSERT INTO ledger(uid,ref,label,delta,at) VALUES(?,?,?,?,?)',uid,ref,label,delta,Date.now())
const owns=(uid,i)=>i===0||!!get('SELECT id FROM ledger WHERE ref=?',`skin:${uid}:${i}`)
function state(uid){
 const {name,progress,skin}=get('SELECT name,progress,skin FROM players WHERE id=?',uid)
 const skill=get('SELECT skill FROM gear WHERE uid=?',uid)?.skill||0
 return {uid,name,progress:JSON.parse(progress),skin,skins,skill,skills,learned:skills.map((_,i)=>i===0||!!get('SELECT id FROM ledger WHERE ref=?',`skill:${uid}:${i}`)),owned:skins.map((_,i)=>owns(uid,i)),balance:balance(uid),packs,mode,history:db.prepare('SELECT label,delta,at FROM ledger WHERE uid=? ORDER BY id DESC LIMIT 50').all(uid)}
}
// Only free game progress is client-reported. Derive gold from unique pickups and deliveries.
function sync(uid,b){
 const s=JSON.parse(get('SELECT progress FROM players WHERE id=?',uid).progress)
 for(const field of ['won','coins','items'])check(Array.isArray(b[field])&&b[field].length<=200)
 for(const i of [...b.won].sort((a,b)=>a-b)){
  check(Number.isInteger(i)&&i>=0&&i<=s.open&&i<=4)
  if(!s.won.includes(i)){s.won.push(i);s.open=Math.max(s.open,Math.min(4,i+1))}
 }
 for(const id of b.coins){
  check(typeof id==='string'&&/^[0-4]:(?:[0-9]|1[0-3]):[012]$/.test(id))
  const [level,tile]=id.split(':').map(Number);check(level<=s.open&&tile<9+level+(level===4?1:0))
  if(!s.coins.includes(id))s.coins.push(id)
 }
 for(const i of b.items){check(Number.isInteger(i)&&i>=0&&i<=3);if(!s.items.includes(i))s.items.push(i)}
 s.bank=100+25*s.won.length+2*s.coins.length-s.items.reduce((v,i)=>v+[75,50,90,35][i],0)
 check(s.bank>=0,409,'Solde de pièces insuffisant. Actualise la page.')
 run('UPDATE players SET progress=? WHERE id=?',JSON.stringify(s),uid);return {progress:s}
}
function fulfill({orderId,sessionId,cents},owner){return atomic(()=>{
 const o=get('SELECT * FROM orders WHERE id=?',orderId)
 check(o&&o.sid&&o.sid===sessionId&&o.cents===cents&&(!owner||owner===o.uid),409)
 if(!o.paid){record(o.uid,'order:'+o.id,mode==='demo'?'Recharge simulée':'Stripe test',o.coins);run('UPDATE orders SET paid=1 WHERE id=?',o.id)}
 return {ok:true}
})}
const file=f=>readFileSync(new URL(f,import.meta.url),'utf8')
const arcade=process.env.PICO_ARCADE==='1'
if(arcade&&mode!=='demo')throw Error('Arcade requires the local simulator')
const games=arcade?await import('./games.mjs'):null
const scores=arcade?(await import('./scores.mjs')).scoreboard(db):null
function shell(html){
 if(!arcade)return html
 return html.replace("connect-src 'self'","connect-src 'self'; frame-src 'self'")
  .replace('<title>Pico — La poste des nuages</title>','<title>Kybernos Arcade</title>')
  .replace('</style>',()=>file('hub.css')+'</style>')
  .replace('<main>',()=>'<body data-view="gallery">'+file('hub.html')+'<main id="picoGame">')
  .replace('function loop(t){',"function loop(t){if(document.body.dataset.view!=='pico'){picoLoopStarted=false;raf=t;return}if(rankPanel.open){raf=t;requestAnimationFrame(loop);return}")
  .replace("'En route !';requestAnimationFrame(loop);","'En route !';")
  .replace('function badge(){','function badge(){renderProfile();')
  .replace('if(ready)keysHandler(e)',"if(ready&&!rankPanel.open&&document.body.dataset.view==='pico')keysHandler(e)")
  .replace('ready=true;','ready=true;bootArcade();')
  .replace('</script>',()=>`\n${file('covers.js')}\n${file('hub.js')}\n</script>`)
}
let page
function render(){return file('../Pico.html').replace("connect-src 'none'","connect-src 'self'").replace('</style>',()=>file('account.css')+'</style>').replace('<nav>',`<nav><button id="account">Compte</button>`).replace('>Boutique<','>Marché<')
 .replace('function persist(){','function persist(){if(player){queueSave();hud();return true}')
 .replace(/function fox\(x,y,s,dir\)[\s\S]*?function draw\(\)/,`function fox(x,y,s,dir){
 drawBuddy(c,player?.skin||0,x,y,s,dir,p.floor&&Math.abs(p.vx)>30?Math.sin(clock*20)*4:0,raf/1000,has(3));
 if(power(3)&&!spent){c.save();c.strokeStyle='#a5fff0';c.lineWidth=2;c.beginPath();c.arc(x,y-29*s,41*s,0,tau);c.stroke();c.restore()}
}function draw()`)
 .replace('function load(n){','function load(n){spent=false;')
 .replace('function hurt(){hp--;',"function hurt(){if(power(3)&&!spent){spent=true;spawn();tell('Bulle utilisée · cœur préservé !');return}hp--;")
 .replace('grace=.105','grace=power(2)?.24:.105')
 .replace('p.vy+=1530*dt;',"p.vy+=1530*dt;if(power(1)&&keys.has('jump'))p.vy=Math.min(p.vy,170);")
 .replace("if(k==='jump')buffer=.15;else keys.add(k)","if(k==='jump')buffer=.15;keys.add(k)")
 .replace("canvas.onpointerdown=()=>down('jump');",`canvas.onpointerdown=e=>{canvas.setPointerCapture(e.pointerId);down('jump')};canvas.onpointerup=canvas.onpointercancel=canvas.onlostpointercapture=()=>keys.delete('jump');`)
 .replace('hud();shop();',"hud();if(player)dashboard('looks');else market();")
 .replace('load(idx);$(\'intro\')',()=>file('avatars.js')+'\n'+file('account.js')+"\nload(idx);$('intro')")
}
const attempts=[]
createServer(async(req,res)=>{
 res.setHeader('Cache-Control','no-store');res.setHeader('X-Content-Type-Options','nosniff');res.setHeader('X-Frame-Options','DENY');res.setHeader('Referrer-Policy','no-referrer')
 const send=(data,status=200)=>{res.writeHead(status,{'Content-Type':'application/json'});res.end(JSON.stringify(data))}
 try{
  check(req.headers.host===host,403)
  const path=req.url.split('?')[0]
  if(req.method==='GET'&&path==='/'){page??=shell(render());res.writeHead(200,{'Content-Type':'text/html; charset=utf-8'});return res.end(page)}
  if(arcade&&req.method==='GET'&&/^\/games\/(orbite|puzzle|fusion|arcade)$/.test(path)){
   const html=games.gamePage(path.slice(7));res.setHeader('X-Frame-Options','SAMEORIGIN');res.writeHead(200,{'Content-Type':'text/html; charset=utf-8'});return res.end(html)
  }
  if(path==='/favicon.ico'){res.writeHead(204);return res.end()}
  check(req.method==='POST',405)
  const hook=path==='/stripe/webhook'
  if(!hook)check(req.headers.origin===origin&&req.headers['content-type']==='application/json',403)
  let size=0;const chunks=[];for await(const chunk of req){size+=chunk.length;check(size<=(hook?262144:16384),413);chunks.push(chunk)}
  const raw=Buffer.concat(chunks)
  if(hook){check(mode==='test',403);let event;try{event=verifyEvent(raw,req.headers['stripe-signature'])}catch{check(false)}return send(event?fulfill(event):{ok:true})}
  let b;try{b=JSON.parse(raw)}catch{check(false)}check(b&&typeof b==='object'&&!Array.isArray(b))
  const cookie=`pico${port}${mode}`,token=digest((req.headers.cookie||'').match(new RegExp(`(?:^|; *)${cookie}=([a-f0-9]{64})`))?.[1]||'')
  const uid=get('SELECT uid FROM sessions WHERE token=? AND expires>?',token,Date.now())?.uid
  if(path==='/api/me')return send(uid?state(uid):{uid:null,mode,skins,skills})
  if(arcade&&path==='/api/ranks'){
   check(['orbite','puzzle','fusion','arcade','pico'].includes(b.game));return send({rows:scores.list(b.game)})
  }
  if(path==='/api/register'||path==='/api/login'){
   while(attempts.length&&attempts[0]<Date.now()-60000)attempts.shift()
   check(attempts.length<15,429,'Patiente une minute avant de réessayer.');attempts.push(Date.now())
   const email=typeof b.email==='string'?b.email.trim().toLowerCase():''
   check(email.length<=254&&/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)&&typeof b.password==='string'&&b.password.length>=10&&b.password.length<=128,400,'Vérifie ton e-mail et ton mot de passe (10 à 128 caractères).')
   const reg=path.endsWith('register'),row=get('SELECT * FROM players WHERE email=?',email),salt=row?.salt||randomBytes(16).toString('hex'),hash=await derive(b.password,salt)
   const id=reg?randomUUID():row?.id,secret=randomBytes(32).toString('hex')
   atomic(()=>{
    if(reg){
     check(typeof b.name==='string'&&/^[\p{L}\p{N}_ -]{2,18}$/u.test(b.name.trim()),400,'Pseudo : 2 à 18 lettres, chiffres, espaces ou tirets.')
     check(!get('SELECT id FROM players WHERE email=?',email),409,'Compte déjà créé. Connecte-toi.')
     run('INSERT INTO players(id,email,name,salt,hash,progress) VALUES(?,?,?,?,?,?)',id,email,b.name.trim(),salt,hash.toString('hex'),JSON.stringify(start));record(id,'welcome:'+id,'Bienvenue',100)
    }else check(row&&timingSafeEqual(hash,Buffer.from(row.hash,'hex')),401,'E-mail ou mot de passe incorrect.')
    run('DELETE FROM sessions WHERE token=? OR expires<=?',token,Date.now());run('INSERT INTO sessions VALUES(?,?,?)',digest(secret),id,Date.now()+604800000)
   })
   res.setHeader('Set-Cookie',`${cookie}=${secret}; Path=/; HttpOnly; SameSite=Strict; Max-Age=604800`);return send(state(id))
  }
  check(uid&&uid===b.uid,401,'Session modifiée. Recharge la page.')
  if(arcade&&path==='/api/score'){
   try{scores.save(uid,b.game,b.score,b.code)}catch{check(false,400,'Score non enregistré.')}
   return send({ok:true})
  }
  if(path==='/api/logout'){run('DELETE FROM sessions WHERE token=?',token);res.setHeader('Set-Cookie',`${cookie}=; Path=/; Max-Age=0; HttpOnly; SameSite=Strict`);return send({ok:true})}
  if(path==='/api/progress')return send(atomic(()=>sync(uid,b)))
  if(path==='/api/skill')return send(atomic(()=>{
   const i=b.skill;check(Number.isInteger(i)&&skills[i]);const [label,price]=skills[i],ref=`skill:${uid}:${i}`
   if(i&&!get('SELECT id FROM ledger WHERE ref=?',ref)){check(balance(uid)>=price,409,'Pas assez de KyCoins.');record(uid,ref,label,-price)}
   run('INSERT OR REPLACE INTO gear VALUES(?,?)',uid,i);return state(uid)
  }))
  if(path==='/api/skin')return send(atomic(()=>{
   const i=b.skin;check(Number.isInteger(i)&&skins[i]);const [label,price]=skins[i]
   if(!owns(uid,i)){check(balance(uid)>=price,409,'Pas assez de KyCoins.');record(uid,`skin:${uid}:${i}`,label,-price)}
   run('UPDATE players SET skin=? WHERE id=?',i,uid);return state(uid)
  }))
  if(path==='/api/checkout'){
   const pack=packs.find(p=>p.coins===b.coins);check(pack&&mode!=='disabled')
   const id=randomUUID();run('INSERT INTO orders(id,uid,coins,cents) VALUES(?,?,?,?)',id,uid,pack.coins,pack.cents)
   if(mode==='demo'){run('UPDATE orders SET sid=? WHERE id=?','demo:'+id,id);return send({demo:id})}
   const session=await createCheckout(id,pack,origin);run('UPDATE orders SET sid=? WHERE id=?',session.id,id);return send({url:session.url})
  }
  if(path==='/api/simulate'){
   check(mode==='demo'&&typeof b.order==='string',403);const o=get('SELECT * FROM orders WHERE id=? AND uid=?',b.order,uid);check(o)
   fulfill({orderId:o.id,sessionId:'demo:'+o.id,cents:o.cents},uid);return send(state(uid))
  }
  check(false,404)
 }catch(e){send({error:e.status?e.message:'Service indisponible. Vérifie le solde avant de réessayer.'},e.status||500)}
}).listen(port,'127.0.0.1',()=>console.log(`${arcade?'Kybernos Arcade':'Pico V3'} • ${origin}/ • ${mode}`))
