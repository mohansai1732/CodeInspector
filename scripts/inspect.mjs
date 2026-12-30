import {readFile,readdir,lstat} from 'node:fs/promises'
import {join,relative,resolve} from 'node:path'
import {eligiblePath,analyzeFile} from '../lib/syntax.mjs'
import {report,check,rank,snapshot} from '../web/core.js'
import {readLog} from '../web/logs.js'
const [folder,...args]=process.argv.slice(2)
if(!folder)throw Error('Usage: npm run inspect -- FOLDER [--log FILE] [--name owner/repo]')
const root=resolve(folder),arg=k=>args.includes(k)?args[args.indexOf(k)+1]:null
const r=report(arg('--name')||'local/project','Local files')
let checked=0,skipped=0
async function walk(dir){
  for(const entry of await readdir(dir,{withFileTypes:true})){
    if(entry.name.startsWith('.')||['node_modules','dist','build','vendor','coverage'].includes(entry.name))continue
    const file=join(dir,entry.name),path=relative(root,file).replaceAll('\\','/')
    if(entry.isDirectory()){await walk(file);continue}
    if(!entry.isFile()||!eligiblePath(path))continue
    try{
      if((await lstat(file)).size>240000||r.items.length>=3950){skipped++;continue}
      const data=await readFile(file,'utf8')
      if(data.includes('\0')){skipped++;continue}
      r.items.push(...await analyzeFile(r.repo,path,data));checked++
    }catch{skipped++}
  }
}
await walk(root)
r.checks.syntax=check(skipped?'partial':checked?'ok':'skip',checked+' files checked · '+skipped+' skipped')
if(arg('--log')){
  const log=readLog(r.repo,await readFile(arg('--log'),'utf8'))
  r.items.push(...log.items)
  r.checks.runtime=log.status
}
r.items.sort(rank)
console.log(JSON.stringify(snapshot([r]),null,2))
