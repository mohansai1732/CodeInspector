import {accountKey,configuration,fail,firebaseServices,identity,verified} from './cloud.mjs'
import {appClient} from './install.mjs'
import {notify,validHook} from './notify.mjs'
import {syntaxReview} from './syntax.mjs'
import {github,bugResult,codeResult,dependencyResult} from '../web/github.js'
import {runReview} from './review-graph.mjs'

const fresh=uid=>({uid,mail:false,repos:[],history:[]})
const positive=n=>Number.isSafeInteger(n)&&n>0
const actions={
  issues:['issue','issues',bugResult],
  dependabot_alert:['alert','dependabot/alerts',dependencyResult],
  code_scanning_alert:['alert','code-scanning/alerts',codeResult]
}
export function service(env,{db,request=fetch,client=appClient(env,request),clock=Date.now}={}){
  const config=configuration(env)
  const origin=env.APP_URL?new URL(env.APP_URL).origin:null
  const limits=new Map(),active=new Set()
  let database
  const getDB=()=>db||(database??=firebaseServices(env))
  function limit(key,max){
    const now=clock()
    if(limits.size>=1500)for(const [k,row] of limits)if(row.end<=now)limits.delete(k)
    let slot=limits.get(key)
    if(!slot||slot.end<=now){
      if(limits.size>=1500)throw fail(429,'Please try again in a minute.')
      slot={end:now+60000,count:0};limits.set(key,slot)
    }
    if(++slot.count>max)throw fail(429,'Please wait a minute before retrying.')
  }
  async function signed(headers){
    if(!config.firebase)throw fail(503,'The owner needs to configure Firebase first.')
    const store=await getDB()
    const user=await identity(store,headers.authorization)
    limit('user/'+user.uid,60)
    return {user,store}
  }
  async function review(store,account,id,commit=null){
    const uid=account.uid,key=accountKey(uid)
    limit('reviews/'+uid,16)
    if(active.size>=3||active.has(uid))throw fail(429,'A review is already running. Try again shortly.')
    active.add(uid)
    try{
      const grant=await client.grant(account,id)
      const {repo,token}=grant
      const inspect=config.syntax&&account.syntax
        ? report=>syntaxReview(client,grant,report,key+'/'+account.installation)
        : null
      const report=await runReview(github(token,request),repo.name,inspect)
      const summary={commit,name:repo.name,at:report.at,total:report.items.length,
        critical:report.items.filter(i=>i.level==='Critical').length,
        gaps:Object.values(report.checks).filter(c=>c.state!=='ok').length}
      const saved=await store.change(key,row=>{
        if(row?.installation===account.installation&&row.repos.some(r=>r.id===id))
          {
            const pending={...row.pending}
            if(pending[id]===commit)delete pending[id]
            const prior=row.history.find(h=>h.name===repo.name)
            return {...row,pending,history:[{...summary,delta:prior?summary.total-prior.total:null},...row.history].slice(0,25)}
          }
      })
      if(!saved)throw fail(403,'The connected repositories changed. Please retry.')
      let mail
      try{mail=await notify({db:store,env,request},saved,id,report.items)}catch{mail='failed'}
      return {report,mail}
    }finally{active.delete(uid)}
  }
  async function webhook(event,body){
    const store=await getDB()
    if(event==='github_app_authorization'&&body.action==='revoked'&&positive(body.sender?.id)){
      for(const row of await store.matches('ownerId',body.sender.id))
        await store.change(accountKey(row.uid),v=>v?.ownerId===body.sender.id?null:undefined)
      return
    }
    const installation=body.installation?.id
    if(!positive(installation))return
    if(event==='installation'&&body.action==='deleted'&&!body.issue&&positive(body.installation.account?.id)){
      for(const row of await store.matches('installation',installation))
        await store.change(accountKey(row.uid),v=>v?.installation===installation&&v.ownerId===body.installation.account.id?null:undefined)
      return
    }
    if(event==='push'&&!body.deleted&&body.repository?.default_branch&&body.ref==='refs/heads/'+body.repository.default_branch&&/^[a-f0-9]{40,64}$/.test(body.after)){
      const id=body.repository.id
      for(const row of await store.matches('installation',installation)){
        if(!row.auto||!row.repos.some(r=>r.id===id))continue
        const saved=await store.change(accountKey(row.uid),v=>{
          if(!v?.auto||v.installation!==installation||!v.repos.some(r=>r.id===id)||v.pending?.[id]===body.after||v.history.some(h=>h.commit===body.after&&h.name===body.repository.full_name))return
          return {...v,pending:{...v.pending,[id]:body.after}}
        })
        if(saved)void drain(store,saved).catch(()=>console.warn('Push review pending.'))
      }
      return
    }
    if(!Object.hasOwn(actions,event)||!config.email)return
    const [field,endpoint,convert]=actions[event]
    const id=body.repository?.id,num=body[field]?.number
    if(!positive(id)||!positive(num))return
    for(const row of await store.matches('installation',installation)){
      if(!row.mail||!row.repos.some(r=>r.id===id))continue
      const {repo,token}=await client.grant(row,id)
      // Re-read live evidence. A payload alone never supplies the recipient, severity or message.
      const data=await client.api('/repos/'+repo.name+'/'+endpoint+'/'+num,token)
      if(data.number!==num||data.state!=='open')continue
      if(field==='issue'&&!data.labels?.some(l=>l.name?.toLowerCase()==='bug'))continue
      const {items}=convert(repo.name,[data])
      await notify({db:store,env,request},row,id,items)
    }
  }
  async function drain(store,row){
    for(const repo of row.repos){
      const current=await store.get(accountKey(row.uid))
      const commit=current?.pending?.[repo.id]
      if(!commit||!current.auto||!current.repos.some(r=>r.id===repo.id)||current.installation!==row.installation)continue
      await review(store,current,repo.id,commit)
    }
  }
  async function account(path,headers,body){
    const {user,store}=await signed(headers)
    const key=accountKey(user.uid)
    const row=(await store.get(key))||fresh(user.uid)
    if(path==='me')return {auto:!!row.auto,pending:Object.keys(row.pending||{}).length,email:user.email,login:row.login||null,
      installationId:positive(row.installation)?row.installation:null,repos:row.repos,history:row.history,
      mail:!!row.mail&&row.subscribedEmail===user.email,syntax:!!row.syntax,lastMail:row.lastMail||null}
    if(path==='disconnect'||path==='delete'){
      if(path==='delete'&&(!user.authTime||clock()/1000-user.authTime>300))throw fail(403,'Sign in again before deleting your account.')
      await store.change(key,()=>null)
      if(path==='delete')await store.removeUser(user.uid)
      return {ok:true}
    }
    if(!config.install)throw fail(503,'GitHub App setup is incomplete.')
    if(path==='connect'){
      limit('oauth/'+user.uid,5)
      return client.begin(user.uid)
    }
    if(!row.installation)throw fail(403,'Connect a GitHub App installation first.')
    if(path==='repositories')return {repos:await client.list(row)}
    if(path==='review')return review(store,row,body.id,row.pending?.[body.id]||null)
    if(path!=='save')throw fail(404,'Unknown operation.')
    if(!Array.isArray(body.ids)||body.ids.length>12||!body.ids.every(positive)||new Set(body.ids).size!==body.ids.length)
      throw fail(400,'Select up to 12 unique repositories.')
    const available=await client.list(row)
    const repos=available.filter(r=>body.ids.includes(r.id))
    if(repos.length!==body.ids.length)throw fail(403,'GitHub has not authorized every repository.')
    const mail=config.email&&body.mail===true&&repos.length>0
    if(mail){
      const current=await store.user(user.uid)
      if(!verified(current)||current.email!==user.email)throw fail(403,'Check your current verified email address.')
    }
    const saved=await store.change(key,v=>{
      if(v?.installation===row.installation)
        return {...v,repos,mail,subscribedEmail:mail?user.email:null,syntax:config.syntax&&body.syntax===true,
          auto:config.webhooks&&body.auto===true,pending:body.auto?Object.fromEntries(Object.entries(v.pending||{}).filter(([id])=>body.ids.includes(+id))):{}}
    })
    if(!saved)throw fail(409,'The linked account changed. Reload and try again.')
    return {repos,mail}
  }
  async function callback(url,headers){
    const sid=(headers.cookie||'').match(/(?:^|;\s*)ci_link=([a-zA-Z0-9_-]+)(?:;|$)/)?.[1]
    if(!sid||!config.install)return 'restart'
    const link=await client.complete(url.searchParams.get('state'),url.searchParams.get('code'),sid)
    const store=await getDB()
    const owner=await store.user(link.uid)
    if(!owner||owner.disabled)return 'restart'
    await store.change(accountKey(link.uid),old=>({
      ...(old?.installation===link.installation?old:fresh(link.uid)),...link
    }))
    return 'connected'
  }
  async function handle(req,res){
    const reply=(code,obj,headers={})=>{
      res.writeHead(code,{'Content-Type':'application/json','Cache-Control':'no-store',
        'Referrer-Policy':'no-referrer','X-Content-Type-Options':'nosniff',...headers})
      res.end(JSON.stringify(obj))
    }
    try{
      const url=new URL(req.url,'https://local.invalid'),path=url.pathname
      if(path==='/api/config'&&req.method==='GET')return reply(200,config)
      const cookie='; Path=/api/github/callback; HttpOnly; SameSite=Lax'+(origin?.startsWith('https:')?'; Secure':'')
      if(path==='/api/github/callback'&&req.method==='GET'){
        let result
        try{result=await callback(url,req.headers)}catch(e){result=e.status===409?'install':'restart'}
        return reply(303,{}, {Location:'/?github='+result,'Set-Cookie':'ci_link=; Max-Age=0'+cookie})
      }
      if(req.method!=='POST')return reply(405,{message:'Use POST.'})
      const hook=path==='/api/github/webhook'
      if(!hook&&(req.headers.origin!==origin||req.headers['content-type']?.split(';')[0]!=='application/json'))
        return reply(403,{message:'Check APP_URL and request origin.'})
      const chunks=[]
      let length=0
      for await(const part of req){
        length+=part.length
        if(length>(hook?1048576:4096))return reply(413,{message:'Request too large.'})
        chunks.push(part)
      }
      const raw=Buffer.concat(chunks)
      if(hook&&(!config.webhooks||!validHook(raw,req.headers['x-hub-signature-256'],env.GITHUB_WEBHOOK_SECRET)))
        return reply(403,{message:'Webhook signature invalid.'})
      let data
      try{data=JSON.parse(raw.toString())}catch{return reply(400,{message:'Invalid JSON.'})}
      if(!data||Array.isArray(data)||typeof data!=='object')return reply(400,{message:'Invalid object.'})
      if(hook){
        const event=req.headers['x-github-event']
        if(event==='ping')return reply(200,{ok:true})
        if(event==='push'){
          await webhook(event,data)
          return reply(202,{received:true})
        }
        // Best effort on the free service. The next manual review reconciles missing alerts.
        reply(202,{received:true})
        void webhook(event,data).catch(()=>console.warn('Event incomplete. Reconcile on next review.'))
        return
      }
      const action=path.slice('/api/account/'.length)
      const result=await account(action,req.headers,data)
      if(action==='connect')return reply(200,{url:result.url},{'Set-Cookie':'ci_link='+result.session+'; Max-Age=600'+cookie})
      return reply(200,result)
    }catch(e){reply(e.publicMessage?e.status:503,{message:e.publicMessage||'Could not complete the request. Check application configuration and service permissions.'})}
  }
  return {handle,config,signed,account,webhook,callback}
}
