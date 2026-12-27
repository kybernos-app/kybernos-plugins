let lastMoved=-1,follow='',focusTimer;
function family(i){return ['Fig','system-ui','Georgia','monospace'][i]||fonts[i]+',system-ui'}
function specimensView(){return `<label>${studioFr.polish_319}</label>${seg('density',density,draft.density)}<div class="fontLabel">${studioFr.polish_486} <small>${fonts.length} ${studioFr.polish_487}</small></div><div class="typeGrid">${fonts.map((name,i)=>btn('font:'+i,`<span style="font-family:${family(i)}">Aa</span><strong style="font-family:${family(i)}">${name}</strong>${draft.font===i?I('Check'):''}`,'',active(i===draft.font))).join('')}</div>`}
function toolbar(){return `<small class="activeNow">${firstLook?'':(studioFr.polish_488+themes[current.id])}</small><div class="kbth8-toolbar">${btn('tab:1',`<span>${studioFr.polish_320}</span><b>${trades[draft.trade]}</b>${I('ChevronDown')}`,'BriefcaseBusiness',`class="tradePick" aria-expanded="${tab===1}"`)}${btn('mine',studioFr.polish_321,'Bookmark',studioFr.polish_322)}${icon('import','Upload',studioFr.app_460)}${icon('export','Download',studioFr.app_461)}</div>`}
function selectors(){return `<div class="choices"><div class="tiles">${themes.map((_,i)=>tile(i)).join('')}</div></div>`}
function moveMenu(id,index){const active=draft.order.filter(n=>availableRows[n]);const i=active.indexOf(id);if(i<0||index<0||index>=active.length||index===i)return;const old=clone(draft);active.splice(i,1);active.splice(index,0,id);draft.order=[...active,...draft.order.filter(n=>!availableRows[n])];draft.items=draft.order.filter(n=>draft.items.includes(n));record(old);lastMoved=id;before=false;draw();syncArea('menu')}
const zoneTarget={accent:'.newchat,.send',font:'.subject,.greeting,.heading,.answered',wall:'article',menu:'.entries',side:'.rail',icon:'.entries,.shortcuts,.badges',fields:'.fields8',shape:'.write,.compose,.list,.bars',user:'.sent',agent:'.answered',composer:'.writing',anim:'.thinking,.progress',access:'article'};
function syncArea(k,manual=false){const box=$('#preview'),surface=$('.mock');if(!box||!surface||before)return;
 const editor=$('.editor');if(!editor||!editor.clientHeight)return;
 const isMenu=['side','menu','icon'].includes(k);surface.classList.toggle('menuDemo',isMenu);surface.querySelectorAll('.tracking').forEach(t=>t.classList.remove('tracking'));
 const desired=manual&&['user','agent','composer','anim'].includes(k)?1:manual&&k==='fields'?2:scene;
 if((hoverScene??scene)!==desired){hoverScene=desired;box.innerHTML=preview(desired);document.querySelectorAll('[data-a^="scene:"]').forEach(b=>b.setAttribute('aria-pressed',b.dataset.a==='scene:'+desired));return syncArea(k,manual)}
 const visible=selector=>[...surface.querySelectorAll(selector)].find(e=>e.offsetWidth&&e.offsetHeight);
 let target=visible(zoneTarget[k]||'article');if(!manual&&['menu','icon'].includes(k)&&lastMoved!==-1)target=visible(`[data-entry="${lastMoved}"]`)||target;target??=visible('article');if(!target)return;
 if(manual||k!=='accent')target.classList.add('tracking');if(k==='user')surface.querySelectorAll('.sent').forEach(t=>t.classList.add('tracking'));contrastNote();
 const rect=target.getBoundingClientRect(),outer=box.getBoundingClientRect();if(rect.bottom>outer.bottom-5||rect.top<outer.top+5)box.scrollTop+=rect.top-outer.top-Math.max(0,(outer.height-rect.height)/2);
}
function bindPreview(){const ed=$('.editor');if(!ed)return;clearTimeout(focusTimer);const initial=ed.scrollTop;follow=pane;requestAnimationFrame(()=>{if(ed.isConnected&&ed.scrollTop===initial&&!ed.querySelector('.following'))syncArea(pane)});
 function followRow(row){if(!ed.isConnected||before||!row)return;follow=row.dataset.section;ed.querySelectorAll('.following').forEach(e=>e.classList.remove('following'));row.classList.add('following');syncArea(follow,true)}
 for(const row of ed.querySelectorAll('[data-section]')){for(const type of ['pointerenter','pointermove'])row.addEventListener(type,e=>{if(e.pointerType==='mouse'&&!narrow()&&!held&&!row.classList.contains('following'))followRow(row)});row.addEventListener('focusin',e=>{if(e.target.matches(':focus-visible')&&!narrow())followRow(row)})}
 ed.addEventListener('pointerleave',()=>{if(!ed.isConnected||before||narrow())return;ed.querySelectorAll('.following').forEach(e=>e.classList.remove('following'));follow=pane;syncArea(pane)});
 ed.addEventListener('scroll',()=>{const row=ed.querySelector('[data-section]:hover');if(row&&!narrow()&&!held)followRow(row)},{passive:true})}
let hoverScene=null;
// Opening a section moves the rows under a still pointer: the preview stays on the section that was opened until the pointer really moves.
let held=null;
document.addEventListener('pointermove',e=>{if(held&&Math.hypot(e.clientX-held.x,e.clientY-held.y)>12)held=null},true);
document.addEventListener('wheel',()=>{held=null},{capture:true,passive:true});
document.addEventListener('click',e=>{held=e.detail&&e.target.closest('[data-a^="pane:"]')?{x:e.clientX,y:e.clientY}:null},true);
function revealPane(k){const ed=$('.editor');if(!ed)return;const row=ed.querySelector(`[data-section="${pane}"]`);if(k==='customize'||k==='finish'||special.includes(pane)||!row)ed.scrollTop=0;else ed.scrollTop=Math.max(0,row.getBoundingClientRect().top-ed.getBoundingClientRect().top+ed.scrollTop-48);
 ed._revealed=ed.scrollTop;if(narrow())$('#main').scrollTop=0;else if(ed.getBoundingClientRect().top>innerHeight*.45)$('#main').scrollTop=0;
 const focus=row?.querySelector('button')||ed.querySelector('[data-a=finish]');focus?.focus({preventScroll:true});syncArea(pane,true)}
