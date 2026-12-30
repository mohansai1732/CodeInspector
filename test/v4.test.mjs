import test from 'node:test'
import assert from 'node:assert/strict'
import {analyzeFile,eligiblePath,syntaxReview} from '../lib/syntax.mjs'
import {report,snapshot,importSnapshot,check} from '../web/core.js'
import {standaloneReport,withDiagnostics,parseResults} from '../web/diagnostics.js'
import {answer} from '../web/agent.js'
const name='example/widget'
const line='16 vulnerabilities (2 moderate, 12 high, 2 critical)'
const startup='const key = import.meta.env.VITE_CLERK_PUBLISHABLE_KEY;\nif (!key) { throw new Error("private"); }\nconst el=<App/>'
test('one npm event retains all reported counts without copying private log lines',async()=>{
  const r=standaloneReport(name,{runtimeLog:'private\n'+line+'\n'+line})
  assert.equal(r.items.length,1)
  assert.equal(r.items[0].level,'Critical')
  assert.doesNotMatch(JSON.stringify(r),/private/)
  const restored=importSnapshot(snapshot([r]))
  for(const q of ['How many vulnerabilities?','How many high npm vulnerabilities?','What are the critical packages?']){
    const result=await answer(q,restored,{remote:'gemini',request:()=>assert.fail()})
    assert.match(result.text,/16 reported.*2 moderate, 12 high, 2 critical/)
    assert.match(result.text,/does not identify packages/)
  }
})
test('previously generated npm results distinguish direct and indirect packages',()=>{
  const raw={auditReportVersion:2,vulnerabilities:{
    alpha:{isDirect:true,severity:'critical',via:[{title:'sample report'}],fixAvailable:{version:'2.1.0',isSemVerMajor:true}},
    beta:{severity:'moderate',fixAvailable:false}}}
  const r=standaloneReport(name,raw)
  assert.equal(r.items.length,2)
  assert.match(r.items[0].evidence,/Direct dependency.*2.1.0.*major/)
  assert.equal(r.items[1].level,'Medium')
  assert.throws(()=>parseResults(name,{auditReportVersion:2,vulnerabilities:{sample:{severity:'wrong'}}}))
})
test('startup condition and runtime exception are linked in one repository only',async()=>{
  const r=report(name)
  r.items=await analyzeFile(name,'frontend/src/main.jsx',startup)
  assert.equal(r.items.length,1)
  assert.match(r.items[0].evidence,/main.jsx line 2.*deployed value is unknown/)
  assert.doesNotMatch(JSON.stringify(r),/private/)
  r.checks.syntax=check('ok','1 file')
  const log={runtimeLog:'Missing Clerk Publishable Key in .env file\nSome chunks are larger than 500 kB after minification.'}
  const merged=withDiagnostics(r,parseResults(name,log))
  const result=await answer('Why is the screen blank on Render?',importSnapshot(snapshot([merged])))
  assert.deepEqual(result.refs.map(i=>i.item.kind),['runtime','syntax'])
  assert.match(result.text,/same deployment/)
  assert.doesNotMatch((await answer('Why is the screen blank on Render?',[r,standaloneReport('another/project',log)])).text,/same deployment/)
})
test('language-specific parsers and JavaScript control flow checks',async()=>{
  for(const [path,invalid,valid] of [
    ['a.py','def (','print(1)'],['A.java','class A { int =; }','class A {}'],
    ['a.cpp','int main( {','int main(){return 0;}'],['a.json','{','{}'],
    ['a.ts','const x:number="5"','const x:number=5'],
    ['a.tsx','const a=<A x="1" x="2"/>','const a=<A x="1"/>'],
    ['a.js','function f(){return 5;run()}','const s="return 5;run()"'],
    ['a.mjs','let x=n/0','// let x=n/0']
  ]){
    assert(eligiblePath(path))
    assert.equal((await analyzeFile(name,path,invalid)).length,1,path)
    assert.deepEqual(await analyzeFile(name,path,valid),[],path)
  }
  assert(!eligiblePath('web/dist/app.js'))
})
test('GitHub tree to dashboard checks 37 files and reuses only unchanged scoped results',async()=>{
  let blobs=0
  const tree=Array.from({length:37},(_,i)=>({path:'app/'+i+'.jsx',sha:i.toString(16).padStart(40,'0'),type:'blob',size:startup.length}))
  const client={async api(url){
    if(url.includes('/trees/'))return {tree}
    blobs++
    return {encoding:'base64',content:Buffer.from(startup).toString('base64')}
  }}
  async function run(scope){
    const r=report(name)
    await syntaxReview(client,{repo:{name,id:1},branch:'main'},r,scope)
    return importSnapshot(snapshot([r]))[0]
  }
  assert.equal((await run('accountA')).items.length,37)
  assert.equal(blobs,37)
  assert.match((await run('accountA')).checks.syntax.note,/37 unchanged/)
  assert.equal(blobs,37)
  tree[0].sha='a'.repeat(40)
  await run('accountA')
  assert.equal(blobs,38)
  await run('accountB')
  assert.equal(blobs,75)
})
