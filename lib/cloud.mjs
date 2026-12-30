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
export async function firebaseServices(env){
  const [{initializeApp,cert},{getAuth},{getFirestore}]=await Promise.all([
    import('firebase-admin/app'),import('firebase-admin/auth'),import('firebase-admin/firestore')])
  const credentials=env.FIREBASE_SERVICE_ACCOUNT_FILE?JSON.parse(readFileSync(env.FIREBASE_SERVICE_ACCOUNT_FILE,'utf8')):
    {project_id:env.FIREBASE_PROJECT_ID,client_email:env.FIREBASE_CLIENT_EMAIL,private_key:keyText(env.FIREBASE_PRIVATE_KEY)}
  if(credentials.project_id!==env.FIREBASE_PROJECT_ID)throw Error('Firebase project mismatch')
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
