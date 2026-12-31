import test from 'node:test'
import assert from 'node:assert/strict'
import {createAI,dispatchAI} from '../lib/ai.mjs'
import {evidenceAgent} from '../lib/evidence-agent.mjs'
import {profile} from '../web/brief.js'
import {answer} from '../web/agent.js'
import {encode} from '../web/retrieval.js'
import {demo} from '../web/demo.js'

const secret='PRIVATE_SENTINEL'
const item={repo:'private/'+secret,title:secret,id:secret,kind:'build',level:'High',evidence:secret}
const task=profile([item]).payload
const response=text=>Response.json({candidates:[{finishReason:'STOP',content:{parts:[{text}]}}]})
function mock(plan='["delivery","prioritize"]',summary='Review the failed job [1].'){
  const calls=[]
  const engine=createAI({GOOGLE_API_KEY:'mock-google-key'},async(url,init)=>{
    calls.push({url,body:init.body})
    return response(calls.length===1?plan:summary)
  },Date.now,evidenceAgent)
  return {calls,engine}
}
test('real graph routes two model-selected tools, deduplicates and caches',async()=>{
  const {engine,calls}=mock()
  const [a,b]=await Promise.all([engine.review(task),engine.review(task)])
  assert.deepEqual(a,b)
  assert.equal((await engine.review(task)).cached,true)
  assert.equal(calls.length,2)
  assert.match(calls[1].body,/first failed job/)
  assert.match(calls[1].body,/High group/)
  assert.doesNotMatch(JSON.stringify(calls),/PRIVATE_SENTINEL|mock-google-key/)
})
test('model cannot call outside tools or invent references',async()=>{
  for(const plan of ['["shell"]','["coverage"]','[]','["guidance","delivery","prioritize"]','invalid']){
    const {engine,calls}=mock(plan)
    await assert.rejects(engine.review(task))
    assert.equal(calls.length,1)
  }
  const {engine}=mock('["guidance"]','Try this [2].')
  await assert.rejects(engine.review(task))
})
test('free text and nested fields fail before planning',async()=>{
  const {engine,calls}=mock()
  for(const data of [{...task,notes:secret},{...task,groups:[{...task.groups[0],code:secret}]},
    {...task,groups:[{...task.groups[0],category:secret}]}]){
    assert.equal((await dispatchAI(engine,'/api/review','POST',JSON.stringify(data)))[0],400)
  }
  assert.equal(calls.length,0)
})
test('missing evidence and follow-ups are handled locally',async()=>{
  const reports=demo()
  const first=await answer('Which dependencies need a patch?',reports)
  const previous=first.refs[0].item
  const next=await answer('How do I fix it?',reports,{previous})
  assert.equal(next.refs[0].item.id,previous.id)
  const other=reports.filter(r=>r.repo!==previous.repo)
  const separate=await answer('How do I fix it?',other,{previous})
  assert(!separate.refs.some(r=>r.item?.repo===previous.repo))
  assert.match((await answer('Which exact line caused the build failure?',reports)).text,/does not identify/)
  assert.equal((await answer('What changed between the last two commits?',reports)).mode,'unknown')
})
test('local embeddings relate maintenance paraphrases',()=>{
  const sim=(a,b)=>encode(a).reduce((s,x,i)=>s+x*encode(b)[i],0)
  assert(sim('obsolete module','library update')>sim('obsolete module','branch rules'))
  assert.equal(encode('xyzzy'),null)
})
test('planner failure retains the retrieved local answer',async()=>{
  const {engine}=mock('["invalid"]')
  const result=await answer('Which dependencies need a patch?',demo(),{remote:'gemini',request:async(_,init)=>{
    const [status,data]=await dispatchAI(engine,'/api/review','POST',init.body)
    return Response.json(data,{status})
  }})
  assert.match(result.engine,/Local/)
  assert.equal(result.refs[0].item.kind,'dependency')
})
test('LangChain rejects a generated response with nonexistent references',async()=>{
  const result=await answer('Which dependencies need a patch?',demo(),{remote:'gemini',
    request:async()=>Response.json({text:'Unsupported [999]',model:'mock'})})
  assert.doesNotMatch(result.text,/Unsupported/)
  assert.equal(result.refs[0].item.kind,'dependency')
})
