import {importSnapshot} from './core.js'
const messages={
  'auth/email-already-in-use':'This email is already registered. Sign in below or choose Forgot password?',
  'auth/invalid-email':'Enter a valid email address.',
  'auth/weak-password':'Choose a stronger password that meets the project’s password policy.',
  'auth/password-does-not-meet-requirements':'Choose a stronger password that meets the project’s password policy.',
  'auth/user-disabled':'This account is disabled. Contact the project owner.',
  'auth/popup-closed-by-user':'The sign-in window closed.',
  'auth/popup-blocked':'Allow pop-ups for this site and retry.',
  'auth/unauthorized-domain':'Add this site to Authorized domains in Firebase Authentication.',
  'auth/too-many-requests':'Firebase temporarily limited attempts. Wait before retrying.',
  'auth/network-request-failed':'Firebase could not be reached. Check your connection and retry.',
  'auth/operation-not-allowed':'Enable the selected sign-in provider in Firebase Authentication. For email, enable Email/Password.',
  'auth/admin-restricted-operation':'New accounts are restricted. The owner should check user sign-up permissions in Firebase Authentication.',
  'auth/configuration-not-found':'Set up Authentication in the Firebase project and enable Email/Password. Check the Firebase web app settings on Render.',
  'auth/invalid-api-key':'Check FIREBASE_API_KEY on Render against the Firebase web app configuration.',
  'auth/app-not-authorized':'Check API key restrictions for this site and the Firebase Authentication API.',
  'auth/quota-exceeded':'Firebase quota reached. Try again later.',
  'auth/invalid-credential':'Check your email and password or use Forgot password?',
  'auth/wrong-password':'Check your email and password or use Forgot password?',
  'auth/user-not-found':'Check your email and password or use Forgot password?',
  'auth/requires-recent-login':'Please sign in again before changing this setting.',
  'auth/user-mismatch':'Choose the account you used to sign in.',
  'auth/invalid-login-credentials':'Check your email and password or use Forgot password?',
  'auth/user-token-expired':'Sign out and sign in again to refresh your account.'
}
// Do not display Firebase response bodies, emails, keys or URLs in unexpected errors.
export function describe(e){
  const code=e?.code
  if(typeof code!=='string'||!code.startsWith('auth/'))return e?.message||'Account request failed.'
  if(!/^auth\/[a-z0-9.-]{1,65}$/.test(code))return 'Firebase rejected the request. Check Firebase Authentication settings.'
  const hint=messages[code]||'Firebase rejected the request. Check the sign-in method and project settings.'
  return hint+' ('+code+')'
}
// In-memory only. Do not put findings, tokens or imported files in browser storage.
export function reviewCache(now=Date.now){
  let scope=null
  const entries=new Map()
  function sync(user,me){
    const next=JSON.stringify([user?.uid||user?.email,me?.installationId,me?.login,!!me?.syntax])
    if(scope!==next||!user||!me?.login)entries.clear()
    scope=next
    for(const [id,{report,until}] of entries){
      const project=me.repos.find(r=>r.id===id)
      const latest=me.history?.find(row=>row.name===report.repo)
      if(project?.name!==report.repo||until<=now()||Date.parse(latest?.at)>Date.parse(report.at))entries.delete(id)
    }
  }
  function get(repo){
    const entry=entries.get(repo.id)
    if(entry?.report.repo===repo.name&&entry.until>now())return entry.report
    entries.delete(repo.id)
  }
  function put(repo,report){
    if(repo.name===report.repo)entries.set(repo.id,{report,until:now()+30*60000})
  }
  return {sync,get,put,clear:()=>entries.clear()}
}

export async function resetPassword(sdk,auth,email){
  try{await sdk.sendPasswordResetEmail(auth,email.trim())}
  catch(e){if(e.code!=='auth/user-not-found')throw e}
  return 'If this email is registered, check your inbox and spam folder for a password reset link.'
}

