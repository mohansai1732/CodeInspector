import test from 'node:test'
import assert from 'node:assert/strict'
import {readFile,mkdtemp,rm} from 'node:fs/promises'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {execFileSync,spawnSync} from 'node:child_process'
import {parseTarget,applyTests,allItems,compare,preserve,importSnapshot,snapshot,evidenceURL,validRepo,levels,count} from '../web/core.js'
import {demo} from '../web/demo.js'
import {github,review,buildResult,branchResult} from '../web/github.js'
import {gateStatus} from '../cli.mjs'
import {esc} from '../web/ui.js'
const repo='owner/demo'
const token='github_pat_exampleTransportOnly'
const testTime='2026-01-01T00:00:00Z'
function adapter(opts={}){
  const calls=[]
  const client=github(opts.auth?token:'',async (url,init)=>{
    calls.push({url,init})
    const u=new URL(url)
    const path=u.pathname, leaf=path.slice(('/repos/'+repo).length)
    if(opts.fail===leaf)return new Response('denied',{status:opts.status||403,headers:opts.headers})
    if(opts.offline)throw Error('upstream details')
    const responses={
      '':{full_name:repo,default_branch:'main',language:'JavaScript',has_issues:true},
      '/branches/main':{protected:opts.protected??false},
      '/commits/main/check-runs':{check_runs:[]},
      '/secret-scanning/alerts':[],
      '/actions/runs':{workflow_runs:opts.runs||[]},
      '/issues':[{title:'Bug',number:15,state:'open'},{number:6,state:'open',pull_request:{}}],
      '/dependabot/alerts':[{state:'open',number:44,dependency:{package:{name:'sample-parser'}},security_advisory:{severity:'critical',summary:'Update needed'},security_vulnerability:{first_patched_version:{identifier:'2.1.0'}}}],
      '/code-scanning/alerts':[{state:'open',number:7,rule:{id:'warning',description:'Logging alert',severity:'error'},most_recent_instance:{location:{path:'demo.js',start_line:14}}}]
    }
    const data=path.startsWith('/user')?[{full_name:repo},{full_name:'owner/old',archived:true}]:responses[leaf]
    if(data===undefined) throw new Error('Unexpected request')
    return Response.json(data,{headers:opts.more===leaf?{link:'<https://api.github.com/...>; rel="next"'}:{}})
  })
  return {client,calls}
}
test('demo exercises every source with eight ranked items',()=>{
  const rows=allItems(demo())
  assert.deepEqual(levels.map(l=>count(rows,l)),[1,2,3,2])
  assert.equal(new Set(rows.map(r=>r.kind)).size,6)
  assert.equal(rows[0].level,'Critical')
})
test('only valid owner/name and github.com URLs resolve',()=>{
  assert.equal(parseTarget('https://github.com/owner/demo.git/'),repo)
  for(const value of ['owner/..','x/y#z','https://invalid.test/a/b','a/.','hello/../a','/arbitrary','a/b?token=x','user//', 'owner/%2f'])assert.throws(()=>parseTarget(value))
  assert.equal(validRepo('a/b.c-42'),true)
})
test('public lookup filters archived repositories and avoids restricted reads',async()=>{
  const {client,calls}=adapter()
  assert.deepEqual(await client.list('owner'),[repo])
  const report=await client.scan(repo)
  assert.equal(report.checks.dependency.state,'skip')
  assert.equal(report.checks.code.state,'skip')
  assert.equal(report.items.length,3)
  assert.equal(calls.length,6)
  assert.equal(report.checks.secret.state,'skip')
  assert.equal(report.checks.ci.state,'ok')
  for(const {url,init} of calls){
    assert.equal(new URL(url).host,'api.github.com')
    assert.equal(init.method,'GET');assert.equal(init.headers.Authorization,undefined)
    assert.equal(init.redirect,'error');assert.equal(init.credentials,'omit')
  }
})
test('authorized reads normalize both alert feeds and retain no credential',async()=>{
  const {client,calls}=adapter({auth:true})
  const r=await client.scan(repo)
  assert.equal(calls.length,8)
  assert.equal(r.checks.secret.state,'ok')
  assert(calls.some(c=>c.url.endsWith('/secret-scanning/alerts?state=open&hide_secret=true&per_page=100')))
  assert.equal(r.items[0].level,'Critical')
  assert.match(r.items[0].evidence,/2\.1\.0/)
  assert.match(r.items[1].evidence,/demo.js line 14/)
  assert.equal(evidenceURL(r.items[0]),'https://github.com/owner/demo/security/dependabot/44')
  assert.equal(JSON.stringify(r).includes(token),false)
  for(const call of calls){
    assert.equal(call.init.headers.Authorization,'Bearer '+token)
    assert.equal(new URL(call.url).origin,'https://api.github.com')
    assert.equal(call.init.method,'GET')
  }
})
test('denied access never becomes an empty successful result',async()=>{
  const {client}=adapter({auth:true,fail:'/code-scanning/alerts'})
  const r=await client.scan(repo)
  assert.equal(r.checks.code.state,'error')
  assert.equal(r.checks.bug.state,'ok')
  assert.equal(gateStatus([r]).status,2)
})
test('rate limits and transport errors are explicit and sanitized',async()=>{
  await assert.rejects(adapter({fail:'',status:403,headers:{'x-ratelimit-remaining':'0'}}).client.scan(repo),/rate limit/)
  await assert.rejects(adapter({offline:true}).client.scan(repo),/unreachable/)
  await assert.rejects(adapter({fail:'',status:401}).client.scan(repo),/token/)
})
test('partial pages cannot resolve unseen findings',async()=>{
  const r=await adapter({more:'/issues'}).client.scan(repo)
  assert.equal(r.checks.bug.state,'partial')
  const next={...r,items:r.items.filter(i=>i.kind!=='bug')}
  assert.equal(compare([r],[next]).unknown.length,1)
  assert.equal(preserve([r],[next])[0].items.at(-1).stale,true)
})
test('a failed repository refresh retains stale results',async()=>{
  const current=await adapter().client.scan(repo)
  const {reports,errors}=await review(adapter({offline:true}).client,[repo],{previous:[current]})
  assert.equal(errors.length,1);assert(reports[0].items.every(i=>i.stale))
  assert.equal(compare([current],reports).cleared.length,0)
})
test('a successful newer workflow supersedes an older failure',()=>{
  const ok={name:'Tests',workflow_id:1,id:3,conclusion:'success',created_at:testTime}
  const failure={...ok,id:1,created_at:'2025-12-31',conclusion:'failure'}
  for(const runs of [[ok,failure],[failure,ok]]) assert.equal(buildResult(repo,{workflow_runs:runs},'main').items.length,0)
  assert.equal(buildResult(repo,{workflow_runs:[failure]},'main').items.length,1)
  assert.equal(buildResult(repo,{workflow_runs:[{...ok,conclusion:null}]},'main').partial,true)
  assert.throws(()=>branchResult(repo,{},'main'))
})
test('permission tests detect unexpected grants and unexpected denials',()=>{
  const r=demo()[0]
  const data={repo:r.repo,tests:[
    {role:'Guest',action:'edit account',expected:'deny',actual:'allow'},
    {role:'Member',action:'edit account',expected:'allow',actual:'deny'},
    {role:'Owner',action:'edit account',expected:'allow',actual:'allow'}
  ]}
  const result=applyTests(r,data)
  assert.deepEqual(result.items.filter(i=>i.kind==='access').map(i=>i.level),['High','Medium'])
  assert.throws(()=>applyTests(r,{...data,repo:'wrong/test'}))
  assert.throws(()=>applyTests(r,{...data,tests:[...data.tests,...data.tests]}))
  assert.throws(()=>applyTests(r,{...data,tests:[{...data.tests[0],actual:true}]}))
  assert.throws(()=>applyTests(r,{...data,tests:[]}))
})
test('no repeated alert for identical evidence, but detect new, changed and cleared items',()=>{
  const a=demo(100000000), b=demo(100000000)
  assert.equal(compare(a,b).added.length,0)
  b[0].items[0].evidence='Updated advisory'
  assert.equal(compare(a,b).added.length,1)
  b[0].items.shift()
  assert.equal(compare(a,b).cleared.length,1)
})
test('import drops external URLs and rejects invalid kinds and duplicate IDs',()=>{
  const s=snapshot(demo())
  s.reports[0].items[0].url='https://invalid.test'
  const r=importSnapshot(s)
  assert(!JSON.stringify(r).includes('invalid.test'))
  assert.equal(allItems(r).length,8)
  s.reports[0].items[0].kind='__proto__'
  assert.throws(()=>importSnapshot(s))
  const t=snapshot(demo())
  t.reports[0].items.push(t.reports[0].items[0])
  assert.throws(()=>importSnapshot(t))
  assert.equal(esc('<img src="x">'),'&lt;img src=&quot;x&quot;&gt;')
})
test('CLI exports a private snapshot and can read it back without GitHub',async()=>{
  const dir=await mkdtemp(join(tmpdir(),'codeinspector-'))
  try{
    const path=join(dir,'example.json')
    execFileSync(process.execPath,['cli.mjs','--demo','--out',path])
    assert.equal(importSnapshot(JSON.parse(await readFile(path))).length,3)
    const out=execFileSync(process.execPath,['cli.mjs','--input',path,'--ask','Who can break the rules?'],{encoding:'utf8'})
    assert.match(out,/Expected deny, observed allow/)
    const gate=spawnSync(process.execPath,['cli.mjs','--input',path,'--gate'],{encoding:'utf8'})
    assert.equal(gate.status,1);assert(!gate.stdout.includes('orbit-api'))
    assert.equal(spawnSync(process.execPath,['cli.mjs','--demo','--out',path]).status,2)
  }finally{await rm(dir,{recursive:true,force:true})}
})
