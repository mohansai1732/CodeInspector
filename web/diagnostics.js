import {readLog,npmReport} from './logs.js'
import {check,clean,finding,validRepo,report} from './core.js'
// JSON results already produced by a team's test or lint tools. No test is run here.
function basename(value){
  return clean(String(value??'').split(/[\\/]/).pop(),90)||'file'
}
function label(n,word){return n+' '+word+(n===1?'':'s')}
export function diagnostics(name,raw){
  if(!validRepo(name))throw Error('Choose a valid repository.')
  let tool,seen=0,failed=0,skipped=0
  const items=[]
  function add(title,text,level='Medium'){
    failed++
    if(items.length<500)items.push(finding(name,'diagnostic',tool+'-'+failed,level,title,text))
  }
  if(Array.isArray(raw)&&raw.length&&raw.every(f=>typeof f?.filePath==='string'&&Array.isArray(f.messages))){
    tool='ESLint'
    for(const f of raw){
      seen++
      for(const m of f.messages){
        if(![1,2].includes(m?.severity))throw Error('Invalid ESLint severity.')
        const location=basename(f.filePath)+(Number.isSafeInteger(m.line)?' line '+m.line:'')
        const rule=clean(m.ruleId||'parser',70)
        add(`Lint ${m.severity===2?'error':'warning'} · ${rule}`,`ESLint reported ${rule} in ${location}. Check this line in the original report.`,m.severity===2?'Medium':'Low')
      }
    }
  }else if(Array.isArray(raw?.testResults)&&raw.testResults.length){
    tool='Test runner'
    for(const file of raw.testResults){
      if(!Array.isArray(file?.assertionResults))throw Error('Expected Jest or Vitest assertion results.')
      let found=false
      for(const a of file.assertionResults){
        if(!['passed','failed','pending','skipped','todo','disabled'].includes(a?.status))throw Error('Invalid test status.')
        seen++
        if(a.status==='failed'){
          found=true
          add('Test failed · '+clean(a.fullName||a.title||'Unnamed test',105),'Failure recorded in '+basename(file.name)+'. Review the assertion in the original report.','High')
        }else if(a.status!=='passed')skipped++
      }
      if(file.status==='failed'&&!found){
        seen++
        add('Test suite failed · '+basename(file.name),'The test runner marked the suite as failed without listing a failed assertion.','High')
      }
    }
    if(!seen)throw Error('The test report contains no decisions.')
    if(Number.isSafeInteger(raw.numFailedTests)&&raw.numFailedTests>failed)throw Error('The report is missing failed test details.')
  }else throw Error('Use ESLint JSON or a Jest or Vitest JSON report.')
  const partial=failed>items.length||skipped>0
  const note=`${tool} · ${label(seen,tool==='ESLint'?'file':'test')} · ${label(failed,'finding')}`+(skipped?' · '+skipped+' skipped':'')+(failed>500?' · showing first 500':'')
  return {items,status:check(partial?'partial':'ok',note)}
}
export function withDiagnostics(r,d){
  if(!d)return r
  if(Array.isArray(d))return d.reduce(withDiagnostics,r)
  const kind=d.kind||'diagnostic'
  if(!['analysis','diagnostic','runtime'].includes(kind)||d.items.some(i=>i.repo!==r.repo||i.kind!==kind))throw Error('Diagnostic repository mismatch.')
  return {...r,items:[...r.items.filter(i=>i.kind!==kind),...d.items],checks:{...r.checks,[kind]:d.status}}
}
export function standaloneReport(name,raw){
  const r=report(name,'Local report')
  for(const k of ['branch','build','ci','dependency','code','secret','access','bug'])r.checks[k]=check('skip','Not included in this local report.')
  return withDiagnostics(r,parseResults(name,raw))
}
// Normalize already generated SARIF 2.1.0 findings. Never load artifact URIs, fixes,
// snippets, message bodies or embedded source files.
export function sarif(name,raw){
  if(!validRepo(name)||raw?.version!=='2.1.0'||!Array.isArray(raw.runs)||!raw.runs.length)
    throw Error('Choose an existing SARIF 2.1.0 report with at least one run.')
  const items=[]
  let count=0,partial=false,ignored=0
  for(const run of raw.runs){
    if(!Array.isArray(run?.results))throw Error('A SARIF run has no results list.')
    if(run.invocations?.some(x=>x?.executionSuccessful===false))partial=true
    const rules=run.tool?.driver?.rules
    for(const row of run.results){
      if(!row||typeof row!=='object'||Array.isArray(row))throw Error('Invalid SARIF result.')
      if(row.kind && !['fail','open','review'].includes(row.kind)){ignored++;continue}
      if(row.baselineState==='absent'||row.suppressions?.some(s=>s?.status==='accepted')){ignored++;continue}
      const rule=Array.isArray(rules)&&Number.isSafeInteger(row.ruleIndex)?rules[row.ruleIndex]:undefined
      const id=clean(row.ruleId||rule?.id||'unidentified rule',80)
      const severity=row.level??rule?.defaultConfiguration?.level??'warning'
      if(!['error','warning','note','none'].includes(severity))throw Error('Unknown SARIF result level.')
      const level=severity==='error'?'High':severity==='warning'?'Medium':'Low'
      const loc=row.locations?.[0]?.physicalLocation
      const line=loc?.region?.startLine
      const file=basename(String(loc?.artifactLocation?.uri||'').split(/[?#]/)[0])
      const where=file==='file'?'':(' in '+file+(Number.isSafeInteger(line)&&line>0?' line '+line:''))
      count++
      if(count<=500)items.push(finding(name,'analysis','sarif-'+count,level,'Reported rule · '+id,
        'The supplied SARIF report lists '+id+where+'. Verify the result in the original report.'))
    }
  }
  partial ||= count>500
  return {items,status:check(partial?'partial':'ok','SARIF · '+label(count,'result')+(ignored?' · '+ignored+' excluded':'')+
    (count>500?' · showing first 500':'')+(partial?' · incomplete':''))}
}
export const parseResults=(name,raw)=>raw?.auditReportVersion===2?npmReport(name,raw):raw?.runtimeLog!==undefined?readLog(name,raw.runtimeLog):raw?.runs?{kind:'analysis',...sarif(name,raw)}:{kind:'diagnostic',...diagnostics(name,raw)}
