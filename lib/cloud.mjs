import {readFileSync} from 'node:fs'
import {createHash} from 'node:crypto'
export function configuration(env){
  const complete=(...keys)=>keys.every(k=>!!env[k]?.trim())
  const firebase=complete('FIREBASE_PROJECT_ID','FIREBASE_API_KEY','FIREBASE_AUTH_DOMAIN') &&
    (complete('FIREBASE_SERVICE_ACCOUNT_FILE')||complete('FIREBASE_CLIENT_EMAIL','FIREBASE_PRIVATE_KEY'))
  const github=firebase&&complete('APP_URL','GITHUB_APP_ID','GITHUB_APP_SLUG','GITHUB_CLIENT_ID','GITHUB_CLIENT_SECRET')&&
    (complete('GITHUB_PRIVATE_KEY')||complete('GITHUB_PRIVATE_KEY_FILE'))
  return {
    firebase:firebase?{projectId:env.FIREBASE_PROJECT_ID,apiKey:env.FIREBASE_API_KEY,authDomain:env.FIREBASE_AUTH_DOMAIN}:null,
    google:firebase&&env.ENABLE_GOOGLE_LOGIN==='true',githubLogin:firebase&&env.ENABLE_GITHUB_LOGIN==='true',
    install:github?'https://github.com/apps/'+encodeURIComponent(env.GITHUB_APP_SLUG)+'/installations/new':null,
    email:github&&complete('RESEND_API_KEY','ALERT_FROM'),webhooks:github&&complete('GITHUB_WEBHOOK_SECRET'),
    syntax:github&&env.ENABLE_SYNTAX_CHECK!=='false'
  }
}
export const hash=s=>createHash('sha256').update(s).digest('hex')
export const fail=(status,message)=>Object.assign(new Error(message),{status,publicMessage:message})
export const keyText=(key,file)=>file?readFileSync(file,'utf8'):key.replaceAll('\\n','\n')
function serviceAccount(env){
  const credentials=env.FIREBASE_SERVICE_ACCOUNT_FILE?JSON.parse(readFileSync(env.FIREBASE_SERVICE_ACCOUNT_FILE,'utf8')):
    {project_id:env.FIREBASE_PROJECT_ID,client_email:env.FIREBASE_CLIENT_EMAIL,private_key:keyText(env.FIREBASE_PRIVATE_KEY)}
  if(credentials.project_id!==env.FIREBASE_PROJECT_ID)throw Error('Firebase project mismatch')
  return credentials
}
export async function firebaseServices(env){
  const [{initializeApp,cert},{getAuth},{getFirestore}]=await Promise.all([
    import('firebase-admin/app'),import('firebase-admin/auth'),import('firebase-admin/firestore')])
  const credentials=serviceAccount(env)
  const app=initializeApp({credential:cert(credentials),projectId:credentials.project_id})
  const auth=getAuth(app),db=getFirestore(app)
  const doc=key=>db.doc(key)
  return {
    verify:token=>auth.verifyIdToken(token,true),user:uid=>auth.getUser(uid),removeUser:uid=>auth.deleteUser(uid),
    get:async key=>(await doc(key).get()).data(),
    async change(key,fn){
      return db.runTransaction(async tx=>{
        const ref=doc(key),row=(await tx.get(ref)).data()
        const next=fn(row)
        if(next===null)tx.delete(ref)
        else if(next!==undefined)tx.set(ref,next)
        return next
      })
    },
    async matches(field,value){
      const found=await db.collection('accounts').where(field,'==',value).limit(10).get()
      return found.docs.map(d=>d.data())
    }
  }
}
export function verified(record){
  return !!record?.emailVerified&&!record.disabled&&typeof record.email==='string'&&/^[^\s,;<>@]+@[^\s,;<>@]+$/.test(record.email)
}
export const accountKey=uid=>'accounts/'+hash(uid)
export async function identity(db,bearer){
  if(!/^Bearer \S+$/.test(bearer||''))throw fail(401,'Sign in to continue.')
  let token
  try{token=await db.verify(bearer.slice(7))}catch{throw fail(401,'Sign in again to renew your session.')}
  if(!token.uid||!token.email_verified||!token.email)throw fail(403,'Verify your email address before continuing.')
  return {uid:token.uid,email:token.email,authTime:token.auth_time}
}

// One read-only configuration check per hosted boot. No user data, signup or email requests.
async function credentialFor(env){
  const {cert}=await import('firebase-admin/app')
  return cert(serviceAccount(env))
}
export async function authSetup(env,request=fetch,credential=credentialFor){
  let stage='admin-file'
  try{
    const admin=await credential(env)
    stage='admin-token'
    const token=await admin.getAccessToken()
    stage='project-config'
    const project=encodeURIComponent(env.FIREBASE_PROJECT_ID)
    const response=await request('https://identitytoolkit.googleapis.com/admin/v2/projects/'+project+'/config',{
      headers:{Authorization:'Bearer '+token.access_token},redirect:'error',signal:AbortSignal.timeout(8000)
    })
    if(!response.ok){
      if(response.status===403)return 'config-read-forbidden'
      if(response.status===404)return 'auth-config-missing'
      return 'config-read-unavailable'
    }
    const data=await response.json()
    const result=[
      data.signIn?.email?.enabled?'email-password-enabled':'email-password-disabled',
      data.client?.permissions?.disabledUserSignup?'signup-disabled':'signup-allowed',
      data.authorizedDomains?.includes(new URL(env.RENDER_EXTERNAL_URL).hostname)?'site-authorized':'check-authorized-domains'
    ]
    // A project can have several web keys. A difference alone is not a configuration error.
    if(data.client?.apiKey===env.FIREBASE_API_KEY)result.push('default-web-key')
    else result.push('verify-web-key')
    return result.join(', ')
  }catch{return 'check-'+stage}
}
