import {applyTests,report,check,rank} from './core.js'
import {dependencyResult,codeResult,buildResult,bugResult,branchResult} from './github.js'

// Fictional records exercise exactly the same normalization and rule engine as the live adapter.
export function demo(now=Date.now()){
  const ago=m=>new Date(now-m*60000).toISOString()
  function sample(name,language,options={}){
    const repo='sample/'+name, r=report(repo,'main',language,now)
    const rows={
      dependency:dependencyResult(repo,options.deps||[]),
      code:codeResult(repo,options.code||[]),
      branch:branchResult(repo,{protected:options.protected!==false},'main'),
      build:buildResult(repo,{workflow_runs:options.runs||[{name:'Tests',workflow_id:1,conclusion:'success'}]},'main'),
      bug:bugResult(repo,options.bugs||[])
    }
    for(const [kind,result] of Object.entries(rows)){
      r.items.push(...result.items)
      r.checks[kind]=check('ok',result.note)
    }
    r.checks.ci=check('ok','Sample commit checks · no failures')
    r.checks.secret=check('ok','No open sample credential alerts')
    const tests=options.tests||[{role:'Guest',action:'edit settings',expected:'deny',actual:'deny'}]
    const reviewed=applyTests(r,{repo,tests,at:ago(26)})
    reviewed.items.sort(rank)
    return reviewed
  }
  const api=sample('orbit-api','TypeScript',{
    deps:[{number:18,state:'open',dependency:{package:{name:'orbit-parser'}},security_advisory:{severity:'critical',ghsa_id:'Sample advisory',summary:'The installed parser version is covered by a dependency advisory'},security_vulnerability:{first_patched_version:{identifier:'4.2.1'}},created_at:ago(12)}],
    tests:[{role:'Guest',action:'edit team settings',expected:'deny',actual:'allow'},{role:'Member',action:'read team settings',expected:'allow',actual:'allow'}],
    bugs:[{number:36,title:'Expired sessions show a blank page',state:'open',created_at:ago(1320)}]
  })
  const web=sample('studio-web','JavaScript',{
    runs:[{id:293,workflow_id:22,name:'Integration tests',run_number:72,conclusion:'failure',created_at:ago(54)}],
    code:[{number:9,state:'open',rule:{description:'Sensitive data in application logs',id:'log-review',security_severity_level:'medium'},tool:{name:'Sample scanner'},most_recent_instance:{location:{path:'src/logger.ts',start_line:42}},created_at:ago(145)}],
    bugs:[{number:89,title:'Profile changes disappear on refresh',state:'open',created_at:ago(1590)}]
  })
  const worker=sample('data-pipeline','Python',{protected:false,
    deps:[{number:12,state:'open',dependency:{package:{name:'batch-utils'}},security_advisory:{severity:'medium',ghsa_id:'Sample advisory',summary:'Review the data importer dependency'},created_at:ago(710)}]})
  const rule=worker.items.find(i=>i.kind==='branch')
  rule.at=ago(320)
  rule.title='Default branch is unprotected'
  api.items.find(i=>i.kind==='dependency').title='Critical dependency in orbit-parser'
  return [api,web,worker]
}
