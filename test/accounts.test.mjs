import test from 'node:test'
import assert from 'node:assert/strict'
import {createHmac,generateKeyPairSync} from 'node:crypto'
import {createServer} from 'node:http'
import {once} from 'node:events'
import {configuration,accountKey} from '../lib/cloud.mjs'
import {appClient,appSetup} from '../lib/install.mjs'
import {notify,validHook} from '../lib/notify.mjs'
import {service} from '../lib/accounts.mjs'
import {syntaxResult,syntaxReview} from '../lib/syntax.mjs'
import {localHandler} from '../server.mjs'
import {report,importSnapshot,snapshot} from '../web/core.js'
import {profile} from '../web/brief.js'
import {answer} from '../web/agent.js'
const origin='https://demo.invalid'
const env={
  APP_URL:origin,FIREBASE_PROJECT_ID:'example',FIREBASE_API_KEY:'public-web-id',FIREBASE_AUTH_DOMAIN:'example.firebaseapp.com',
  FIREBASE_CLIENT_EMAIL:'svc@example.invalid',FIREBASE_PRIVATE_KEY:'server-only',GITHUB_APP_ID:'50',
  GITHUB_CLIENT_ID:'client',GITHUB_CLIENT_SECRET:'server-only',GITHUB_APP_SLUG:'test-app',GITHUB_PRIVATE_KEY:'server-only',
  GITHUB_WEBHOOK_SECRET:'server-only',RESEND_API_KEY:'server-only',ALERT_FROM:'alerts@example.invalid'
}
const repo={id:41,name:'alice/shop'},email='alice@example.invalid',key=accountKey('alice')
const auth={authorization:'Bearer alice'}
const bug={number:7,state:'open',title:'PRIVATE sample',labels:[{name:'bug'},{name:'Critical'}]}
const choice={uid:'alice',installation:31,login:'alice',ownerId:8,mail:true,subscribedEmail:email,repos:[repo],history:[]}
const finding={ref:7,kind:'bug',level:'Critical',title:'PRIVATE',evidence:'PRIVATE'}
function fixture(){
  const docs=new Map([[key,structuredClone(choice)]])
  const users={alice:{email,emailVerified:true},other:{email:'other@example.invalid',emailVerified:true}}
  const db={
    verify:async uid=>({uid,email:users[uid]?.email,email_verified:users[uid]?.emailVerified,auth_time:Math.floor(Date.now()/1000)}),
    user:async uid=>users[uid],removeUser:async uid=>delete users[uid],
    get:async k=>docs.get(k),
    change:async(k,f)=>{
      const next=f(docs.get(k))
      if(next===null)docs.delete(k)
      else if(next!==undefined)docs.set(k,next)
      return next
    },
    matches:async(k,v)=>[...docs.values()].filter(row=>row[k]===v)
  }
  const sent=[]
  const request=async(url,init)=>{
    if(url==='https://api.resend.com/emails'){
      sent.push({body:JSON.parse(init.body),headers:init.headers})
      return Response.json({id:'accepted'})
    }
    const suffix=new URL(url).pathname.slice(('/repos/'+repo.name).length)
    const data={'':{full_name:repo.name,default_branch:'main'},'/branches/main':{protected:true},
      '/actions/runs':{workflow_runs:[]},'/commits/main/check-runs':{check_runs:[]},'/issues':[bug],
      '/dependabot/alerts':[],'/code-scanning/alerts':[],'/secret-scanning/alerts':[]}
    assert.equal(new URL(url).hostname,'api.github.com')
    return Response.json(data[suffix])
  }
  const client={
    list:async()=>[repo],api:async()=>bug,
    grant:async(row,id)=>{
      if(!row.repos.some(r=>r.id===id))throw Error('not selected')
      return {repo,token:'mock-value',branch:'main'}
    }
  }
  return {db,users,docs,sent,request,client,env}
}
test('only explicitly public client configuration leaves the server',()=>{
  assert.equal(configuration({}).firebase,null)
  const c=configuration(env)
  assert(c.email&&c.install&&c.webhooks)
  assert(!JSON.stringify(c).includes('server-only'))
  assert(!configuration({...env,RESEND_API_KEY:''}).email)
})
test('account access is isolated by UID and only mail requires a verified address',async()=>{
  const ctx=fixture(),api=service(env,ctx)
  await assert.rejects(api.account('me',{},{}),{status:401})
  const other={authorization:'Bearer other'}
  const me=await api.account('me',other,{uid:'alice'})
  assert.deepEqual(me.repos,[])
  await assert.rejects(api.account('review',other,{id:41}),{status:403})
  ctx.users.alice.emailVerified=false
  assert.equal((await api.account('me',auth,{})).login,'alice')
  await assert.rejects(api.account('save',auth,{ids:[41],mail:true}),{status:403})
  await api.account('save',auth,{ids:[41],mail:false})
  assert.equal((await api.account('review',auth,{id:41})).mail,'off')
  assert.equal(ctx.sent.length,0)
})
test('only the connected user gets their installation ID and newly shared repos require explicit selection',async()=>{
  const ctx=fixture(),api=service(env,ctx)
  const next={id:42,name:'alice/second'}
  const me=await api.account('me',auth,{installationId:123})
  assert.equal(me.installationId,31)
  assert.equal((await api.account('me',{authorization:'Bearer other'},{uid:'alice'})).installationId,null)
  assert.deepEqual((await api.account('repositories',auth,{})).repos,[repo])
  await assert.rejects(api.account('save',auth,{ids:[41,42]}),{status:403})
  ctx.client.list=async()=>[repo,next]
  assert.deepEqual((await api.account('repositories',auth,{})).repos,[repo,next])
  assert.deepEqual((await api.account('me',auth,{})).repos,[repo])
  assert.deepEqual((await api.account('save',auth,{ids:[41,42]})).repos,[repo,next])
  ctx.client.list=async()=>[repo]
  await assert.rejects(api.account('save',auth,{ids:[41,42]}),{status:403})
})
test('cannot save unauthorized IDs, duplicate IDs or another email address',async()=>{
  const ctx=fixture(),api=service(env,ctx)
  await assert.rejects(api.account('save',auth,{ids:[999]}),{status:403})
  await assert.rejects(api.account('save',auth,{ids:[41,41]}),{status:400})
  await api.account('save',auth,{ids:[41],mail:true,email:'other@example.invalid'})
  assert.equal(ctx.docs.get(key).subscribedEmail,email)
  await api.account('save',auth,{ids:[],mail:true})
  assert.equal(ctx.docs.get(key).mail,false)
})
test('a signed-in review uses server findings only and saves a bounded summary',async()=>{
  const ctx=fixture(),api=service(env,ctx)
  ctx.docs.get(key).history=Array(25).fill({name:'prior'})
  const res=await api.account('review',auth,{id:41,to:'other@example.invalid',items:[finding]})
  assert.equal(res.mail,'accepted')
  assert.equal(res.report.items[0].level,'Critical')
  assert.equal(ctx.sent.length,1)
  assert.deepEqual(ctx.sent[0].body.to,[email])
  assert(!JSON.stringify(ctx.sent[0].body).includes('PRIVATE'))
  assert(!JSON.stringify(ctx.docs.get(key)).includes('PRIVATE'))
  assert.equal(ctx.docs.get(key).history.length,25)
  await api.account('review',auth,{id:41})
  assert.equal(ctx.sent.length,1)
})
test('duplicate webhook and manual events share the same mail reservation',async()=>{
  const ctx=fixture()
  const result=await Promise.all(Array.from({length:12},()=>notify(ctx,choice,41,[finding])))
  assert.equal(result.filter(x=>x==='accepted').length,1)
  assert.equal(ctx.sent.length,1)
  const api=service(env,ctx)
  await api.webhook('issues',{installation:{id:31},repository:{id:41},issue:{number:7}})
  assert.equal(ctx.sent.length,1)
})
test('changed email, revoked subscription, noncritical, stale and imported results never send',async()=>{
  const ctx=fixture()
  for(const patch of [{stale:true},{level:'High'},{kind:'analysis'},{kind:'diagnostic'},{ref:null}])
    assert.equal(await notify(ctx,choice,41,[{...finding,...patch}]),'none')
  ctx.users.alice.email='other@example.invalid'
  assert.equal(await notify(ctx,choice,41,[finding]),'unverified')
  ctx.users.alice.email=email
  ctx.docs.get(key).mail=false
  assert.equal(await notify(ctx,choice,41,[finding]),'suppressed')
  assert.equal(ctx.sent.length,0)
})
test('email failures are retryable with a stable idempotency key and daily limit',async()=>{
  const ctx=fixture()
  let previous
  const fail=async(url,init)=>{previous=init.headers['Idempotency-Key'];return new Response('',{status:429})}
  assert.equal(await notify({...ctx,request:fail},choice,41,[finding]),'failed')
  assert.equal(await notify(ctx,choice,41,[finding]),'accepted')
  assert.equal(ctx.sent[0].headers['Idempotency-Key'],previous)
  ctx.docs.get(key).rate=Array(10).fill(Date.now())
  assert.equal(await notify(ctx,choice,41,[{...finding,ref:100}]),'suppressed')
})
test('webhook body must match its signature exactly',()=>{
  const raw=Buffer.from('{"action":"created"}')
  const signature='sha256='+createHmac('sha256',env.GITHUB_WEBHOOK_SECRET).update(raw).digest('hex')
  assert(validHook(raw,signature,env.GITHUB_WEBHOOK_SECRET))
  assert(!validHook(Buffer.from('{}'),signature,env.GITHUB_WEBHOOK_SECRET))
  assert(!validHook(raw,'',env.GITHUB_WEBHOOK_SECRET))
  assert(!validHook(raw,signature,''))
})
test('event severity is rechecked and closed or unrelated issues cannot trigger email',async()=>{
  const ctx=fixture(),api=service(env,ctx)
  const body={installation:{id:31},repository:{id:41},issue:bug}
  for(const changed of [{state:'closed'},{labels:[{name:'critical'}]},{labels:[{name:'bug'}]},{number:99}]){
    ctx.client.api=async()=>({...bug,...changed})
    await api.webhook('issues',body)
  }
  assert.equal(ctx.sent.length,0)
  ctx.client.api=async()=>bug
  await api.webhook('issues',body)
  assert.equal(ctx.sent.length,1)
})
test('PKCE link requires same browser, valid state, personal ownership and cannot replay',async()=>{
  let owner=8,now=0,verifier
  const request=async(url,init)=>{
    if(url.endsWith('access_token')){verifier=JSON.parse(init.body).code_verifier;return Response.json({access_token:'temporary'})}
    if(url.endsWith('/user'))return Response.json({id:8,login:'alice'})
    return Response.json({installations:[{id:31,app_id:50,account:{type:'User',id:owner}}]})
  }
  const client=appClient(env,request,()=>now)
  const start=()=>{const {url,session}=client.begin('alice');const q=new URL(url).searchParams
    assert.equal(q.get('code_challenge_method'),'S256');return [q.get('state'),'code',session]}
  const args=start()
  await assert.rejects(client.complete(args[0],'code','other'),{status:403})
  const link=await client.complete(...args)
  assert.equal(link.uid,'alice')
  assert.equal(link.installation,31)
  assert(verifier.length>=43)
  await assert.rejects(client.complete(...args),{status:403})
  owner=9
  await assert.rejects(client.complete(...start()),{status:409})
  const late=start();now=700000
  await assert.rejects(client.complete(...late),{status:403})
})
test('GitHub App token request is restricted to one selected repository and owner',async()=>{
  const {privateKey}=generateKeyPairSync('rsa',{modulusLength:2048})
  const pem=privateKey.export({type:'pkcs8',format:'pem'})
  let owner=8,grants=0
  const client=appClient({...env,GITHUB_PRIVATE_KEY:pem},async(url,init)=>{
    if(url.endsWith('/31'))return Response.json({id:31,account:{type:'User',id:owner}})
    if(url.endsWith('access_tokens')){
      assert.deepEqual(JSON.parse(init.body),{repository_ids:[41]});grants++
      return Response.json({token:'test-only'})
    }
    return Response.json({id:41,owner:{id:8},full_name:repo.name,default_branch:'main'})
  })
  assert.equal((await client.grant(choice,41)).repo.name,repo.name)
  await assert.rejects(client.grant(choice,42),{status:403})
  owner=9
  await assert.rejects(client.grant(choice,41),{status:403})
  assert.equal(grants,1)
})
test('sign-out controls can remove app data separately from account deletion',async()=>{
  const ctx=fixture(),api=service(env,ctx)
  await api.account('disconnect',auth,{})
  assert(!ctx.docs.has(key));assert(ctx.users.alice)
  await api.account('delete',auth,{})
  assert(!ctx.users.alice)
})
test('independent parser reports JS and JSON errors without running code or retaining text',async()=>{
  const code='throw Error("PRIVATE")'
  assert.equal(syntaxResult(repo.name,'ok.js',code),null)
  assert.equal(syntaxResult(repo.name,'ok.json','{}'),null)
  const row=syntaxResult(repo.name,'bad.js',code+'\nconst x = ;')
  assert.match(row.evidence,/line 2/)
  assert(!JSON.stringify(row).includes('PRIVATE'))
  assert.equal(syntaxResult(repo.name,'bad.json','{wrong}').kind,'syntax')
  const r=report(repo.name)
  const data='var =',entry={type:'blob',path:'bad.js',size:data.length,sha:'a'.repeat(40)}
  const client={api:async path=>path.includes('/trees/')?{tree:[entry,{...entry,path:'secret.env'},{...entry,path:'huge.js',size:150000}]}:
    {encoding:'base64',content:Buffer.from(data).toString('base64')}}
  await syntaxReview(client,{repo,branch:'main',token:'mock'},r)
  assert.equal(r.checks.syntax.state,'partial')
  assert.equal(r.items.length,1)
  assert.equal(profile(r.items).payload.groups[0].category,'compile_failure')
  const restored=importSnapshot(snapshot([r]))
  assert.equal((await answer('what syntax errors exist?',restored)).refs[0].item.kind,'syntax')
})
test('hosted routes work over HTTP and refuse unauthorized and cross-origin actions',async t=>{
  const ctx=fixture()
  let handler
  const server=createServer((req,res)=>handler(req,res))
  server.listen(0,'127.0.0.1')
  await once(server,'listening')
  const port=server.address().port
  handler=localHandler(port,undefined,undefined,origin,service(env,ctx))
  t.after(()=>server.close())
  const local='http://127.0.0.1:'+port
  const post=(path,headers={},body='{}')=>fetch(local+path,{method:'POST',headers:{origin,'Content-Type':'application/json',...headers},body})
  const asset=await fetch(local+'/app.js',{headers:{'Accept-Encoding':'gzip'}})
  assert.equal(asset.headers.get('content-encoding'),'gzip')
  assert.match(await asset.text(),/function checkNow/)
  const tag=asset.headers.get('etag')
  assert(tag)
  assert.equal((await fetch(local+'/app.js',{headers:{'If-None-Match':tag}})).status,304)
  const privateData=await post('/api/account/me',auth)
  assert.equal(privateData.headers.get('cache-control'),'no-store')
  assert.equal(privateData.headers.get('etag'),null)
  assert.equal((await post('/api/account/me')).status,401)
  assert.equal((await post('/api/account/me',{...auth,origin:'https://another.invalid'})).status,403)
  assert.equal((await (await post('/api/account/me',auth)).json()).email,email)
  assert.equal((await post('/api/github/webhook')).status,403)
  assert.equal((await post('/api/account/save',auth,' '.repeat(4100))).status,413)
  assert.equal((await fetch(local+'/.env')).status,404)
  assert.equal((await post('/local/answer')).status,404)
  assert.equal((await post('/api/review')).status,403)
  assert(!(await (await fetch(local+'/api/config')).text()).includes('server-only'))
})
test('only the linked owner and installation can clear an account through an uninstall',async()=>{
  const ctx=fixture(),api=service(env,ctx)
  const uninstall=id=>api.webhook('installation',{action:'deleted',installation:{id:31,account:{id}}})
  await uninstall(77)
  assert(ctx.docs.has(key))
  await uninstall(8)
  assert(!ctx.docs.has(key))
  assert(ctx.users.alice)
})
test('GitHub startup check distinguishes missing and malformed keys from rejected app identities',async()=>{
  const missing=await appSetup({...env,GITHUB_PRIVATE_KEY_FILE:'/missing/private-file.pem'})
  assert.match(missing,/key file unavailable/)
  assert(!missing.includes('private-file.pem'))
  assert.match(await appSetup(env),/Invalid GitHub App private key/)
  const {privateKey}=generateKeyPairSync('rsa',{modulusLength:2048})
  const config={...env,GITHUB_PRIVATE_KEY:privateKey.export({format:'pem',type:'pkcs8'})}
  assert.equal(await appSetup(config,async()=>new Response(null,{status:401})),'app-id-or-key-rejected')
  assert.equal(await appSetup(config,async url=>{
    assert.equal(url,'https://api.github.com/app')
    return Response.json({id:50,slug:env.GITHUB_APP_SLUG})
  }),'app-verified')
})
test('push requires opt-in, a selected repository and the default branch, and deduplicates delivery',async()=>{
  const ctx=fixture(),api=service(env,ctx)
  const event={repository:{id:41,full_name:repo.name,default_branch:'main'},ref:'refs/heads/main',after:'b'.repeat(40),installation:{id:31}}
  await api.webhook('push',event)
  assert(!ctx.docs.get(key).pending)
  await api.account('save',auth,{ids:[41],auto:true,mail:false})
  await api.webhook('push',{...event,ref:'refs/heads/dev'})
  await api.webhook('push',{...event,repository:{...event.repository,id:42}})
  assert.deepEqual(ctx.docs.get(key).pending,{})
  await api.webhook('push',event)
  await new Promise(resolve=>setImmediate(resolve))
  const row=ctx.docs.get(key)
  assert.equal(row.history[0].commit,event.after)
  assert.deepEqual(row.pending,{})
  await api.webhook('push',event)
  await new Promise(resolve=>setImmediate(resolve))
  assert.equal(ctx.docs.get(key).history.length,1)
  assert.equal(ctx.sent.length,0)
})
