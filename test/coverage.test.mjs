import test from 'node:test'
import assert from 'node:assert/strict'
import {readFile} from 'node:fs/promises'
import {spawnSync} from 'node:child_process'
import {allItems,compare,evidenceURL,importSnapshot,snapshot,report} from '../web/core.js'
import {github,review,ciResult,pollMinutes} from '../web/github.js'
import {profile,localBrief} from '../web/brief.js'
import {answer} from '../web/agent.js'
import {diagnostics,parseResults,withDiagnostics,standaloneReport} from '../web/diagnostics.js'
import {validateTask,route} from '../lib/ai.mjs'

const repo='team/app', path='/repos/'+repo
const example=async name=>JSON.parse(await readFile(new URL('../examples/'+name,import.meta.url),'utf8'))
function mock(custom,token=''){
  const calls=[]
  const client=github(token,async(raw,init)=>{
    const url=new URL(raw),leaf=url.pathname.slice(path.length)
    calls.push({url,init,leaf})
    const response=custom?.(leaf,url,init)
    if(response)return response
    const data={
      '':{full_name:repo,default_branch:'main',has_issues:true},
      '/branches/main':{protected:true},'/actions/runs':{workflow_runs:[{name:'Tests',id:2,conclusion:'success'}]},
      '/commits/main/check-runs':{check_runs:[]},'/issues':[], '/secret-scanning/alerts':[],
      '/dependabot/alerts':[],'/code-scanning/alerts':[]
    }[leaf]
    return Response.json(data,{headers:{etag:'"version-one"'}})
  })
  return {client,calls}
}

