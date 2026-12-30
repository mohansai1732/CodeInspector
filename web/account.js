import {esc,btn} from './ui.js'
import {importSnapshot} from './core.js'

const $=id=>document.getElementById(id)
const action=(name,label,style='')=>`<button type="button" class="btn ${style}" data-account="${name}">${esc(label)}</button>`
const setup='https://github.com/mohansai1732/CodeInspector/blob/main/docs/SETUP.md'
const instructions=`<a class="link" href="${setup}" target="_blank" rel="noopener noreferrer">Open the setup guide ↗</a>`
const help='<small id="account-message" role="status"></small>'
const describe=e=>e?.code?.startsWith('auth/')?({
  'auth/invalid-credential':'Check your email and password.',
  'auth/weak-password':'Choose a stronger password.',
  'auth/popup-closed-by-user':'The sign-in window closed.',
  'auth/unauthorized-domain':'Add this domain to Firebase Authentication.',
  'auth/too-many-requests':'Too many attempts. Please try again later.',
  'auth/operation-not-allowed':'Enable this sign-in method in Firebase.'
}[e.code]||'Unable to sign in. Check your login or reset your password.'):e.message
export function makeAccount(ui){
  let config={},sdk,auth,ready,account,options=[],working=false,setupError=false
  const verified=()=>!!auth?.currentUser?.emailVerified
  const headers=async()=>verified()?{Authorization:'Bearer '+await auth.currentUser.getIdToken()}:{}
  const button=()=>btn('account',auth?.currentUser?'Account':'Sign in','','account-btn')
  const linkButton=()=>config.firebase?btn('account','Personal workspace & email alerts','github','compact'):''
  function status(value){
    const area=$('account-message')
    if(area&&$('dialog').open)area.textContent=value
    else ui.toast(value)
  }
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
    if(response.ok)config=await response.json()
    if(!config.firebase)return
    const [app,lib]=await Promise.all([
      import('https://www.gstatic.com/firebasejs/13.5.1/firebase-app.js'),
      import('https://www.gstatic.com/firebasejs/13.5.1/firebase-auth.js')])
    sdk=lib
    auth=lib.getAuth(app.initializeApp(config.firebase))
    await lib.setPersistence(auth,lib.browserSessionPersistence)
    await auth.authStateReady()
    ui.renderHeader()
  }
  async function init(){
    ready=boot().catch(()=>{setupError=true})
    await ready
    const result=new URL(location.href).searchParams.get('github')
    if(result){
      history.replaceState(null,'',location.pathname)
      try{await open()}catch(e){status(describe(e))}
      status(result==='connected'?'GitHub connected. Choose your projects.':result==='install'?'Install on your personal GitHub account first.':'Connection expired or declined. Try connecting again.')
    }
  }
  function login(create=false){
    ui.modal(create?'Create an account':'Sign in',`<form class="fields" id="login-form">
      <p>Save your repository selection, review history and critical email preferences.</p>
      ${config.google?action('google','Continue with Google'):''}
      ${config.githubLogin?action('github','Continue with GitHub'):''}
      <label>Email address<input type="email" required id="login-email" autocomplete="email"></label>
      <label>Password<input type="password" id="login-password" minlength="6" required autocomplete="${create?'new-password':'current-password'}"></label>
      <button class="btn primary" type="submit">${create?'Create account':'Sign in'}</button>
      <div class="row wrap-row">${create?action('signin','Use an existing account','link'):action('signup','Create account','link')+action('reset','Forgot password?','link')}</div>
      ${help}</form>`)
    $('login-form').onsubmit=e=>{
      e.preventDefault()
      void guard(async()=>{
        const email=$('login-email').value.trim(),password=$('login-password').value
        const fn=create?sdk.createUserWithEmailAndPassword:sdk.signInWithEmailAndPassword
        const {user}=await fn(auth,email,password)
        await entered()
        if(create){await sdk.sendEmailVerification(user);status('Verification email requested. Check your inbox.')}
      })
    }
  }
  async function entered(){
    ui.clear()
    await ui.detectEngines()
    await open()
  }
  const logout=action('logout','Sign out','link')
  async function open(){
    await ready
    if(!auth||setupError){
      ui.modal('Personal workspace',`<div class="fields"><p>${setupError?'Sign-in could not load. Check your connection or Firebase configuration.':'This deployment is in demo mode. The owner must configure Firebase to enable accounts.'}</p>
        <p>Public GitHub checks, report imports and local questions are available without signing in.</p>${instructions}<div class="dialog-actions">${btn('close','Done','','primary')}</div></div>`)
      return
    }
    const user=auth.currentUser
    if(!user)return login()
    if(!verified()){
      ui.modal('Verify your email',`<div class="fields"><p>Open the link sent to ${esc(user.email||'your email')}. Then return here to check verification.</p>
      ${action('reload','I verified my address','primary')}${action('resend','Send verification email')}${logout}${help}</div>`)
      return
    }
    ui.modal('Your account',`<div class="fields"><p>${esc(user.email)}</p>${logout}${help}</div>`)
    const marker=$('account-message')
    account=await api('me')
    if(!marker.isConnected)return
    const connected=!!account.login
    const history=account.history.map(s=>`<li><strong>${esc(s.name)}</strong><small>${esc(new Date(s.at).toLocaleString())} · ${s.total} findings · ${s.critical} critical · ${s.gaps} incomplete</small></li>`).join('')
    const installation=config.install?`<a class="link" target="_blank" rel="noopener noreferrer" href="${esc(config.install)}">${connected?'Manage GitHub installation':'1. Install for selected repositories'} ↗</a>`:instructions
    ui.modal('Personal workspace',`<div class="fields workspace">
      <div class="identity"><div><strong>${esc(account.email)}</strong><small>Verified email${connected?' · @'+esc(account.login):''}</small></div>${logout}</div>
      ${!config.install?'<p>The owner must finish GitHub App setup.</p>':''}
      ${installation}
      ${config.install&&!connected?`<p>Install the app on your personal account. Return here to authorize the connection.</p>${action('connect','2. Connect GitHub','primary')}`:''}
      ${connected?`<div id="project-list" class="choices">Loading your repositories…</div>
        ${config.syntax?`<label class="option"><input id="source-opt" type="checkbox" ${account.syntax?'checked':''}>Parse JavaScript and JSON syntax</label><small>Up to 20 files per project are read by this server. No project code runs or goes to AI providers.</small>`:''}
        ${config.email?`<label class="option"><input id="email-opt" type="checkbox" ${account.mail?'checked':''}>Email me about new critical findings</label><small>${config.webhooks?'Includes subscribed GitHub webhook events and manual reviews.':'During account reviews only. Webhooks are off.'} Up to 10 messages per day. ${account.lastMail==='failed'?'Last email failed. Retry by running a review.':account.lastMail==='accepted'?'Last message accepted by the email provider.':''}</small>`:'<small>Critical email is unavailable until the owner configures a sender.</small>'}
        <div class="row wrap-row">${action('save','Save preferences')}${action('review','Save & review','primary')}</div>
        <small>Choose up to 12 projects. Test or demo imports never trigger email.</small>`:''}
      ${help}
      ${history?`<details><summary>Recent reviews</summary><ul class="past">${history}</ul></details>`:''}
      <details><summary>Account controls</summary>
        <p>Disconnecting removes your saved settings and history. You can uninstall the app separately in GitHub.</p>
        ${connected?action('unlink','Disconnect GitHub','link'):''}${action('delete','Delete account','link')}</details>
      </div>`)
    if(connected){
      const list=$('project-list')
      options=[]
      const result=await api('repositories')
      if(!list.isConnected)return
      options=result.repos
      list.innerHTML=options.map(r=>`<label class="option"><input type="checkbox" value="${r.id}" ${account.repos.some(x=>x.id===r.id)?'checked':''}>${esc(r.name)}</label>`).join('')||'No selected repositories. Check installation access.'
      list.dataset.loaded='true'
    }
  }
  async function guard(fn){
    if(working)return
    working=true
    try{await fn()}catch(e){status(describe(e))}finally{working=false}
  }
  async function handle(k){
    if(k==='signin'||k==='signup')return login(k==='signup')
    if(k==='google'||k==='github'){
      const provider=k==='google'?new sdk.GoogleAuthProvider():new sdk.GithubAuthProvider()
      await sdk.signInWithPopup(auth,provider)
      return entered()
    }
    if(k==='reset'){
      const input=$('login-email')
      if(!input.reportValidity())return
      await sdk.sendPasswordResetEmail(auth,input.value.trim())
      return status('If registered, check this email for a reset link.')
    }
    if(k==='resend'){await sdk.sendEmailVerification(auth.currentUser);return status('Check your inbox.')}
    if(k==='reload'){await auth.currentUser.reload();await auth.currentUser.getIdToken(true);return entered()}
    if(k==='logout'||k==='delete'){
      if(k==='delete'){
        if(!confirm('Delete this login, settings and review history permanently?'))return
        await api('delete')
      }
      await sdk.signOut(auth);account=null;options=[];ui.clear();await ui.detectEngines();return
    }
    if(k==='connect'){const r=await api('connect');location.assign(r.url);return}
    if(k==='unlink'){
      if(!confirm('Remove saved history and stop monitoring this account?'))return
      await api('disconnect');ui.clear();return open()
    }
    if(k==='save'||k==='review'){
      if(!$('project-list')?.dataset.loaded)throw Error('Wait for GitHub to list your projects.')
      const ids=Array.from($('project-list').querySelectorAll('input:checked'),el=>Number(el.value))
      if(k==='review'&&!ids.length)throw Error('Select a project to review.')
      const data=await api('save',{ids,mail:!!$('email-opt')?.checked,syntax:!!$('source-opt')?.checked})
      if(k==='save'){ui.clear();ui.toast('Preferences saved.');return}
      const list=data.repos
      const client={authenticated:true,managed:true,async scan(name,progress){
        progress(name,'Verified review')
        const id=list.find(r=>r.name===name)?.id
        const {report,mail}=await api('review',{id})
        if(mail==='failed')client.failed=true
        return importSnapshot({format:'codeinspector/1',reports:[report]})[0]
      }}
      await ui.run(client,list.map(r=>r.name),false)
      if(client.failed)ui.toast('Review completed. Critical email failed. Check your sender settings.')
    }
  }
  document.addEventListener('click',e=>{
    const target=e.target.closest('[data-account]')
    if(target){e.preventDefault();void guard(()=>handle(target.dataset.account))}
  })
  return {button,open,init,headers,verified,linkButton}
}
