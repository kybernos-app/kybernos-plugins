const library={pico:['Pico','Plateformes'],orbite:['Orbite 30','Réflexes · 30 s'],puzzle:['Phare de nuit','Logique'],fusion:['Jardin lunaire','Fusion'],arcade:['Canyon solaire','Pilotage']}
const machine=$('machine'),rankPanel=$('rankPanel'),rankBody=$('rankBody')
let currentGame='',joinNext='',noticeTimer,scoreSync=Promise.resolve(),picoLoopStarted=false
function renderProfile(){
 const skin=player?.skin||0
 for(const [id,scale,y] of [['portrait',1.33,83],['heroBuddy',6.6,416]]){
  const a=$(id),ctx=a.getContext('2d');ctx.clearRect(0,0,a.width,a.height);drawBuddy(ctx,skin,a.width/2,y,scale,1,1,0,has(3))
 }
 $('nickLabel').textContent=player?.name||'Compte';$('credit').hidden=!player
 $('credit').textContent=player?'K · '+player.balance.toLocaleString('fr-FR'):''
 $('identity').dataset.avatar=String(skin);$('identity').title=player?player.name+' · '+player.skins[skin][0]+' · '+player.balance+' KyCoins':'Créer un compte ou se connecter'
 $('featuredPlay').firstChild.textContent=save.won.length?'Continuer ':'Jouer à Pico '
}
function flash(text){clearTimeout(noticeTimer);$('arcNotice').textContent=text;$('arcNotice').hidden=false;noticeTimer=setTimeout(()=>$('arcNotice').hidden=true,3200)}
function navigateGame(id,challenge=''){
 if(!Object.hasOwn(library,id))id=''
 if(rankPanel.open)rankPanel.close()
 if(modal.open)modal.close()
 if(currentGame==='pico'){keys.clear();mode='home';$('splash').hidden=false;load(save.open)}
 if(currentGame&&currentGame!=='pico')machine.removeAttribute('src')
 currentGame=id;joinNext=challenge;document.body.dataset.view=!id?'gallery':id==='pico'?'pico':'cabinet'
 document.title=id?library[id][0]+' · Kybernos Arcade':'Kybernos Arcade'
 $('arcNotice').hidden=true;window.scrollTo(0,0);renderProfile()
 if(id==='pico'){
  resize();mode='home';load(save.open);$('splash').hidden=false;draw()
  if(!picoLoopStarted){picoLoopStarted=true;requestAnimationFrame(loop)}
 }else if(id){machine.title=library[id][0];machine.src='/games/'+id}
}
function goTo(id,challenge=''){
 if(location.hash!==(id?'#'+id:''))history.pushState(null,'',id?'#'+id:'/')
 navigateGame(id,challenge)
}
window.addEventListener('popstate',()=>{if(ready)navigateGame(location.hash.slice(1))})
window.addEventListener('message',e=>{
 const m=e.data
 if(!currentGame||e.origin!==location.origin||e.source!==machine.contentWindow||!m||m.game!==currentGame)return
 if(m.type==='arcade-ready'){
  if(joinNext){machine.contentWindow.postMessage({type:'arcade-join',code:joinNext},location.origin);joinNext=''}
  if(!modal.open&&!rankPanel.open)machine.focus();return
 }
 if(m.type!=='arcade-end')return
 if(!player){flash('Partie invitée · Connecte-toi pour les prochains scores.');return}
 scoreSync=api('score',{game:m.game,score:m.score,code:m.code}).then(()=>flash('Partie terminée · Classement à jour')).catch(()=>flash('Score non enregistré · vérifie ta session.'))
})
function panelArc(title){keys.clear();buffer=0;$('rankTitle').textContent=title;rankBody.replaceChildren();rankPanel.showModal()}
function rankings(){
 panelArc('Classements locaux');const select=el('select','',rankBody);select.setAttribute('aria-label','Jeu du classement')
 for(const [id,[name]] of Object.entries(library))el('option',name,select).value=id
 select.value=currentGame||'pico';const results=el('div','',rankBody)
 async function updateRows(){
  const game=select.value;results.textContent='Chargement…'
  try{
   await Promise.all([scoreSync,pending]);const {rows}=await api('ranks',{game});if(select.value!==game||!rankPanel.open)return
   results.replaceChildren();el('p',game==='pico'?'Lettres livrées sur 5 · progression enregistrée.':game==='puzzle'?'Moins de coups, meilleur rang. Toutes grilles confondues.':'Meilleur score de chaque joueur, tous parcours confondus.',results)
   if(!rows.length)el('p','Pas encore de score. Termine une partie avec un compte pour ouvrir le classement.',results)
   rows.forEach(({name,skin,score,code},i)=>{
    const row=el('div','',results,'rankRow');el('span',String(i+1),row);const pic=el('canvas','',row,'avatarRank');pic.width=pic.height=90;drawBuddy(pic.getContext('2d'),skin,45,84,1.3,1,0,0,false)
    el('b',name,row);el('span',score+(game==='pico'?' / 5':game==='puzzle'?' coups':' pts'),row)
    if(code)button(row,'Défier',()=>goTo(game,code))
   })
   if(!currentGame)button(results,'Jouer à '+library[game][0],()=>goTo(game)).className='primary'
  }catch{results.textContent='Classement indisponible.'}
 }
 select.onchange=updateRows;updateRows()
}
function joinArc(){
 panelArc('Entrer un défi');el('p','Colle le code d’un autre joueur pour retrouver son parcours ou sa grille.',rankBody)
 const form=el('form','',rankBody),input=el('input','',form);input.required=true;input.maxLength=55;input.placeholder='Code du défi';input.setAttribute('aria-label','Code du défi');el('button','Relever le défi',form,'primary');const feedback=el('p','',form)
 form.onsubmit=e=>{e.preventDefault();const code=input.value.trim().toUpperCase(),patterns={orbite:/^O30-1-1-A4C9D231-[0-9A-F]{8}$/,puzzle:/^PUZZLE-1-69F1CADD-[123]-[0-9A-F]{8}$/,fusion:/^FUSION-1-446294B4-[123]-[0-9A-F]{8}$/,arcade:/^ARCADE-1-8CD652CF-[123]-[0-9A-F]{8}$/};const id=Object.keys(patterns).find(k=>patterns[k].test(code));if(id)goTo(id,code);else feedback.textContent='Code invalide ou incompatible avec cette version.'};input.focus()
}
function bootArcade(){
 for(const [id,[name,kind]] of Object.entries(library).slice(1)){
  const card=button($('shelf'),'',()=>goTo(id));card.className='gamecard';card.dataset.game=id;card.setAttribute('aria-label','Jouer à '+name);card.innerHTML=cover(id)
  const label=el('div','',card,'gametitle'),info=el('div','',label);el('strong',name,info);el('small',kind,info);el('i','↗',label)
 }
 $('identity').disabled=$('featuredPlay').disabled=false
 $('identity').onclick=()=>acct.click();$('openMarket').onclick=()=>$('shop').click();$('openRanks').onclick=rankings;$('rankClose').onclick=()=>rankPanel.close();$('openCode').onclick=joinArc
 $('returnHub').onclick=()=>goTo('');$('featuredPlay').onclick=()=>goTo('pico');$('brandHome').onclick=e=>{e.preventDefault();goTo('')}
 modal.addEventListener('close',renderProfile)
 navigateGame(location.hash.slice(1))
}
