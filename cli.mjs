#!/usr/bin/env node
import {parseArgs} from 'node:util'
import {execFile} from 'node:child_process'
import {readFile,writeFile,lstat} from 'node:fs/promises'
import {setTimeout as delay} from 'node:timers/promises'
import {pathToFileURL} from 'node:url'
import {settings} from './lib/config.mjs'
import {createAI} from './lib/ai.mjs'
import {profile,localBrief} from './web/brief.js'
import {parseResults,withDiagnostics,standaloneReport} from './web/diagnostics.js'
import {github,review,pollMinutes} from './web/github.js'
import {applyTests,allItems,snapshot,compare,importSnapshot,preserve,validRepo,levels} from './web/core.js'
import {answer,chunks} from './web/agent.js'
import {demo} from './web/demo.js'
const help=`CodeInspector · Node 22+
node cli.mjs owner/repo [owner/repo ...] [--watch] [--out report.private.json]
node cli.mjs --demo --ask "What should I fix first?"
node cli.mjs --input report.private.json --tests roles.json --notes policy.md
node cli.mjs --diagnostics tests.json --project local/project --ai gemini
--ai gemini uses severity-based routing. --ai grok requires explicit opt-in and may cost money.
Optional: GH_TOKEN in the environment enables private metadata and existing security alerts.
--watch runs until stopped. --gate prints counts only and fails on high-priority items or read errors.
--public skips authenticated reads even when GH_TOKEN is set.`
const readJSON=async file=>JSON.parse(await readFile(file,'utf8'))
function notify(n){
  // Only a count reaches the desktop. No user-supplied strings or shell expansion.
  if(!Number.isSafeInteger(n)||n<1)return
  const text=n+' new or changed findings. Check CodeInspector.'
  const run=(tool,args)=>execFile(tool,args,{timeout:9000,windowsHide:true},err=>{if(err)console.error('Desktop notifications unavailable. See this terminal for updates.')})
  if(process.platform==='darwin')run('osascript',['-e','display notification "'+text+'" with title "CodeInspector"'])
  else if(process.platform==='win32')run('powershell.exe',['-NoProfile','-NonInteractive','-Command',
    "Add-Type -AssemblyName System.Windows.Forms; $n = New-Object System.Windows.Forms.NotifyIcon; $n.Icon = [System.Drawing.SystemIcons]::Information; $n.Visible = $true; $n.ShowBalloonTip(4000, 'CodeInspector', '"+text+"', [System.Windows.Forms.ToolTipIcon]::Info); Start-Sleep -Seconds 5; $n.Dispose()"])
  else run('notify-send',['CodeInspector',text])
}
export function gateStatus(reports,errors=[]){
  const failed=errors.length+reports.flatMap(r=>Object.values(r.checks)).filter(c=>c.state==='error').length
  const high=allItems(reports).filter(i=>levels.indexOf(i.level)<2).length
  return {high,failed,status:failed?2:high?1:0}
}
export async function main(args){
  const {values:o,positionals:names}=parseArgs({args,allowPositionals:true,options:{
    help:{type:'boolean'},watch:{type:'boolean'},demo:{type:'boolean'},public:{type:'boolean'},gate:{type:'boolean'},
    ai:{type:'string'},project:{type:'string'},diagnostics:{type:'string'},input:{type:'string'},out:{type:'string'},ask:{type:'string'},tests:{type:'string'},notes:{type:'string'}
  }})
  const config=settings()
  const service=createAI(config)
  const standalone=!!o.diagnostics&&!names.length&&!o.input&&!o.demo
  if(o.ai&&!['gemini','grok'].includes(o.ai))throw Error('Use --ai gemini or --ai grok.')
  if(o.ai==='grok'&&o.watch)throw Error('Grok is restricted to manual reviews.')
  if(o.help||(!standalone&&!o.demo&&!names.length&&!o.input&&!o.gate)){console.log(help);return 0}
  if(Number(!!o.demo)+Number(!!o.input)+Number(!!names.length)+Number(standalone)!==1||names.length>12||!names.every(validRepo))throw Error('Choose --demo, --input or 1–12 owner/repo names.')
  if(o.watch&&(standalone||o.demo||o.input||o.gate))throw Error('--watch needs live repositories and cannot be used with --gate.')
  if(o.out && !o.out.endsWith('.json')) throw Error('The report filename must end in .json.')
  if(o.out && await lstat(o.out).catch(e=>{if(e.code!=='ENOENT')throw e}))throw Error('Destination exists. Choose a new JSON report filename.')
  const api=github(o.public||!names.length?'':config.GH_TOKEN||'')
  const notes=o.notes?chunks('Project notes',await readFile(o.notes,'utf8')):[]
  let previous=[],written=false,priorErrors=''
  const mins=pollMinutes(names.length,api.authenticated)
  do {
    let current,errors=[]
    if(standalone)current=[standaloneReport(o.project||'local/project',await readJSON(o.diagnostics))]
    else if(o.demo) current=demo()
    else if(o.input) current=importSnapshot(await readJSON(o.input))
    else {
      const result=await review(api,names,{previous})
      current=result.reports
      errors=result.errors
    }
    if(o.diagnostics&&!standalone){
      const repo=o.project||(current.length===1?current[0].repo:null)
      if(!repo||!current.some(r=>r.repo===repo))throw Error('Specify a matching --project owner/repo for this test report.')
      const d=parseResults(repo,await readJSON(o.diagnostics))
      current=current.map(r=>r.repo===repo?withDiagnostics(r,d):r)
    }
    if(o.tests){
      const tests=await readJSON(o.tests)
      if(!current.some(r=>r.repo===tests.repo))throw Error('Test results need a matching repository.')
      current=current.map(r=>r.repo===tests.repo?applyTests(r,tests):r)
    }
    const delta=compare(previous,current)
    const reports=preserve(previous,current)
    const {high,failed,status}=gateStatus(reports,errors)
    if(o.gate){
      console.log(`${high} priority findings, ${failed} failed reads. Open the private dashboard to review coverage and details.`)
      return status
    }
    for(const e of errors)console.error(e.repo+' · '+e.message)
    if(reports.length){
      console.log(`${new Date().toISOString()}   ${allItems(reports).length} findings, ${delta.added.length} new or changed, ${failed} read errors`)
      for(const i of delta.added)console.log(`[${i.level}] ${i.repo} · ${i.title}`)
      for(const r of reports) {
        const gaps=Object.entries(r.checks).filter(([,c])=>c.state!=='ok').map(([k,c])=>k+' '+c.state)
        if(gaps.length)console.log(r.repo+' · '+gaps.join(', '))
      }
      if((o.ask||o.ai)&&(!o.watch||!previous.length||delta.added.length||delta.cleared.length)){
        let result=o.ask?await answer(o.ask,reports,{notes}):localBrief(allItems(reports))
        if(o.ai && (!o.ask||result.refs[0]?.item)){
          const items=o.ask?result.refs.filter(ref=>ref.item).map(ref=>ref.item):allItems(reports)
          const {payload,refs}=profile(items,o.ask?result.mode:'brief',o.ai)
          if(refs.length)try{
            const remote=await service.review(payload)
            result={text:remote.text,refs,engine:remote.model}
          }catch(e){console.error(e.safe?e.message:'Provider unavailable.','Using local review.')}
        }
        console.log(result.engine)
        console.log(result.text)
        result.refs.forEach((ref,j)=>console.log(`[${j+1}] ${ref.title}`))
      }
      if(o.out){
        if(written&&(await lstat(o.out)).isSymbolicLink())throw Error('Refusing to write through a link.')
        await writeFile(o.out,JSON.stringify(snapshot(reports),null,2),{mode:0o600,flag:written?'w':'wx'})
        written=true
      }
    }
    if(!o.watch)return failed?2:0
    if(delta.added.length) notify(delta.added.length)
    if(failed && priorErrors!==String(failed)) console.error('Review incomplete. Check repository permissions and connectivity.')
    priorErrors=String(failed)
    previous=reports
    console.log('Next check in '+mins+' minutes. Press Ctrl+C to stop.')
    await delay(mins*60000)
  }while(o.watch)
}
if(process.argv[1]&&pathToFileURL(process.argv[1]).href===import.meta.url) {
  main(process.argv.slice(2)).then(code=>{process.exitCode=code}).catch(e=>{console.error(process.argv.includes('--gate')?'CodeInspector review failed. Check configuration.':e.message);process.exitCode=2})
}
