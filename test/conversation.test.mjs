import test from 'node:test'
import assert from 'node:assert/strict'
import {answer,recentContext} from '../web/agent.js'
import {createAI,dispatchAI} from '../lib/ai.mjs'
import {evidenceAgent} from '../lib/evidence-agent.mjs'
const finding={id:'example',repo:'owner/private-project',title:'Code injection',level:'Critical',kind:'code',
  evidence:'CodeQL · js/code-injection · private-location.js line 26'}
const reports=[{repo:finding.repo,items:[finding],checks:{}}]
test('conversation stays grounded across greetings and verification follow-ups',async()=>{
  const history=[]
  async function ask(q){
    const result=await answer(q,reports,recentContext(history))
    history.push({result})
    return result
  }
  const r=await ask('what is the code injection bug how to resolve it')
  assert.match(r.text,/line 26/)
  assert.match(r.text,/sandbox/)
  assert.equal((await ask('hi')).mode,'social')
  const fix=await ask('how do i resolve it?')
  assert.equal(fix.refs[0].item,finding)
  assert.match(fix.text,/How to resolve/)
  assert.notEqual(fix.text,r.text)
  const check=await ask('How do I verify the fix?')
  assert.match(check.text,/Rerun CodeQL/)
  assert.notEqual(check.text,fix.text)
  const other=await answer('How to resolve it?',[],recentContext(history))
  assert.doesNotMatch(other.text,/private-location/)
})
test('Gemini receives retrieved knowledge and intent but no private evidence',async()=>{
  const bodies=[]
  const ai=createAI({GOOGLE_API_KEY:'fake-key'},async(_,init)=>{
    bodies.push(init.body)
    const text=JSON.parse(init.body).generationConfig.responseSchema?'["guidance"]':'Confirm isolation [1].'
    return Response.json({candidates:[{finishReason:'STOP',content:{parts:[{text}]}}]})
  },Date.now,evidenceAgent)
  const request=async(_,init)=>{
    assert.doesNotMatch(init.body,/private-|SECRET_SENTINEL/)
    const [status,data]=await dispatchAI(ai,'/api/review','POST',init.body)
    return Response.json(data,{status})
  }
  for(const q of ['Why did this happen?','How do I resolve it?','How can I verify this?']){
    const r=await answer(q+' SECRET_SENTINEL',reports,{focus:finding,remote:'gemini',request})
    assert.match(r.engine,/gemini/)
    assert.match(r.text,/line 26/)
  }
  assert.equal(bodies.length,6)
  assert.match(bodies.join(''),/Code injection/)
  assert.doesNotMatch(bodies.join(''),/private-|SECRET_SENTINEL/)
  const general=await answer('What is code injection?',[],{remote:'gemini',request})
  assert.equal(general.mode,'general')
  assert.equal(bodies.length,7)
})
test('unavailable model preserves a useful guide without claiming a finding',async()=>{
  const r=await answer('How do I resolve code injection?',[],{remote:'gemini',request:async()=>{throw Error()}})
  assert.match(r.engine,/unavailable/)
  assert.match(r.text,/sandbox/)
  assert(!r.refs[0].item)
})