test('existing alerts retain reference only and request hidden values',async()=>{
  const {client,calls}=mock(leaf=>leaf==='/secret-scanning/alerts'?Response.json([
    {number:7,state:'open',secret:'RAW_MOCK_VALUE',resolution_comment:'PRIVATE',secret_type:'PRIVATE'},
    {number:9,state:'resolved',secret:'RAW_MOCK_VALUE'}]):null,'mock-token')
  const r=await client.scan(repo)
  assert.equal(calls.find(x=>x.leaf==='/secret-scanning/alerts').url.searchParams.get('hide_secret'),'true')
  assert.equal(r.checks.secret.state,'ok')
  assert.equal(r.items.length,1)
  assert.equal(evidenceURL(r.items[0]),'https://github.com/team/app/security/secret-scanning/7')
  assert(!/RAW_MOCK_VALUE|PRIVATE|mock-token/.test(JSON.stringify(snapshot([r]))))
  const p=profile(r.items).payload
  assert.equal(route(validateTask(p)),'flash')
  assert.equal((await answer('Explain the credential alert',[r])).refs[0].item.kind,'secret')
})
test('commit checks retain only the failed result and mark unfinished work partial',async()=>{
  const {client}=mock(leaf=>leaf==='/commits/main/check-runs'?Response.json({check_runs:[
    {id:21,conclusion:'timed_out',name:'Test app',output:{annotations_count:7,text:'UNNEEDED_LOG'}},
    {id:23,conclusion:'success',name:'Build'},
    {id:24,conclusion:null,name:'Pending'}
  ]}):null)
  const r=await client.scan(repo)
  assert.equal(r.checks.ci.state,'partial')
  assert.equal(r.items.length,1)
  assert.equal(r.items[0].kind,'ci')
  assert(!JSON.stringify(r).includes('UNNEEDED_LOG'))
  assert.equal(profile(r.items).payload.groups[0].category,'test_failure')
  assert.equal(ciResult(repo,[],'main').items.length,0)
})
test('pagination preserves filters and deduplicates issues',async()=>{
  const row=number=>({number,title:'Example',state:'open'})
  const {client,calls}=mock((leaf,url)=>{
    if(leaf!=='/issues')return
    if(url.searchParams.get('page'))return Response.json([row(1),row(2)])
    return Response.json([row(1)],{headers:{link:'<'+url.href+'&page=2>; rel="next"'}})
  })
  const r=await client.scan(repo)
  assert.deepEqual(r.items.map(i=>i.key),['1','2'])
  assert.equal(r.checks.bug.state,'ok')
  assert.equal(calls.filter(x=>x.leaf==='/issues').length,2)
})
test('off-origin links, changed filters and paths fail closed on partial reads',async()=>{
  for(const next of ['https://example.invalid/repos/team/app/issues','https://api.github.com/repos/team/app/issues?state=closed','https://api.github.com/user/repos']){
    const {client,calls}=mock(leaf=>leaf==='/issues'?Response.json([{number:1,title:'Example',state:'open'}],{headers:{link:'<'+next+'>; rel="next"'}}):null,'mock-token')
    const result=await client.scan(repo)
    assert.equal(result.checks.bug.state,'partial')
    assert.equal(result.items.length,1)
    assert.equal(calls.length,8)
    assert(calls.every(c=>c.url.origin==='https://api.github.com'&&c.url.pathname.startsWith(path)))
  }
})
test('four-page cap prevents an unbounded sequence of result pages',async()=>{
  const {client,calls}=mock((leaf,url)=>{
    if(leaf!=='/issues')return
    const next=new URL(url),n=Number(next.searchParams.get('page')||1)
    next.searchParams.set('page',String(n+1))
    return Response.json([{number:n,state:'open',title:'Issue '+n}],{headers:{link:'<'+next.href+'>; rel="next"'}})
  })
  const r=await client.scan(repo)
  assert.equal(calls.filter(c=>c.leaf==='/issues').length,4)
  assert.equal(r.items.length,4)
  assert.equal(r.checks.bug.state,'partial')
})
test('conditional requests reuse normalized results only in the same client',async()=>{
  const {client,calls}=mock((leaf,url,init)=>init.headers['If-None-Match']==='"version-one"'?new Response(null,{status:304}):null)
  const a=await client.scan(repo),b=await client.scan(repo)
  assert.deepEqual(b.checks,a.checks)
  assert.equal(calls.filter(c=>c.init.headers['If-None-Match']).length,5)
  assert.equal(compare([a],[b]).added.length,0)
  const other=mock()
  await other.client.scan(repo)
  assert(!other.calls.some(c=>c.init.headers['If-None-Match']))
  assert.equal(pollMinutes(8,false),65)
})
test('provider backoff stops repeated GitHub requests and reports gaps',async()=>{
  const {client,calls}=mock(leaf=>leaf==='/branches/main'?new Response('',{status:429,headers:{'retry-after':'60'}}):null)
  const {reports,errors}=await review(client,[repo,'team/another'])
  assert.equal(calls.length,2)
  assert.equal(reports[0].checks.ci.state,'error')
  assert.equal(errors.length,1)
  assert.match(errors[0].message,/rate limit/i)
})
test('ESLint warnings and errors omit absolute paths and messages',async()=>{
  const lint=await example('lint.json')
  lint[0].filePath='C:\\PRIVATE\\client\\checkout.js'
  lint[0].messages[0].message='PRIVATE_BODY'
  const r=standaloneReport(repo,lint)
  assert.deepEqual(r.items.map(i=>i.level),['Medium','Low'])
  assert(!JSON.stringify(r).includes('PRIVATE'))
  assert.match(r.items[0].evidence,/checkout.js line 26/)
  assert.equal(profile(r.items).payload.groups[0].category,'lint_failure')
  assert.equal((await answer('Explain ESLint errors',[r])).refs[0].item.kind,'diagnostic')
})
test('Jest and Vitest failures, skipped cases and suite failures',async()=>{
  const raw=await example('tests.json')
  raw.testResults[0].assertionResults.push({status:'pending'})
  raw.testResults[0].assertionResults[1].failureMessages=['DO_NOT_SEND']
  raw.testResults.push({name:'setup.js',status:'failed',assertionResults:[]})
  const r=standaloneReport(repo,raw)
  assert.equal(r.items.length,2)
  assert(!JSON.stringify(r).includes('DO_NOT_SEND'))
  assert.equal(r.checks.diagnostic.state,'partial')
  assert.equal(r.items[1].level,'High')
  assert.throws(()=>diagnostics(repo,{...raw,numFailedTests:20}),/missing/)
  assert.throws(()=>diagnostics(repo,{testResults:[{}]}))
})
test('existing SARIF can coexist with tests and excludes untrusted file contents',async()=>{
  const raw=await example('review.sarif')
  const row=raw.runs[0].results[0]
  row.level='error'
  row.locations[0].physicalLocation.artifactLocation.uri='https://hostname.invalid/PRIVATE/file.js?PRIVATE'
  row.message.text='PRIVATE body'
  raw.runs[0].results.push({...row,kind:'pass'},{...row,suppressions:[{status:'accepted'}]})
  const base=standaloneReport(repo,await example('tests.json'))
  const r=withDiagnostics(base,parseResults(repo,raw))
  assert.equal(r.items.length,2)
  assert.equal(r.checks.analysis.state,'ok')
  assert(!/PRIVATE|hostname/.test(JSON.stringify(r)))
  assert.equal((await answer('Which SARIF finding should I review?',[r])).refs[0].item.kind,'analysis')
  assert.equal(route(profile(r.items).payload),'flash')
  assert.equal(importSnapshot(snapshot([r]))[0].items.length,2)
  assert.throws(()=>parseResults(repo,{version:'2.1.0',runs:[{}]}))
  assert.throws(()=>withDiagnostics(report('team/other'),parseResults(repo,raw)))
})
test('bounded diagnostics and grouped local review keep prior uncertainty visible',async()=>{
  const raw=await example('tests.json')
  raw.testResults[0].assertionResults=Array.from({length:630},(_,i)=>({status:'failed',title:'Example '+i}))
  const r=standaloneReport(repo,raw)
  assert.equal(r.checks.diagnostic.state,'partial')
  assert.equal(r.items.length,500)
  r.items[0].stale=true
  const local=localBrief(allItems([r]))
  assert.match(local.text,/498 similar/)
  assert.equal(local.refs.length,1)
  assert.equal(profile(r.items).payload.groups[0].count,499)
})
test('CLI accepts an offline report and falls back with no keys',()=>{
  const run=spawnSync(process.execPath,['cli.mjs','--diagnostics','examples/tests.json','--ai','gemini'],
    {encoding:'utf8',env:{...process.env,GOOGLE_API_KEY:'',GEMINI_API_KEY:'',GH_TOKEN:''}})
  assert.equal(run.status,0)
  assert.match(run.stderr,/Google key is missing/)
  assert.match(run.stdout,/final item/)
  assert.match(run.stdout,/Local review/)
})
test('total_count bigger than the returned rows is partial without a Link header',async()=>{
  const {client}=mock(leaf=>leaf==='/commits/main/check-runs'?Response.json({total_count:2,check_runs:[{id:1,conclusion:'success'}]}):null)
  const r=await client.scan(repo)
  assert.equal(r.checks.ci.state,'partial')
})
test('a batch of 12 projects and 6000 test failures produces one compact model request',async()=>{
  const reports=[]
  const raw=await example('tests.json')
  raw.testResults[0].assertionResults=Array.from({length:500},(_,i)=>({status:'failed',title:'PRIVATE test case '+i}))
  for(let j=0;j<12;j++) reports.push(standaloneReport('team/project'+j,raw))
  const restored=importSnapshot(snapshot(reports))
  const items=allItems(restored)
  const {payload}=profile(items)
  assert.equal(items.length,6000)
  assert.equal(validateTask(payload).groups[0].count,6000)
  assert(JSON.stringify(payload).length<180)
  assert(!JSON.stringify(payload).includes('PRIVATE'))
  assert.equal(compare(restored,reports).added.length,0)
})

