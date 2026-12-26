import {readFileSync,writeFileSync} from 'node:fs'
import {join,resolve} from 'node:path'
import {randomUUID} from 'node:crypto'
import {pathToFileURL} from 'node:url'
const read=p=>readFileSync(p,'utf8')
export const bridge=read(new URL('theme.js',import.meta.url))
export function check(html,src){
  const normalize=s=>s.replace(/url\((?:data:font\/woff2;base64,[\w+/=]+|\/kybernos-theme\/vendor\/figtree\/[^)]+)\)/g,'url(font)')
  const styles=[...html.matchAll(/<style\b[^>]*>([\s\S]*?)<\/style>/gi)]
  const errors=[]
  if(styles.length!==1||normalize(styles[0][1])!==normalize(src('screens.css')))errors.push('stylesheet')
  if(!html.includes(src('index.html').split('<body>')[1].split('<script')[0]))errors.push('shell')
  for(const name of ['display.js','app.js','board.js','search.js','icons.js','texts.js']){
    if(!html.includes(`<script data-source="${name}">${src(name).replaceAll('</script','<\\/script')}</script>`))errors.push(name)
  }
  const native=src('comment.js').split('const SURFACES =')[1]?.split('A.retry')[0]
  if(!native||!html.includes(native)||!html.includes(bridge)||/\b(?:id|data-a)=["'](?:theme|toggleTheme)["']/i.test(html))errors.push('Settings')
  return errors
}
export function count(dir){writeFileSync(join(dir,`doctype-${new Date().toISOString().slice(0,10)}-${randomUUID()}.count`),'1\n',{flag:'wx',mode:0o600})}
if(process.argv[1] && import.meta.url===pathToFileURL(resolve(process.argv[1])).href){
  const [file,repo,flag,dir,...extra]=process.argv.slice(2)
  if(!repo||extra.length||(flag!==undefined&&(flag!=='--count-in'||!dir)))throw Error('Expected HTML REPO [--count-in DIR]')
  const errors=check(read(file),name=>read(join(repo,'packages/kybernos-db/screens',name)))
  if(errors.length){console.error('Mismatch:',errors.join(', '));process.exitCode=1}
  else {console.log('ALM sources and Settings bridge present');if(dir)try{count(dir)}catch{console.error('Counter unavailable');process.exitCode=2}}
}
