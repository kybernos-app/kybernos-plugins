// The two scripts added to a page that is shown inside the app. The page has no origin (its answer carries a `sandbox` policy), so it reaches nothing: it tells the frame around it, which decides.
// VISIT: a link, a form, a booking, a cart (kept by the frame around, since a page without origin keeps nothing). EDIT: which part was clicked, and the words written on it.

const POST = "var P=parent,post=function(o){o.kyb=1;P.postMessage(o,'*')};"
export const VISIT = `<script>(function(){${POST}
document.addEventListener('click',function(e){var a=e.target.closest('a[href]');if(!a||a.getAttribute('href')[0]==='#')return;e.preventDefault();post({href:a.getAttribute('href')})});
var said=function(f,t){f.querySelector('.said').textContent=t},wait=null,B={};
var ask=function(o,f){wait=f;f.querySelector('button.btn').disabled=true;post(o)};
document.querySelectorAll('[data-kyb-form]').forEach(function(f){f.addEventListener('submit',function(e){e.preventDefault();var v={};new FormData(f).forEach(function(x,k){(v[k]=v[k]||[]).push(String(x))});ask({form:f.getAttribute('data-kyb-form'),answers:v},f)})});
var F=document.querySelector('[data-kyb-booking]'),T=document.querySelector('[data-times]'),times=function(){B.time='';T.textContent='';if(B.service&&F.date.value)post({slots:B.service,date:F.date.value})};
document.querySelectorAll('[data-service]').forEach(function(b){b.addEventListener('click',function(){document.querySelectorAll('[data-service]').forEach(function(x){x.setAttribute('aria-pressed',x===b)});B.service=b.getAttribute('data-service');F.hidden=false;times()})});
if(F){F.date.addEventListener('change',times);F.addEventListener('submit',function(e){e.preventDefault();if(!B.time){T.querySelector('button')&&T.querySelector('button').focus();return}ask({book:{service:B.service,date:F.date.value,time:B.time,name:F.name.value,email:F.email.value,phone:F.phone.value}},F)})}
addEventListener('message',function(e){if(e.source!==P)return;var d=e.data||{};if(d.today&&F){F.date.min=d.today;if(!F.date.value)F.date.value=d.today}
if(d.times&&T){T.textContent=d.times.length?'':d.none;d.times.forEach(function(t){var b=document.createElement('button');b.type='button';b.textContent=t;b.setAttribute('aria-pressed','false');b.onclick=function(){T.querySelectorAll('button').forEach(function(x){x.setAttribute('aria-pressed',x===b)});B.time=t};T.appendChild(b)})}
if(d.said!==undefined&&wait){said(wait,d.said);wait.querySelector('button.btn').disabled=false;if(d.ok){wait.reset();if(wait===F)times()}wait=null}});
document.querySelectorAll('[data-kyb-buy]').forEach(function(f){f.addEventListener('submit',function(e){e.preventDefault();ask({add:{id:f.getAttribute('data-kyb-buy'),variant:f.variant?f.variant.value:null,n:+f.n.value}},f)})});
var K=document.querySelector('[data-kyb-cart]'),O=K&&K.querySelector('form'),C=null,q=function(s){return K.querySelector(s)};
var eur=function(n){return new Intl.NumberFormat(K.dataset.lang,{style:'currency',currency:K.dataset.currency,minimumFractionDigits:n%1?2:0}).format(n)},el=function(t,x,p){var e=document.createElement(t);if(x!==undefined)e.textContent=x;if(p)p.appendChild(e);return e};
var choice=function(){var r=O.querySelector('[name=choice]:checked');return C.choices.filter(function(c){return r&&c.id===r.value})[0]},sums=function(){var c=choice();if(!c)return;q('[data-fee]').textContent=eur(c.fee);q('[data-total]').textContent=eur(C.sum+c.fee);q('[data-address]').hidden=!c.delivery;O.address.required=c.delivery};
var cart=function(c){C=c;var u=q('.lines'),had=O.querySelector('[name=choice]:checked');u.textContent='';q('[data-empty]').hidden=c.lines.length>0;O.hidden=!c.lines.length;q('[data-note]').textContent=c.note||'';
c.lines.forEach(function(l,i){var li=el('li',undefined,u),s=el('span',l.title,li),d=el('div',undefined,li),b=function(t,n,a){var x=el('button',t,d);x.type='button';x.setAttribute('aria-label',a+' '+l.title);x.disabled=n>l.max;x.onclick=function(){post({set:[i,n]})}};d.className='step';b('\u2212',l.n-1,c.words[0]);el('b',l.n,d);b('+',l.n+1,c.words[1]);el('strong',eur(l.price*l.n),li)});
var B=q('[data-choices]');B.textContent='';c.choices.forEach(function(o,i){var l=el('label',undefined,B),r=el('input',undefined,l),s=el('span',o.title+', '+(o.fee?eur(o.fee):c.words[2]),l);l.className='choice';r.type='radio';r.name='choice';r.value=o.id;r.required=true;r.checked=had?had.value===o.id:!i;if(o.info)el('small',o.info,s);r.onchange=sums});sums()};
if(K)O.addEventListener('submit',function(e){e.preventDefault();O.querySelector('button.btn').disabled=true;post({order:{choice:choice().id,name:O.name.value,email:O.email.value,phone:O.phone.value,address:O.address.value,note:O.note.value}})});
addEventListener('message',function(e){if(e.source!==P)return;var d=e.data||{};if(d.count!==undefined)document.querySelectorAll('[data-kyb-count]').forEach(function(x){x.textContent=d.count?'('+d.count+')':''});
if(K&&d.cart)cart(d.cart);if(K&&d.ordered!==undefined){O.querySelector('button.btn').disabled=false;q('[data-note]').textContent=d.ordered;if(d.ok){q('.lines').textContent='';O.hidden=true}q('[data-note]').scrollIntoView({block:'center'})}});
post({ready:1,cart:!!K})})();</script>`

