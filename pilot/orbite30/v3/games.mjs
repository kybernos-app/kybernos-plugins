// Complete standalone game pages for the arcade screens.
// Node built-ins only. Nothing is written to disk: creator-game/build.mjs
// renders the three frame games in memory, and Orbite 30 is read from its
// shipped HTML. Each page gets a small same-origin parent bridge appended.
import { readFileSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { loadTemplate, renderGame } from '../creator-game/scripts/build.mjs'

const HERE = dirname(fileURLToPath(import.meta.url))
const PILOT_DIR = resolve(HERE, '..')
const CREATOR_DIR = join(PILOT_DIR, 'creator-game')
const ORBITE_FILE = join(PILOT_DIR, 'Orbite-30.html')
const SEED = 42
const LEVEL = 2
const FRAME_GAMES = new Set(['puzzle', 'fusion', 'arcade'])

const cache = new Map()

// Required anchor edits inside the shipped game scripts.
// - Orbite: fixed seed 42 for every round, and finish() reports once per round.
// - Frame games: finish() reports once per round (state 'done' is the guard).
const patchOrbite = (html) => {
  const start = "$('start').onclick=()=>start(crypto.getRandomValues(new Uint32Array(1))[0]);"
  const startFixed = "$('start').onclick=()=>start(42);"
  const finish = "function finish(){screen('end');"
  const finishHooked = "let __arcadeDone=false;function finish(){if(__arcadeDone)return;__arcadeDone=true;if(window.__arcadeEnd)window.__arcadeEnd(score);screen('end');"
  const reset = 'function start(s){reset(s);attempts=0;'
  const resetHooked = 'function start(s){__arcadeDone=false;reset(s);attempts=0;'
  if (!html.includes(start) || !html.includes(finish) || !html.includes(reset)) throw new Error('Orbite-30.html anchor changed')
  return html.replace(start, startFixed).replace(finish, finishHooked).replace(reset, resetHooked)
    .replace("$('new').onclick=()=>$('start').click();", "$('new').onclick=()=>start(crypto.getRandomValues(new Uint32Array(1))[0]);")
}

const patchFrame = (type, html) => {
  const finish = "function finish(n,msg){state='done';update(n,msg);buttons();$('feedback').textContent=puzzle?'Le phare est allumé !':'À toi de battre ce score !'}"
  const hooked = "function finish(n,msg){if(state==='done')return;state='done';update(n,msg);buttons();$('feedback').textContent=puzzle?'Le phare est allumé !':'À toi de battre ce score !';if(window.__arcadeEnd)window.__arcadeEnd(n)}"
  if (!html.includes(finish)) throw new Error('frame finish anchor changed for ' + type)
  return html.replace(finish, hooked)
}

const bridge = (id) => {
  const getCode = id === 'orbite'
    ? "var c='';try{c=String(challenge(seed))}catch(e){}"
    : "var c='';try{c=String(code())}catch(e){}"
  return `<script>
(function(){
'use strict';
var id=${JSON.stringify(id)};
var parentWin=window.parent,here=window.location;
var embedded=false;
try{embedded=parentWin!==window&&parentWin.location.origin===here.origin&&here.origin!=='null'}catch(e){}
function post(msg){if(!embedded)return;try{parentWin.postMessage(msg,here.origin)}catch(e){}}
function join(raw){
 var input=document.getElementById('code'),form=document.getElementById('join');
 if(!input||!form)return;
 input.value=String(raw).trim();
 if(typeof form.requestSubmit==='function')form.requestSubmit();
 else form.dispatchEvent(new Event('submit',{bubbles:true,cancelable:true}));
}
window.addEventListener('message',function(e){
 if(!embedded||e.source!==parentWin||e.origin!==here.origin)return;
 var d=e.data;
 if(!d||typeof d!=='object'||d.type!=='arcade-join'||typeof d.code!=='string')return;
 join(d.code);
});
window.__arcadeEnd=function(n){
 if(!embedded)return;
 var s=Number(n);if(!Number.isFinite(s))s=0;
 ${getCode}
 post({type:'arcade-end',game:id,score:s,code:String(c)});
};
post({type:'arcade-ready',game:id});
})();
</script>`
}

const appendBridge = (html, id) => {
  const js = bridge(id)
  if (!/<\/html>\s*$/i.test(html)) throw new Error('game HTML has no closing html element for ' + id)
  return html.replace(/<\/html>\s*$/i, () => js + '</html>')
}

/**
 * Return a complete standalone HTML page for 'orbite', 'puzzle', 'fusion' or 'arcade'.
 * Throws on any other id (including 'pico').
 * @param {string} id
 * @returns {string}
 */
export function gamePage(id) {
  if (typeof id !== 'string' || !(id === 'orbite' || FRAME_GAMES.has(id))) {
    throw new Error('Unknown game: ' + String(id))
  }
  // Strings are immutable: the cached page may be served repeatedly.
  if (cache.has(id)) return cache.get(id)
  let page
  if (id === 'orbite') {
    const source = readFileSync(ORBITE_FILE, 'utf8')
    page = appendBridge(patchOrbite(source), id)
  } else {
    const template = loadTemplate()
    const engineSource = readFileSync(join(CREATOR_DIR, 'engines', id + '.js'), 'utf8')
    const rendered = renderGame({ type: id, template, engineSource, seed: SEED, level: LEVEL })
    page = appendBridge(patchFrame(id, rendered.html), id)
  }
  cache.set(id, page)
  return page
}

export default gamePage
