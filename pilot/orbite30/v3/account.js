// Included in the game script so progress and guest controls have a single owner.
let player=null,pending=Promise.resolve(),revision=0,busy=false,tab='looks',ready=false
const colors=[['#da562b','#ef7430','#f6a12e','#ff9137'],['#15867e','#3dd5ad','#94ffdb','#66edc9'],['#8143ac','#ac71dc','#f9b5ff','#db93fa'],['#bc3d67','#ed6173','#ffcc64','#ffac49']]
let spent=false,catalog=null,section='skin'
function power(n){return player?.skill===n}
const acct=$('account'),root=$('content'),note=$('note'),modal=$('modal')
async function api(route,fields={}){
 const response=await fetch('/api/'+route,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({uid:player?.uid,...fields}),keepalive:true,signal:AbortSignal.timeout(15000)})
 const data=await response.json();if(!response.ok)throw Error(data.error);return data
}
function queueSave(){
 const n=++revision,copy=structuredClone(save)
 pending=pending.then(()=>api('progress',copy)).then(data=>{if(n===revision){stored=true;save=data.progress;hud()}}).catch(()=>{stored=false;tell('Synchronisation interrompue · ouvre ton compte')})
}
function el(tag,text,parent=root,cls=''){const e=document.createElement(tag);e.className=cls;e.textContent=text;parent.append(e);return e}
function badge(){acct.textContent=player?`K · ${player.balance.toLocaleString('fr-FR')}`:'Compte';acct.title=player?'Mon compte et mes KyCoins':'Créer un compte ou se connecter'}
async function act(fn){if(busy)return;busy=true;root.inert=true;$('close').disabled=true;note.textContent='Un instant…';try{await fn();if(note.textContent==='Un instant…')note.textContent=''}catch(e){note.textContent=e.name==='Error'?e.message:'Service indisponible. Vérifie ton solde avant de réessayer.'}finally{busy=false;root.inert=false;$('close').disabled=false}}
modal.addEventListener('cancel',e=>{if(busy)e.preventDefault()},true)
const keysHandler=window.onkeydown;window.onkeydown=e=>{if(ready)keysHandler(e)}
function auth(register=true){
 section='skin'
 $('title').textContent=register?'Créer mon compte':'Connexion';root.replaceChildren();note.textContent=''
 el('p',register?'100 KyCoins offerts pour tes avatars et pouvoirs. Tes pièces de jeu restent séparées.':'Retrouve tes niveaux et ta collection sur ce serveur.',root,'blurb')
 const form=el('form','',root,'auth')
 function field(id,title,type,auto){const label=el('label',title,form),input=el('input','',label);Object.assign(input,{id,type,required:true,autocomplete:auto});return input}
 const name=register?field('nick','Pseudo','text','nickname'):null;if(name){name.maxLength=18;name.minLength=2}
 const email=field('email','E-mail de test','email','email'),pass=field('pwd','Mot de passe de test · 10 caractères min.','password',register?'new-password':'current-password');pass.minLength=10;pass.maxLength=128
 el('button',register?'Créer mon compte':'Connexion',form,'primary')
 form.onsubmit=e=>{e.preventDefault();act(async()=>{const data=await api(register?'register':'login',{email:email.value,password:pass.value,name:name?.value});activate(data);dashboard('looks');note.textContent=register?'Bienvenue ! +100 KyCoins':'Partie synchronisée.'})}
 button(root,register?'Déjà inscrit ? Connexion':'Créer un compte',()=>auth(!register)).className='link'
 el('small','Pilote local · Utilise une adresse fictive et un mot de passe unique. La partie invitée reste à part.',root,'muted')
}
function activate(data){player=data.uid?data:null;badge();if(player){save=data.progress;stored=true;load(save.open);$('splash').hidden=false;$('play').textContent=save.won.length?'Continuer':'En route !';$('intro').textContent=`Salut ${player.name} ! ${save.won.length}/5 lettres livrées. Ta tournée est sauvegardée sur ce serveur.`;if(mode==='dialog')previous='home';else mode='home'}}
function line(name,desc){const row=el('div','',root,'krow'),text=el('div',name,row);el('small',desc,text);return row}
function dashboard(next){
 tab=next;badge();root.replaceChildren();note.textContent='';$('title').textContent=player.name
 const summary=el('div','',root,'balance');el('strong',player.balance.toLocaleString('fr-FR')+' KyCoins',summary);el('small',`${save.won.length}/5 lettres · ${save.bank} pièces de jeu`,summary)
 const tabs=el('div','',root,'tabs');for(const [id,title] of [['looks','Marché'],['packs','Recharger'],['ledger','Historique']]){const btn=button(tabs,title,()=>dashboard(id));btn.setAttribute('aria-pressed',String(tab===id))}
 if(tab==='looks'){
  market()
 }else if(tab==='packs'){
  const demo=player.mode==='demo';el('p',demo?'Simulation locale · aucun débit, aucune carte.':player.mode==='test'?'Stripe en mode test · aucune carte réelle.':'Configuration Stripe incomplète. Recharges désactivées.',root,'blurb')
  for(const pack of player.packs){const money=(pack.cents/100).toLocaleString('fr-FR',{style:'currency',currency:'EUR'}),row=line(pack.coins.toLocaleString('fr-FR')+' KyCoins',money)
   button(row,demo?'Simuler':'Stripe test',()=>confirmView('Recharger',`${pack.coins} KyCoins · ${money}. ${demo?'Simulation uniquement, aucun paiement.':'Tu vas ouvrir Stripe en mode test.'}`,demo?'Confirmer la simulation':'Ouvrir Stripe test',()=>act(async()=>{
    await pending;const result=await api('checkout',{coins:pack.coins});if(result.url){location.assign(result.url);return}
    player=await api('simulate',{order:result.demo});dashboard('ledger');note.textContent=`Simulation réussie · +${pack.coins} KyCoins`
   }))).disabled=player.mode==='disabled'
  }
 }else{
  el('small','50 derniers mouvements · KyCoins',root,'muted')
  for(const entry of player.history){const row=line(entry.label,new Date(entry.at).toLocaleString('fr-FR',{dateStyle:'short',timeStyle:'short'}));el('strong',(entry.delta>0?'+':'')+entry.delta,row,entry.delta>0?'plus':'minus')}
  button(root,'Actualiser',()=>act(refresh)).className='link'
 }
 button(root,'Déconnexion',()=>act(async()=>{await pending;await api('logout');location.replace('/')})).className='link'
}
function confirmView(title,text,yes,fn){root.replaceChildren();$('title').textContent=title;note.textContent='';el('p',text);button(root,yes,fn).className='primary';button(root,'Annuler',()=>dashboard(tab)).className='link'}
async function refresh(){await pending;if(!stored&&player){queueSave();await pending}const data=await api('me');if(data.uid!==player?.uid)throw Error('Session modifiée. Recharge la page.');player=data;dashboard(tab);if(!stored)note.textContent='Partie non synchronisée.'}
acct.onclick=()=>{open('Compte');modal.classList.add('account');if(player)act(refresh);else auth()}
modal.addEventListener('close',()=>modal.classList.remove('account'))
const cancel=modal.oncancel;modal.oncancel=e=>busy?e.preventDefault():cancel(e)
function market(){
 const data=player||catalog
 $('title').textContent='Marché des nuages';modal.classList.add('account','market')
 if(!player){root.replaceChildren();note.textContent='';el('p','100 KyCoins offerts à l’inscription. Tu peux aussi jouer sans compte.',root,'blurb')}
 const filters=el('div','',root,'filters')
 for(const [key,text] of [['skin','Avatars'],['skill','Pouvoirs'],['all','Mon sac'],['free','Pièces ◆']]){
  const btn=button(filters,text,()=>{section=key;player?dashboard('looks'):market()});btn.setAttribute('aria-pressed',String(section===key))
 }
 if(section==='free'){
  const keep=[...root.children];shop();root.prepend(...keep);return
 }
 if(!data){el('p','Catalogue indisponible. Relance le serveur local.');return}
 const grid=el('div','',root,'cards')
 for(const kind of section==='all'?['skin','skill']:[section]){
  const skin=kind==='skin'
  data[kind+'s'].forEach(([name,price,desc],i)=>{
   const owned=!i||player?.[skin?'owned':'learned'][i],active=(player?.[kind]||0)===i
   if(section==='all'&&!owned)return
   const card=el('div','',grid,'merch');card.style.setProperty('--tone',colors[i][3]);card.dataset.item=kind+i
   if(skin){const pic=el('canvas','',card);pic.width=308;pic.height=156;drawBuddy(pic.getContext('2d'),i,154,143,2,1,1,0,has(3))}
   else el('div',['◇','🪽','🌙','🫧'][i],card,'glyph')
   el('strong',name,card);el('small',desc,card)
   const btn=button(card,active?'Équipé ✓':owned?'Équiper':price+' KyCoins',()=>{
    if(!player)return auth()
    const apply=()=>act(async()=>{player=await api(kind,{[kind]:i});dashboard('looks');note.textContent=name+' · équipé !'})
    if(owned)return apply()
    if(player.balance<price)return confirmView(name,`Il manque ${price-player.balance} KyCoins. Aucun achat effectué.`, 'Voir les packs',()=>dashboard('packs'))
    confirmView(name,`${desc} · Achat permanent. Dépenser ${price} KyCoins ? Solde après achat : ${player.balance-price} KyCoins.`, 'Acheter et équiper',apply)
   });btn.disabled=active
  })
 }
 if(!player)button(root,'Créer un compte ou se connecter',()=>auth()).className='link'
}
modal.addEventListener('close',()=>modal.classList.remove('market'))
$('shop').onclick=()=>{open('Marché des nuages');section='skin';tab='looks';modal.classList.add('account');if(player)act(refresh);else market()}
$('play').disabled=acct.disabled=$('shop').disabled=$('map').disabled=true
api('me').then(data=>{catalog=data;activate(data);const result=new URLSearchParams(location.search).get('checkout');if(result&&player){history.replaceState(null,'','/');tab='ledger';open('Compte');modal.classList.add('account');dashboard(tab);note.textContent=result==='cancel'?'Recharge annulée.':'Seules les recharges confirmées par Stripe apparaissent. Actualise dans quelques instants.'}}).catch(()=>tell('Serveur indisponible · mode invité')).finally(()=>{ready=true;$('play').disabled=acct.disabled=$('shop').disabled=$('map').disabled=false})