export const EDIT = `<style>[data-kyb-hov]{outline:2px solid #7ea2ff!important;outline-offset:-2px;cursor:pointer!important}[data-kyb-sel]{outline:3px solid #2f5bd7!important;outline-offset:-3px}[contenteditable=true],[contenteditable=plaintext-only]{cursor:text!important}</style><script>(function(){${POST}
var SK='kybernos-bloc,kybernos-menu,kybernos-pied',sel=null,hov=null,kids=function(e){return [].filter.call(e.children,function(x){return x.tagName!=='SCRIPT'&&x.tagName!=='STYLE'})};
var path=function(e){var p=[];for(;e&&e!==document.body;e=e.parentElement)p.unshift(kids(e.parentElement).indexOf(e));return p},at=function(p){return p.reduce(function(e,i){return e&&kids(e)[i]},document.body)},pick=function(t){return !t||!t.closest||t===document.body||t===document.documentElement?null:t.closest(SK)||t};
var tell=function(){if(!sel)return;var r=sel.getBoundingClientRect();post({sel:path(sel),tag:sel.tagName.toLowerCase(),type:sel.getAttribute('type')||'',leaf:!sel.children.length,text:(sel.innerText||'').trim().slice(0,80),rect:[r.left,r.top,r.width,r.height]})};
var mark=function(e){if(sel)sel.removeAttribute('data-kyb-sel');sel=e;if(e){e.setAttribute('data-kyb-sel','');tell()}};
document.addEventListener('mouseover',function(e){var t=pick(e.target);if(hov)hov.removeAttribute('data-kyb-hov');hov=t;if(t)t.setAttribute('data-kyb-hov','')});
document.addEventListener('click',function(e){if(sel&&sel.isContentEditable&&sel.contains(e.target))return;e.preventDefault();e.stopPropagation();var t=pick(e.target);if(t)mark(t)},true);
document.addEventListener('submit',function(e){e.preventDefault()},true);
var write=function(){if(!sel||sel.matches(SK)||sel.children.length)return;var s=sel,was=s.innerText;s.contentEditable='plaintext-only';if(s.contentEditable!=='plaintext-only')s.contentEditable='true';s.focus();getSelection().selectAllChildren(s);
s.onkeydown=function(k){if(k.key==='Enter'&&!k.shiftKey){k.preventDefault();s.blur()}if(k.key==='Escape'){s.innerText=was;s.blur()}};s.onblur=function(){s.contentEditable='false';s.onblur=null;if(s.innerText!==was)post({write:path(s),text:s.innerText})}};
document.addEventListener('dblclick',write);
addEventListener('scroll',function(){post({y:scrollY});tell()},{passive:true});addEventListener('resize',tell);
addEventListener('keydown',function(e){if(e.key==='Escape'&&!(sel&&sel.isContentEditable)){mark(null);post({none:1})}});
addEventListener('message',function(e){if(e.source!==P)return;var d=e.data||{};if(d.y)scrollTo(0,d.y);if(d.pick){var t=at(d.pick);if(t&&t!==document.body)mark(t)}if(d.unpick)mark(null);if(d.write)write()});
post({ready:1})})();</script>`
