// The two scripts added to a page that is shown inside the app. The page has no origin (its answer carries a `sandbox` policy), so it reaches nothing: it tells the frame around it, which decides.
// VISIT: a link, a form, a booking. EDIT: which part was clicked, and the words written on it.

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
post({ready:1})})();</script>`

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