test('Dependabot follows numeric repository links and keeps cursors, filters and the original endpoint',async()=>{
  const row=number=>({number,state:'open'})
  const {client,calls}=mock((leaf,url)=>{
    if(!leaf)return Response.json({full_name:repo,id:512,default_branch:'main'})
    if(leaf!=='/dependabot/alerts')return
    assert.equal(url.searchParams.get('state'),'open')
    assert.equal(url.searchParams.get('per_page'),'100')
    const cursor=url.searchParams.get('after')
    if(cursor==='second==')return Response.json([row(200),row(201)])
    const start=cursor==='first+/'?101:1
    const next=start===1?'first%2B%2F':'second%3D%3D'
    return Response.json(Array.from({length:100},(_,i)=>row(start+i)),{headers:{
      link:'<https://api.github.com/repositories/512/dependabot/alerts?per_page=100&state=open&after='+next+'>; rel="next"'
    }})
  },'mock-token')
  const r=await client.scan(repo)
  assert.equal(r.checks.dependency.state,'ok')
  assert.equal(r.items.length,201)
  assert.equal(calls.filter(c=>c.leaf==='/dependabot/alerts').length,3)
  assert(calls.every(c=>c.url.pathname.startsWith(path)))
})
test('pagination rejects changed repository IDs, endpoints and filters without dropping the first page',async()=>{
  for(const next of ['513/dependabot/alerts?state=open','512/issues?state=open','512/dependabot/alerts?state=closed']){
    const {client,calls}=mock(leaf=>{
      if(!leaf)return Response.json({full_name:repo,id:512,default_branch:'main'})
      if(leaf==='/dependabot/alerts')return Response.json([{number:1,state:'open'}],{headers:{
        link:'<https://api.github.com/repositories/'+next+'&per_page=100&after=abc>; rel="next"'
      }})
    },'mock-token')
    const r=await client.scan(repo)
    assert.equal(r.checks.dependency.state,'partial')
    assert.match(r.checks.dependency.note,/could not be verified/)
    assert.equal(r.items.length,1)
    assert.equal(calls.length,8)
  }
})
test('a rate limit after the first page explains why totals are partial',async()=>{
  const {client}=mock((leaf,url)=>{
    if(leaf!=='/dependabot/alerts')return
    if(url.searchParams.has('after'))return new Response(null,{status:429})
    return Response.json([{number:1,state:'open'}],{headers:{link:'<'+url.href+'&after=abc>; rel="next"'}})
  },'mock-token')
  const r=await client.scan(repo)
  assert.equal(r.checks.dependency.state,'partial')
  assert.match(r.checks.dependency.note,/rate limit/)
  assert.equal(r.items.length,1)
})
