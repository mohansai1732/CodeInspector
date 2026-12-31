import test from 'node:test'
import assert from 'node:assert/strict'
import {answer} from '../web/agent.js'
import {demo} from '../web/demo.js'
test('general definitions require no report or model',async()=>{
  for(const term of ['bug','syntax error','dependency vulnerability','build failure']){
    const r=await answer('What is a '+term+'?',demo())
    assert.equal(r.mode,'general')
    assert.deepEqual(r.refs,[])
  }
})
test('bug question and followups explain the same current evidence',async()=>{
  const reports=demo()
  const first=await answer('what is the bug occurs hwo to resolve it',reports)
  const previous=first.refs[0].item
  assert.equal(previous.kind,'bug')
  for(const q of ['Why did this happen?','How to resolve it?','What caused it?']){
    const r=await answer(q,reports,{previous})
    assert.equal(r.refs[0].item.id,previous.id)
    assert.match(r.text,/Possible explanation/)
    assert.match(r.text,/What to do next/)
    assert.equal((await answer(q,[],{previous})).refs.length,0)
  }
})
test('model adds guidance without receiving the question or title',async()=>{
  const reports=demo(),focus=reports[0].items[0]
  let body
  const r=await answer('how to fix PRIVATE_NOTE',reports,{focus,remote:'gemini',request:async(_,init)=>{
    body=init.body
    return Response.json({text:'Confirm the report [1].',model:'mock'})
  }})
  assert(!body.includes('PRIVATE_NOTE')&&!body.includes(focus.title))
  assert.match(r.text,/Additional guidance/)
  assert(r.text.includes(focus.title))
})
