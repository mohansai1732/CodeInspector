import {test} from 'node:test'
import assert from 'node:assert/strict'
import {github} from '../web/github.js'
import {importSnapshot,snapshot} from '../web/core.js'
import {setupRows,setupBanner,setupDialog,setupList} from '../web/setup.js'

const name='owner/first'
async function scan(overrides={}){
  const data={
    '':{id:51,full_name:name,default_branch:'main',has_issues:true},
    '/branches/main':{protected:true},
    '/actions/runs':{workflow_runs:[{name:'Tests',id:1,conclusion:'success'}]},
    '/commits/main/check-runs':{check_runs:[]},
    '/issues':[], '/dependabot/alerts':[], '/code-scanning/alerts':[], '/secret-scanning/alerts':[],
    ...overrides
  }
  const calls=[]
  const api=github('mock-token',async(url,init)=>{
    const leaf=new URL(url).pathname.slice(('/repos/'+name).length)
    calls.push([leaf,init.method])
    const response=data[leaf]
    return response instanceof Response?response:Response.json(response)
  })
  const [report]=importSnapshot(snapshot([await api.scan(name)]))
  return {report,calls}
}

test('setup uses existing reads and does not treat zero alerts as a disabled feature',async()=>{
  const {report,calls}=await scan()
  assert.equal(calls.length,8)
  assert(calls.every(([,method])=>method==='GET'))
  const rows=setupRows(report)
  assert.equal(rows.length,5)
  assert(rows.every(r=>r.label==='Readable'))
  assert.match(setupBanner([report]),/GitHub sources connected/)
  assert.doesNotMatch(setupList(report),/No vulnerabilities|safe to deploy/i)
})
test('GitHub feature flags, denied reads and temporary outages have different guidance',async()=>{
  const {report,calls}=await scan({
    '':{full_name:name,default_branch:'main',has_issues:false,security_and_analysis:{secret_scanning:{status:'disabled'}}},
    '/dependabot/alerts':new Response('',{status:403}),
    '/code-scanning/alerts':new Response('',{status:503}),
    '/actions/runs':{workflow_runs:[]}
  })
  assert(!calls.some(([path])=>path==='/issues'))
  const states=Object.fromEntries(setupRows(report).map(row=>[row.key,row.label]))
  assert.deepEqual(states,{bug:'Off',dependency:'Check access',code:'Try later',secret:'Off',build:'No runs'})
  assert.match(setupList(report),/Dependency graph/)
  assert.match(setupList(report),/Features/)
  assert.match(setupBanner([report]),/Improve review coverage/)
})
test('partial reads and rate limits should not prompt unnecessary configuration',async()=>{
  const {report}=await scan({'/code-scanning/alerts':new Response('',{status:429})})
  report.checks.dependency.state='partial'
  const rows=setupRows(report)
  assert.equal(rows.find(r=>r.key==='dependency').label,'Partial')
  assert.equal(rows.find(r=>r.key==='code').label,'Try later')
  assert.doesNotMatch(setupList(report),/enable Dependency graph|Set up → Default/)
})
test('multi-repository setup starts at the first gap and only links to the specified repository',async()=>{
  const {report}=await scan()
  const other=structuredClone(report)
  other.repo='owner/second'
  other.checks.code={state:'error',reason:'access',note:'https://untrusted.invalid'}
  assert.match(setupBanner([report,other]),/data-val="1"/)
  const html=setupDialog([report,other],1)
  assert.match(html,/CodeQL analysis/)
  assert.doesNotMatch(html,/https:\/\/github.com\/owner\/first|untrusted.invalid/)
  const links=setupRows(other).map(row=>row.url)
  const base='https://github.com/owner/second/settings'
  assert.equal(links.filter(link=>link===base+'/security_analysis').length,3)
  assert(links.includes(base+'/actions'))
  assert(links.includes(base))
  assert.equal((html.match(/rel="noopener noreferrer"/g)||[]).length,5)
  for(const repo of ['owner/..','owner/x#y','https://other.invalid','owner/path/a']){
    assert.deepEqual(setupRows({...report,repo}),[])
  }
})
