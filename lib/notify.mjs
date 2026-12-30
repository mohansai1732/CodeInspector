import {createHmac,timingSafeEqual,randomUUID} from 'node:crypto'
import {hash,verified,accountKey} from './cloud.mjs'
export function validHook(raw,signature,secret){
  if(!secret||!/^sha256=[0-9a-f]{64}$/.test(signature||''))return false
  return timingSafeEqual(createHmac('sha256',secret).update(raw).digest(),Buffer.from(signature.slice(7),'hex'))
}
export async function deliver(env,to,key,request=fetch){
  const response=await request('https://api.resend.com/emails',{
    method:'POST',redirect:'error',signal:AbortSignal.timeout(8000),
    headers:{Authorization:'Bearer '+env.RESEND_API_KEY,'Content-Type':'application/json','Idempotency-Key':key},
    body:JSON.stringify({from:env.ALERT_FROM,to:[to],subject:'CodeInspector | Critical finding to review',
      text:'A repository you monitor has a critical finding. Sign in to CodeInspector and run a review to check the original evidence.\n\n'+new URL(env.APP_URL).origin+'/\n\nYou can turn off critical email in your account settings.'})
  })
  if(!response.ok||!(await response.json()).id)throw Error('Email submission failed')
}
// Only server-collected live alerts can enter this path. No client-supplied recipient or message.
export async function notify({db,env,request,now=Date.now},account,repoId,items){
  if(!account.mail||!env.RESEND_API_KEY||!env.ALERT_FROM)return 'off'
  const current=items.filter(i=>!i.stale&&i.level==='Critical'&&['code','dependency','bug'].includes(i.kind)&&Number.isSafeInteger(i.ref))
  if(!current.length)return 'none'
  const uid=account.uid,record=await db.user(uid)
  if(!verified(record)||record.email!==account.subscribedEmail)return 'unverified'
  const key=accountKey(uid),time=now(),lease=randomUUID()
  const ids=[...new Set(current.map(i=>hash(repoId+'/'+i.kind+'/'+i.ref)))].sort()
  const updated=await db.change(key,row=>{
    if(!row?.mail||row.subscribedEmail!==record.email||row.installation!==account.installation||!row.repos?.some(r=>r.id===repoId))return
    const sent=row.sent||{}
    const fresh=ids.filter(id=>!sent[id])
    if(!fresh.length||row.claim?.until>time)return
    const recent=(row.rate||[]).filter(at=>time-at<86400000)
    if(recent.length>=10)return
    return {...row,rate:recent,claim:{lease,until:time+60000,ids:fresh}}
  })
  if(!updated)return 'suppressed'
  const sendKey='critical-'+hash(JSON.stringify([uid,repoId,updated.claim.ids]))
  let success=false
  try{await deliver(env,record.email,sendKey,request);success=true}catch{/* No recipient or provider body in logs. */}
  await db.change(key,row=>{
    if(row?.claim?.lease!==lease)return
    if(!success)return {...row,claim:null,lastMail:'failed'}
    const sent={...row.sent}
    for(const id of row.claim.ids)sent[id]=time
    const kept=Object.entries(sent).sort((a,b)=>b[1]-a[1]).slice(0,3000)
    return {...row,claim:null,sent:Object.fromEntries(kept),rate:row.rate.concat(time),lastMail:'accepted',lastMailAt:time}
  })
  return success?'accepted':'failed'
}
