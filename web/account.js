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
export function makeAccount(ui){
  let config={},sdk,auth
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

  async function review(list){
    const client={authenticated:true,managed:true,async scan(name,progress){
      progress(name,'Reviewing reports and selected files')
      const id=list.find(r=>r.name===name)?.id
      const {report,mail}=await api('review',{id})
      if(mail==='failed')client.failed=true
      return importSnapshot({format:'codeinspector/1',reports:[report]})[0]
    }}
    await ui.run(client,list.map(r=>r.name))
    if(client.failed)ui.toast('Critical email failed. Check sender settings in Profile.')
  }
  return {boot,api,review,headers,verified,get config(){return config},get auth(){return auth},get sdk(){return sdk},
    get user(){return auth?.currentUser},describe}
}
