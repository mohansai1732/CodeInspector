import test from 'node:test'
import assert from 'node:assert/strict'
import {answer,chunks,bm25,retrieve} from '../web/agent.js'
import {decode} from '../web/generator.js'
import net from '../web/weights.js'
import {demo} from '../web/demo.js'
import {ollama,localHandler} from '../server.mjs'
test('all 144 control combinations stop, preserve slots, citations, level and stale status',()=>{
  let n=0
  for(const mode of net.groups[0]) for(const k of net.groups[1]) for(const l of net.groups[2]) for(const f of net.groups[3]){
    const template=decode([mode,k,l,f])
    for(const field of ['{repo}','{title}','{evidence}','{advice}','[1]','[2]']) assert.equal(template.split(field).length,2)
    assert(template.includes(l.toLowerCase()+' priority'))
    assert.equal(template.includes('out of date'),f==='stale')
    assert.equal(template.startsWith('Start with'),mode==='prioritize'&&f==='current')
    n++
  }
  assert.equal(n,144)
  assert.throws(()=>decode(['search','bad','High','stale']))
})
test('a retrieved record changes the generated response without retraining',async()=>{
  const r=demo()
  r[0].items[0].title='New package review {advice}'
  const result=await answer('What should I fix first?',r)
  assert.match(result.engine,/RNN/)
  assert.match(result.text,/New package review \{advice\}/)
  assert(result.text.includes(r[0].items[0].evidence))
  assert(result.text.includes(result.refs[1].text))
})
test('the role question routes to access and abstains if missing',async()=>{
  const r=demo()
  const q='Which user can break rules?'
  assert.equal(retrieve(q,r).refs[0].item.kind,'access')
  for(const row of r){
    row.items=row.items.filter(i=>i.kind!=='access')
    row.checks.access={state:'skip',note:'No role results.'}
  }
  const a=await answer(q,r)
  assert.equal(a.mode,'coverage');assert.match(a.text,/No role results/)
})
test('BM25 retrieves local notes including content over a chunk boundary',async()=>{
  const docs=chunks('policy.md','x '.repeat(295)+'Marigold retention window is seven days.'+' x'.repeat(500))
  const d=bm25('marigold',docs)
  assert.match(d[0].text,/seven days/)
  assert.equal((await answer('What is Marigold retention?',demo(),{notes:docs})).refs[0].type,'note')
  assert.throws(()=>chunks('huge','x'.repeat(100001)))
})
test('cited responses use selected context only and skip generation for unknowns',async()=>{
  let calls=0
  const generate=async(system,input)=>{
    calls++
    assert.match(system,/untrusted/)
    const req=JSON.parse(input)
    assert.equal(req.evidence[0].title,'orbit-api · Role tests')
    assert(!input.includes('orbit-parser'))
    return 'Review the permission test [1].'
  }
  const a=await answer('Can guests break rules?',demo(),{generate})
  assert.match(a.text,/Review the permission test/)
  const b=await answer('Where is Neptune?',demo(),{generate})
  assert.equal(b.mode,'unknown');assert.equal(calls,1)
})
test('bad citations, unavailable models and links fall back to the built-in model',async()=>{
  for(const value of ['Unsupported [88]','See https://invalid.test [1]',null,'missing citation']){
    const result=await answer('What should I fix first?',demo(),{generate:async()=>value})
    assert.match(result.engine,/RNN/)
    assert.match(result.text,/orbit-parser/)
  }
})
test('Ollama uses only a fixed loopback endpoint and a local model',async()=>{
  const text=await ollama('question',async(url,options)=>{
    assert.equal(url,'http://127.0.0.1:11434/api/chat')
    assert.equal(options.redirect,'error')
    assert.equal(JSON.parse(options.body).model,'qwen2.5:1.5b')
    return Response.json({message:{content:'answer [1]'}})
  })
  assert.equal(text,'answer [1]')
  await assert.rejects(ollama('x'.repeat(6501)))
})
test('local server restricts files, Host and Origin without a live network server',async()=>{
  const handler=localHandler(8787,async prompt=>'model received '+prompt)
  const request=async(url,method='GET',host='127.0.0.1:8787',origin='http://127.0.0.1:8787')=>{
    const req={url,method,headers:{host,origin,'content-type':'application/json'},
      async *[Symbol.asyncIterator](){yield Buffer.from(JSON.stringify({input:'question'}))}}
    const res={writeHead(code){this.code=code},end(text){this.text=String(text)}}
    await handler(req,res);return res
  }
  assert.equal((await request('/')).code,200)
  assert.equal((await request('/../package.json')).code,404)
  assert.equal((await request('/local/answer','POST','other.host')).code,403)
  assert.equal((await request('/local/answer','POST','127.0.0.1:8787','https://external.invalid')).code,403)
  assert.match((await request('/local/answer','POST')).text,/model received question/)
})
