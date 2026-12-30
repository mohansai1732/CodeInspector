import test from 'node:test'
import assert from 'node:assert/strict'
import {createAI,route,validateTask,dispatchAI} from '../lib/ai.mjs'
import {profile,cloudReview} from '../web/brief.js'
import {localHandler} from '../server.mjs'
import {answer} from '../web/agent.js'
import {demo} from '../web/demo.js'
import {settings} from '../lib/config.mjs'
import {mkdtemp,writeFile,rm} from 'node:fs/promises'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
const conf={GOOGLE_API_KEY:'test-google-not-valid',GROK_API_KEY:'test-grok-not-valid'}
const item={repo:'private/xyz',title:'PRIVATE_TITLE',id:'privateRef',kind:'code',level:'High',evidence:'PRIVATE_PATH_AND_NOTE'}
const task=profile([item]).payload
const standard=profile([{...item,kind:'bug',level:'Low'}]).payload
const reply=(text='Check the first reported item. [1]')=>Response.json({candidates:[{finishReason:'STOP',content:{parts:[{thought:true,text:'Do not render this.'},{text}]}}]})
test('env supports empty placeholders, local values, and process overrides',async()=>{
  const dir=await mkdtemp(join(tmpdir(),'bw-env-'))
  try{
    const file=join(dir,'.env')
    assert.equal(settings({},file).GOOGLE_API_KEY,undefined)
    await writeFile(file,'GOOGLE_API_KEY=fromfile\nGROK_API_KEY=\n')
    assert.equal(settings({},file).GOOGLE_API_KEY,'fromfile')
    assert.equal(settings({GOOGLE_API_KEY:'fromprocess'},file).GOOGLE_API_KEY,'fromprocess')
  }finally{await rm(dir,{recursive:true,force:true})}
})
test('closed categories and counts exclude credentials, prompts, paths, titles and stale findings',()=>{
  const p=profile([item,item,{...item,stale:true}])
  assert.deepEqual(p.payload.groups,[{category:'scanner_alert',severity:'High',count:2}])
  assert(!JSON.stringify(p.payload).includes('PRIVATE'))
  assert(!JSON.stringify(p.payload).includes('private/'))
  assert.throws(()=>validateTask({...task,notes:'secret'}))
  assert.throws(()=>validateTask({...task,groups:[{...task.groups[0],path:'/foo'}]}))
  assert.throws(()=>validateTask({...task,groups:[{category:'custom text',severity:'High',count:1}]}))
  assert.throws(()=>validateTask({...task,groups:new Array(11).fill(task.groups[0])}))
})
test('routes by urgency without automatically escalating to Grok',()=>{
  assert.equal(route(task),'flash')
  assert.equal(route(standard),'lite')
  assert.equal(route(profile([{...item,kind:'build'}]).payload),'lite')
  assert.equal(route(profile([{...item,kind:'secret'}]).payload),'flash')
  assert.equal(route(profile([{...item,kind:'dependency',level:'Critical'}]).payload),'flash')
  assert.equal(route({...task,provider:'grok'}),'grok')
})
test('Google request contract and reference mapping',async()=>{
  const engine=createAI(conf,async(url,init)=>{
    assert.equal(url,'https://generativelanguage.googleapis.com/v1beta/models/gemini-3.8-flash:generateContent')
    assert.equal(init.headers['x-goog-api-key'],conf.GOOGLE_API_KEY)
    assert.equal(init.redirect,'error')
    assert(!init.body.includes(item.evidence));assert(!init.body.includes(conf.GOOGLE_API_KEY))
    assert.match(JSON.parse(init.body).contents[0].parts[0].text,/scanner_alert/)
    return reply()
  })
  const result=await engine.review(task)
  assert.equal(result.model,'gemini-3.8-flash')
  assert.equal(result.text,'Check the first reported item. [1]')
  assert(!JSON.stringify(engine.status()).includes('not-valid'))
})
test('Grok requires a separate switch, manual intent and a valid server configuration',async()=>{
  let n=0
  const fetchMock=async(url,init)=>{
    n++
    assert.equal(url,'https://api.grok.com/v1/responses')
    assert.equal(init.headers.Authorization,'Bearer '+conf.GROK_API_KEY)
    assert.equal(JSON.parse(init.body).store,false)
    return Response.json({status:'completed',output:[{type:'message',role:'assistant',content:[{type:'output_text',text:'Confirm first. [1]'}]}]})
  }
  const grok={...task,provider:'grok'}
  await assert.rejects(createAI(conf,fetchMock).review(grok),/disabled/)
  assert.equal(n,0)
  assert.equal((await createAI({...conf,ENABLE_GROK:'true'},fetchMock).review(grok)).model,'grok-4.3')
  assert.equal(n,1)
})
test('identical in-flight requests are coalesced and the cache expires',async()=>{
  let n=0,t=Date.now()
  const service=createAI(conf,async()=>{n++;return reply()},()=>t)
  await Promise.all(Array.from({length:25},()=>service.review(standard)))
  assert.equal((await service.review(standard)).cached,true)
  assert.equal(n,1)
  t+=601000
  await service.review(standard)
  assert.equal(n,2)
})
test('rate cap and provider cooldown suppress retries without paid failover',async()=>{
  let n=0
  const a=createAI({...conf,ENABLE_GROK:'true'},async(url)=>{
    assert.match(url,/googleapis/);n++;return new Response('do not echo',{status:429,headers:{'retry-after':'120'}})
  })
  await assert.rejects(a.review(task),/rate limit/)
  await assert.rejects(a.review(task),/cooldown/)
  assert.equal(n,1)
  const b=createAI({...conf,GEMINI_LITE_RPD:'1'},async()=>reply())
  await b.review(standard)
  await assert.rejects(b.review({...standard,purpose:'search'}),/limit/)
  const c=createAI({...conf,GEMINI_LITE_RPM:'0'},async()=>reply())
  await assert.rejects(c.review(standard),/limit/)
})
test('missing keys, invalid citations, incomplete output and failures do not disclose request secrets',async()=>{
  const no=await dispatchAI(createAI({}),'/api/review','POST',JSON.stringify(task))
  assert.equal(no[0],503)
  for(const response of [()=>reply('No reference.'),()=>reply('Unsupported [1] [99]'),()=>reply('https://invalid.test [1]'),
    ()=>reply(conf.GOOGLE_API_KEY+' [1]'),()=>new Response(conf.GOOGLE_API_KEY,{status:403}),()=>{throw Error('timeout '+conf.GOOGLE_API_KEY)}]){
    const [status,result]=await dispatchAI(createAI(conf,response),'/api/review','POST',JSON.stringify(task))
    assert(status>=400)
    assert(!JSON.stringify(result).includes(conf.GOOGLE_API_KEY))
  }
})
test('questions retrieve locally and only allowlisted fields reach the server',async()=>{
  let calls=0
  const request=async(url,init)=>{
    calls++
    assert.equal(url,'/api/review')
    assert(!init.body.includes('orbit-parser'))
    assert(!init.body.includes('personal memo'))
    validateTask(JSON.parse(init.body))
    return Response.json({text:'Review the dependency [1]',model:'gemini-3.8-flash'})
  }
  const r=await answer('what should I fix first? personal memo',demo(),{remote:'gemini',request})
  assert.equal(r.refs[0].item.kind,'dependency')
  assert.equal(r.engine,'gemini-3.8-flash')
  await answer('How many findings?',demo(),{remote:'gemini',request})
  await answer('Are all checks safe?',demo(),{remote:'gemini',request})
  await cloudReview([{...item,stale:true}],'brief','gemini',request)
  assert.equal(calls,1)
})
test('server origin checks, endpoint method and private file protection',async()=>{
  const handler=localHandler(8787,undefined,createAI(conf,async()=>reply()))
  const run=async(url,method='GET',origin='http://localhost:8787',body=task)=>{
    const req={url,method,headers:{host:'localhost:8787',origin,'content-type':'application/json'},
      async *[Symbol.asyncIterator](){yield Buffer.from(JSON.stringify(body))}}
    const res={writeHead(code){this.code=code},end(raw){this.body=String(raw)}}
    await handler(req,res)
    return res
  }
  for(const path of ['/.env','/.env.example','/lib/ai.mjs','/../.env','/secret'])assert.equal((await run(path)).code,404)
  assert.equal((await run('/api/review','POST','https://other.invalid')).code,403)
  assert.equal((await run('/api/review','POST',undefined,'x'.repeat(5000))).code,413)
  assert.equal((await run('/api/review','POST')).code,200)
  assert.equal((await run('/api/review')).code,404)
  assert(!(await run('/api/status')).body.includes('not-valid'))
})
test('opt-in Gemini health check tests each model once using only synthetic groups',async()=>{
  const {checkGoogle}=await import('../scripts/check-gemini.mjs')
  const urls=[],messages=[]
  const request=async(url,init)=>{urls.push(url);assert(!init.body.includes('PRIVATE'));return reply()}
  assert.equal(await checkGoogle({},request,m=>messages.push(m)),2)
  assert.equal(urls.length,0)
  assert.equal(await checkGoogle({...conf,ENABLE_GROK:'true'},request,m=>messages.push(m)),0)
  assert.equal(urls.length,2)
  assert.match(urls[0],/gemini-3\.5-flash-lite/)
  assert.match(urls[1],/gemini-3\.8-flash/)
  assert(!messages.join('').includes('test-google'))
})