export async function changeLogin(sdk,user,{kind,current,password,confirmation,email,provider}){
  if(kind==='password'){
    if(!password||password.length<6)throw Error('Use at least 6 characters for your new password.')
    if(password!==confirmation)throw Error('The new passwords do not match.')
    if(current===password)throw Error('Choose a different password.')
  }else if(kind==='email'){
    email=email.trim()
    if(!email||email.toLowerCase()===user.email.toLowerCase())throw Error('Enter a different email address.')
  }else throw Error('Unknown account setting.')
  if(provider==='google.com'||provider==='github.com'){
    const Provider=provider==='google.com'?sdk.GoogleAuthProvider:sdk.GithubAuthProvider
    await sdk.reauthenticateWithPopup(user,new Provider())
  }else{
    if(!current)throw Error('Enter your current password.')
    await sdk.reauthenticateWithCredential(user,sdk.EmailAuthProvider.credential(user.email,current))
  }
  if(kind==='email'){
    await sdk.verifyBeforeUpdateEmail(user,email)
    return 'Check the new inbox for a verification link. After confirming, sign out and sign in with the new address. Enable email alerts again if needed.'
  }
  await sdk.updatePassword(user,password)
  return 'Password updated. Use your new password the next time you sign in.'
}

export function makeAccount(ui){
  let config={},sdk,auth
  const cache=reviewCache()
  const sync=me=>cache.sync(auth?.currentUser,me)
  const verified=()=>!!auth?.currentUser
  const headers=async()=>verified()?{Authorization:'Bearer '+await auth.currentUser.getIdToken()}:{}
  async function api(action,body={}){
    const response=await fetch('/api/account/'+action,{
      method:'POST',headers:{'Content-Type':'application/json',...await headers()},body:JSON.stringify(body),
      credentials:'same-origin',cache:'no-store',redirect:'error',signal:AbortSignal.timeout(100000)
    })
    const data=await response.json()
    if(!response.ok)throw Error(data.message||'Account request failed.')
    return data
  }
  async function boot(){
    const response=await fetch('/api/config',{cache:'no-store',signal:AbortSignal.timeout(6000)})
    if(!response.ok){if([401,404].includes(response.status))return;throw Error('Configuration unavailable.')}
    config=await response.json()
    if(!config.firebase)return
    const [app,lib]=await Promise.all([
      import('https://www.gstatic.com/firebasejs/13.5.1/firebase-app.js'),
      import('https://www.gstatic.com/firebasejs/13.5.1/firebase-auth.js')])
    sdk=lib
    auth=lib.getAuth(app.initializeApp(config.firebase))
    await lib.setPersistence(auth,lib.browserSessionPersistence)
    await auth.authStateReady()

  }

  async function review(list,reuse=true){
    const owner=auth.currentUser
    const recent=new Map()
    if(reuse)for(const r of list){
      const report=cache.get(r)
      if(report)recent.set(r.name,report)
    }
    const client={authenticated:true,managed:true,cached:recent.size,async scan(name,progress){
      if(recent.has(name))return recent.get(name)
      progress(name,'Reviewing reports and selected files')
      const repo=list.find(r=>r.name===name)
      const {report,mail}=await api('review',{id:repo.id})
      if(owner!==auth.currentUser)throw Error('The session changed.')
      if(mail==='failed')client.failed=true
      const parsed=importSnapshot({format:'codeinspector/1',reports:[report]})[0]
      if(parsed.repo!==name)throw Error('The repository changed. Refresh your repository list.')
      cache.put(repo,parsed)
      return parsed
    }}
    try{await ui.run(client,list.map(r=>r.name))}
    finally{
      // Automatic checks and Run again must always reach GitHub.
      recent.clear();client.cached=0
    }
    if(client.failed)ui.toast('Critical email failed. Check sender settings in Profile.')
  }
  return {boot,api,review,headers,verified,sync,clear:cache.clear,
    reset:email=>resetPassword(sdk,auth,email),change:data=>changeLogin(sdk,auth.currentUser,data),
    get config(){return config},get auth(){return auth},get sdk(){return sdk},
    get user(){return auth?.currentUser},describe}
}
