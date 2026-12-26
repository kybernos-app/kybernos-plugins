import test from 'node:test'
import assert from 'node:assert/strict'
import {bridge,check,count} from './check.mjs'
import {mkdtempSync,readdirSync,readFileSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
const src=n=>({'index.html':'<body><main></main><script>', 'screens.css':'body{}','comment.js':'const SURFACES = native;A.retry'}[n]||n)
const html='<main></main><style>body{}</style>'+['display.js','app.js','board.js','search.js','icons.js','texts.js'].map(n=>`<script data-source="${n}">${n}</script>`).join('')+' native;'+bridge
test('accepts reference',()=>assert.deepEqual(check(html,src),[]))
for(const token of ['<main>', 'body{}','display.js','app.js',bridge,' native;'])test('rejects drift: '+token.slice(0,12),()=>assert.ok(check(html.replace(token,''),src).length))
test('rejects local theme switch',()=>assert.deepEqual(check(html+'<button id="theme">',src),['Settings']))
test('one anonymous marker per check',()=>{const d=mkdtempSync(join(tmpdir(),'doctype-test-'));count(d);count(d);assert.equal(readdirSync(d).length,2);for(const n of readdirSync(d))assert.equal(readFileSync(join(d,n),'utf8'),'1\n')})
