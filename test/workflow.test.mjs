import test from 'node:test'
import assert from 'node:assert/strict'
import {runReview} from '../lib/review-graph.mjs'
import {runChain} from '../frontend/chain-runtime.js'

for(const enabled of [false,true]){
  test('review routes static parsing once when enabled='+enabled,async()=>{
    const calls=[]
    const report={items:[]}
    const api={prepareScan:async name=>({
      report,delivery:()=>calls.push('delivery'),issues:()=>calls.push('issues'),
      alerts:()=>calls.push('alerts'),finish:()=>{calls.push('finish');return report}
    })}
    assert.equal(await runReview(api,'owner/app',enabled?r=>{
      assert.equal(r,report)
      calls.push('syntax')
    }:null),report)
    assert.deepEqual(calls,['delivery','issues','alerts',...enabled?['syntax']:[],'finish'])
  })
}
test('graph keeps concurrent reviews separate',async()=>{
  const api={prepareScan:async name=>({
    delivery(){},issues(){},alerts(){},finish:()=>name
  })}
  const names=['a/app','b/app']
  assert.deepEqual(await Promise.all(names.map(n=>runReview(api,n))),names)
})
test('LangChain stops before composition on retrieval failure',async()=>{
  let called=false
  await assert.rejects(runChain(()=>{throw Error('missing')},()=>{called=true}),/missing/)
  assert.equal(called,false)
})
