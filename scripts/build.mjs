import {readFile,mkdir,writeFile,copyFile} from 'node:fs/promises'
import {fileURLToPath} from 'node:url'
process.chdir(fileURLToPath(new URL('..',import.meta.url)))
const allow=[
  'index.html','jakarta-OFL.txt','jakarta.woff2','portal.css','portal.js','chain-runtime.js','logs.js','account.js','mark.svg','style.css','app.js','core.js','github.js','demo.js','agent.js','retrieval.js','topics.js','knowledge.js',
  'ui.js','setup.js','generator.js','weights.js','sw.js','brief.js','diagnostics.js'
]
const mime={woff2:'font/woff2',js:'text/javascript',html:'text/html; charset=utf-8',svg:'image/svg+xml',ttf:'font/ttf',css:'text/css',txt:'text/plain'}
const assets={}
for(const file of allow)assets['/'+file]=[mime[file.split('.').pop()],(await readFile('web/'+file)).toString('base64')]
const knowledge=await readFile('web/knowledge.js','utf8')
const lib=(await readFile('lib/ai.mjs','utf8')).replace("import {maintenance,goals} from '../web/knowledge.js'",()=>knowledge).replace(/^export /gm,'')
const handler=await readFile('worker/entry.mjs','utf8')
const artifact=lib+'\nconst assets='+JSON.stringify(assets)+'\n'+handler
await mkdir('dist/server',{recursive:true})
await mkdir('dist/.openai',{recursive:true})
await writeFile('dist/server/index.js',artifact)
try{await copyFile('.openai/hosting.json','dist/.openai/hosting.json')}
catch(e){
  if(e.code!=='ENOENT')throw e
  // Standalone releases do not carry a private deployment identity.
  await writeFile('dist/.openai/hosting.json','{}\n')
}
console.log('Built single ESM worker with '+allow.length+' allowlisted assets')
