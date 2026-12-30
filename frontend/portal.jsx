import React,{useState,useEffect,useRef} from 'react'
import {createRoot} from 'react-dom/client'
import {ArrowRight,ArrowLeft,ChevronRight,GitBranch,GitPullRequest,GitCommitHorizontal,Github,Check,CheckCircle2,TriangleAlert,CodeXml,Search,ShieldCheck,Mail,Bell,RefreshCw,ExternalLink,Plus,BookOpen,Eye,EyeOff,LogOut,History,FolderGit2,Settings2,Play,FileText,LoaderCircle,Layers,MessagesSquare,ChevronDown} from 'lucide-react'

const docs='https://github.com/mohansai1732/CodeInspector/blob/main/docs/SETUP.md'
const pages=['home','login','signup','reset','workspace','repos','profile','demo','public','logs','report']
const brand=<a className="brand" href="#home"><img src="./mark.svg" alt=""/>CodeInspector</a>
const setupLink=<a className="accent" href={docs} target="_blank" rel="noreferrer">Read setup guide <ExternalLink/></a>
function Top({user,route}){
  return <div className="topbar"><div className="wide across">{brand}
    {!user&&route==='home'&&<div className="navlinks"><a href="#logs">Review a log</a><a href="#features">Features</a><a href="#how">How it works</a><a href="https://github.com/mohansai1732/CodeInspector" target="_blank" rel="noreferrer">GitHub <ExternalLink/></a></div>}
    <div className="flex">{user?<><a className="textBtn" href="#workspace">Workspace</a><a className="btn4" href="#profile"><Settings2/> Profile</a></>:<>
    {route!=='login'&&<a className="textBtn" href="#login">Sign in</a>}{route!=='signup'&&<a className="btn4 dark" href="#signup">Sign up <ArrowRight/></a>}</>}</div>
  </div></div>
}
function Landscape(){
  return <svg className="land" viewBox="0 0 630 510" fill="none" aria-hidden="true">
    <defs><radialGradient id="wash"><stop stopColor="#92dfb1" stopOpacity=".63"/><stop offset="1" stopColor="#d5f4df" stopOpacity="0"/></radialGradient></defs>
    <ellipse cx="314" cy="257" rx="315" ry="250" fill="url(#wash)"/>
    {Array.from({length:32},(_,i)=><path key={i} d={`M ${34+i*3} ${369+i*2} C ${-20+i*2} ${196+i*6}, ${89+i} ${252+i*3}, ${114+i*4} ${130+i} S ${320+i*3} ${98+i*4}, ${396+i} ${48+i*4} S ${627-i*2} ${55+i}, ${581-i*3} ${240+i*4} S ${557-i*4} ${413+i*3}, ${419-i*3} ${469-i*3} S ${257-i} ${424-i}, ${147+i} ${446-i} Q ${53+i*3} ${466-i} ${34+i*3} ${369+i*2}`} stroke="#288761" opacity=".22" strokeWidth=".85"/>)}
  </svg>
}
function Preview(){
  const [view,set]=useState(0)
  return <div className="visual"><Landscape/>
    <div className="specimen">
      <div className="across filehead"><div className="flex"><Github/> orbit-api <span className="muted">/</span> <GitBranch/> main</div><span className="tag">Example</span></div>
      <div className="codepane">
        <div className="across filename"><span><CodeXml/> src/main.jsx</span><i>JSX</i></div>
        <div className="code"><b>7</b><em>const</em> key = config.publishableKey</div>
        <div className="code highlight"><b>8</b><em>if</em> (!key) {'{'}</div>
        <div className="code"><b>9</b>  <em>throw new</em> Error(<span>'Missing key'</span>)</div>
        <div className="code"><b>10</b>{'}'}</div>
      </div>
      <div className="padtabs"><div className="tabs">{['Finding','Evidence','Next step'].map((t,i)=><button key={t} aria-pressed={view===i} onClick={()=>set(i)}>{t}</button>)}</div>
      <div className="finding4"><div className="warn4"><TriangleAlert/></div><div><strong>{['Startup depends on a build setting','Source and log agree','Check the frontend environment'][view]}</strong><p>{['The app can stop before it renders if the key is missing.','Line 8 checks for a missing key. The example log records that same error.','Set the public configuration value, rebuild the app and run a startup test.'][view]}</p></div></div></div>
    </div>
    <div className="float4"><div className="seal"><Check/></div><div><strong>Review complete</strong><small>37 files checked</small></div></div>
  </div>
}
function Home({user}){
  return <div className="home"><section className="wide intro">
    <div className="pitch"><div className="eyebrow"><GitPullRequest/> GitHub repository reviews</div>
      <h1>Find bugs.<br/>Understand <span>why.</span></h1>
      <p>Bring source checks, build logs and GitHub alerts into one review. Ask your AI assistant what went wrong and see the evidence behind each answer.</p>
      <div className="flex ctas"><a href={user?'#workspace':'#signup'} className="btn4 dark">{user?'Open workspace':'Get started free'} <ArrowRight/></a><a className="btn4" href="#demo"><Play/> Try demo</a></div>
      <small className="flex"><ShieldCheck/> Read-only GitHub access <i>·</i> No AI key required</small>
    </div><Preview/>
  </section>
  <section id="features"><div className="wide trio">{[
    [Layers,'Review your code','Check JavaScript, TypeScript, JSX, JSON, Python, Java and C++ files. See which files were skipped.'],
    [MessagesSquare,'Ask about a finding','Search reports and notes in plain language. Follow each answer back to its source.'],
    [Bell,'Keep track of changes','Compare review totals over time and choose whether to receive critical GitHub alerts by email.']
  ].map(([I,t,p])=><div key={t}><div className="picon"><I/></div><h3>{t}</h3><p>{p}</p></div>)}</div></section>
  <section id="how" className="wide process"><div><div className="eyebrow">How it works</div><h2>From a repository<br/>to a review.</h2><a href="#logs" className="accent">Already have a log? Review it locally <ArrowRight/></a></div>
  <div>{[['Connect GitHub','Select your personal account and choose which repositories CodeInspector can read.'],['Run your review','Choose your checks. Add a deployment log or an existing test report for runtime evidence.'],['Check the evidence','Open a finding, inspect its source and rerun your tests after making a change.']].map(([t,p],i)=><div className="step" key={t}><b>0{i+1}</b><div><h3>{t}</h3><p>{p}</p></div></div>)}</div></section>
  <div className="wide across foot">{brand}<a href="#public">Review a public repository ↗</a></div></div>
}
function Notice({text,error=false}){
  return text?<div role={error?'alert':'status'} className={'note4 '+(error?'err':'')}>{text}</div>:null
}
function Login({a,route,go,ready}){
  const create=route==='signup',reset=route==='reset'
  const [email,setEmail]=useState(''),[show,eye]=useState(false),[busy,wait]=useState(false),[error,fail]=useState(''),[notice,note]=useState('')
  useEffect(()=>{eye(false);fail('');note('')},[route])
  async function submit(e,provider){
    e.preventDefault()
    if(busy)return
    wait(true);fail('');note('')
    try{
      const s=a.sdk
      if(provider)await s.signInWithPopup(a.auth,provider==='google'?new s.GoogleAuthProvider():new s.GithubAuthProvider())
      else if(reset){await s.sendPasswordResetEmail(a.auth,email.trim());note('If this address is registered, look for a reset link in your inbox.');return}
      else{
        const pw=e.currentTarget.elements.password.value
        await (create?s.createUserWithEmailAndPassword:s.signInWithEmailAndPassword)(a.auth,email.trim(),pw)
      }
      go('workspace')
    }catch(err){fail(a.describe(err))}finally{wait(false)}
  }
  const title=create?'Create your account':reset?'Reset your password':'Welcome back'
  return <section className="authBack"><Landscape/><div className="box4 authCard">
    <a href="#home" className="accent"><ArrowLeft/> Home</a>
    <h1>{title}</h1><p>{create?'Start with your email. You can connect GitHub after signup.':reset?'Enter the email you used to create your account.':'Sign in to see your repositories and review history.'}</p>
    {!ready?<p role="status">Loading sign-in…</p>:!a.auth?<><Notice error text="Account services are unavailable. You can still try the demo."/><div className="across"><a href="#demo" className="btn4">Try demo</a>{setupLink}</div></>:
    <form onSubmit={submit} key={route}>
      {!reset&&(a.config.google||a.config.githubLogin)&&<><div className="flex">{['google','github'].filter(k=>k==='google'?a.config.google:a.config.githubLogin).map(k=><button type="button" className="btn4 full" disabled={busy} onClick={e=>submit(e,k)} key={k}>{k==='google'?'Google':'GitHub'}</button>)}</div><small>Or continue with your email</small></>}
      <label>Email address<input type="email" placeholder="you@example.com" required autoComplete="email" value={email} onChange={e=>setEmail(e.target.value)}/></label>
      {!reset&&<div><div className="across"><label htmlFor="pw">Password</label>{!create&&<a href="#reset" className="accent">Forgot password?</a>}</div>
      <div className="pw"><input type={show?'text':'password'} name="password" id="pw" placeholder={create?'At least 6 characters':'Your password'} minLength={create?6:undefined} required autoComplete={create?'new-password':'current-password'}/><button type="button" aria-label={show?'Hide password':'Show password'} onClick={()=>eye(!show)}>{show?<EyeOff/>:<Eye/>}</button></div></div>}
      <Notice text={error} error/><Notice text={notice}/>
      <button className="btn4 dark full" disabled={busy}>{busy?'Please wait…':create?'Create account':reset?'Send reset link':'Sign in'}<ArrowRight/></button>
    </form>}
    <div className="switch4">{create?'Already have an account? ':reset?'Remembered it? ':'New to CodeInspector? '}<a className="accent" href={create||reset?'#login':'#signup'}>{create||reset?'Sign in':'Create account'}</a></div>
  </div></section>
}
function Workspace({a,route,go,run,callback,ui}){
  const [me,update]=useState(null),[busy,wait]=useState(false),[error,fail]=useState(''),[note,say]=useState(''),[reload,refresh]=useState(0)
  const [available,list]=useState(null),[ids,select]=useState([]),[q,search]=useState(''),[connect,link]=useState(false)
  const [syntax,parse]=useState(false),[auto,watch]=useState(false),[mail,subscribe]=useState(false)
  const [waiting,pending]=useState(false)
  const profile=route==='profile',picker=route==='repos',cfg=a.config
  useEffect(()=>{
    let cancel=false
    async function load(){
      fail('');list(null)
      const data=await a.api('me')
      if(cancel)return
      update(data);parse(data.syntax);subscribe(data.mail&&a.user?.emailVerified);watch(data.auto)
      if(data.login&&picker){
        const result=await a.api('repositories')
        if(cancel)return
        list(result.repos)
        const allowed=new Set(result.repos.map(r=>r.id))
        select(data.repos.map(r=>r.id).filter(id=>allowed.has(id)))
      }
    }
    load().catch(e=>{if(!cancel)fail(a.describe(e))})
    return ()=>{cancel=true}
  },[reload])
  async function act(fn){
    if(busy)return
    wait(true);fail('');say('')
    try{await fn()}catch(e){fail(a.describe(e))}finally{wait(false)}
  }
  async function signout(remove=false){
    if(remove){
      if(!confirm('Permanently delete your login, preferences and review history?'))return
      await a.api('delete')
    }
    await a.sdk.signOut(a.auth);ui.clear();go('home')
  }
  async function save(review=false,enabled=mail){
    const selected=picker?ids:me.repos.map(r=>r.id)
    const data=await a.api('save',{ids:selected,syntax,auto,mail:enabled&&!!a.user?.emailVerified})
    if(review)return run(data.repos)
    if(picker)go('workspace')
    else{update({...me,syntax,auto,mail:data.mail});subscribe(data.mail);say('Preferences saved.')}
  }
  async function confirmEmail(){
    await a.user.reload()
    if(!a.user?.emailVerified)throw Error('Open the verification link in your inbox first, then return here.')
    await a.user.getIdToken(true)
    await save(false,true)
    pending(false)
  }
  const manage=<a className="btn4" href="https://github.com/settings/installations" target="_blank" rel="noreferrer">Manage GitHub access <ExternalLink/></a>
  const access=<div className="box4 empty4"><div className="picon"><Github/></div>
    <h2>Connect your GitHub account</h2>
    <p>Choose the repositories CodeInspector can read. GitHub calls this installing an app. Nothing is installed on your computer.</p>
    {cfg.install?<><a className="btn4 dark" href={cfg.install} target="_blank" rel="noreferrer" onClick={()=>link(true)}><Github/> {connect?'Reopen GitHub':'Connect GitHub'} <ExternalLink/></a>
    <p>{connect?'On GitHub, choose your personal account, select repositories and click Install. Return here to finish.':'Already installed the GitHub App?'}</p>
    <button className={'btn4 '+(connect?'dark':'')} disabled={busy} onClick={()=>act(async()=>{location.assign((await a.api('connect')).url)})}>Continue after installation <ArrowRight/></button></>:setupLink}</div>
  const prefs=<><label className="setting"><input type="checkbox" checked={syntax} disabled={!cfg.syntax||busy} onChange={e=>parse(e.target.checked)}/><span>Check source files<small>Read supported files on the default branch. Project code is never executed or sent to AI providers. Large reviews run in batches.</small></span></label>
    <label className="setting"><input type="checkbox" checked={auto} disabled={!cfg.webhooks||busy} onChange={e=>watch(e.target.checked)}/><span>Review after a push<small>Requires the GitHub App’s Push event subscription. Reviews the latest default branch. A sleeping server can miss events.</small></span></label></>
  return <div className="workspace4"><div className="across">{route!=='workspace'?<a className="accent" href="#workspace"><ArrowLeft/> Workspace</a>:<div className="eyebrow"><GitBranch/> Personal workspace</div>}
    <button className="accent" disabled={busy} onClick={()=>act(()=>signout())}><LogOut/> Sign out</button></div>
    <div className="across row4"><h1>{picker?'Add repositories':profile?'Profile & settings':'Your repositories'}</h1>
    {!picker&&!profile&&<a className="btn4 dark" href="#repos"><Plus/> Add repository</a>}</div>
    <Notice text={callback==='install'?'Choose your personal GitHub account during installation, then continue here.':callback==='restart'?'GitHub authorization expired or was declined. Try again.':null} error/>
    <Notice text={error} error/>{error&&<button className="accent" onClick={()=>refresh(x=>x+1)}><RefreshCw/> Retry</button>}
    <Notice text={note}/>
    {!me?!error&&<p role="status">Opening your workspace…</p>:profile?<div className="box4 settings4">
      <h2><Mail/> {me.email}</h2>
      <p>{a.user?.emailVerified?'Verified email':'Email verification is only required for critical email alerts.'}</p>
      {me.login&&me.repos.length>0?<>{prefs}
        <label className="setting"><input type="checkbox" disabled={!cfg.email||busy} checked={mail} onChange={e=>subscribe(e.target.checked)}/><span>Critical email alerts<small>{cfg.email?'New critical GitHub alerts and open issues labeled bug and critical. Up to 10 emails a day.':'Email delivery needs sender setup.'}</small></span></label>
        {mail&&!a.user?.emailVerified?<div className="flex">{waiting&&<button className="btn4 dark" disabled={busy} onClick={()=>act(confirmEmail)}>I verified my email</button>}
        <button className="btn4" disabled={busy} onClick={()=>act(async()=>{await a.sdk.sendEmailVerification(a.user);pending(true);say('Check your inbox. Return to this page to enable alerts.')})}>{waiting?'Resend link':'Verify email for alerts'}</button></div>:<button disabled={busy} className="btn4 dark" onClick={()=>act(()=>save())}>Save preferences</button>}
        {me.lastMail&&<p>Last email request · {me.lastMail}</p>}
      </>:<a href="#repos" className="accent">Add a repository to configure reviews and email alerts <ArrowRight/></a>}
      <details><summary>Account controls</summary><p>Disconnect clears stored preferences and history. You can also remove access in GitHub.</p><div className="flex">
      {me.login&&<button className="btn4" disabled={busy} onClick={()=>act(async()=>{if(confirm('Clear history and disconnect GitHub?')){await a.api('disconnect');ui.clear();go('workspace')}})}>Disconnect GitHub</button>}
      <button className="btn4 red" disabled={busy} onClick={()=>act(()=>signout(true))}>Delete account</button></div></details>
    </div>:!me.login?access:picker?<div className="box4">
      <div className="across"><strong className="flex"><Github/> @{me.login}</strong><button className="accent" onClick={()=>refresh(x=>x+1)}><RefreshCw/> Refresh list</button></div>
      <label className="search4"><Search/><input type="search" placeholder="Search your repositories" aria-label="Search repositories" value={q} onChange={e=>search(e.target.value)}/></label>
      {!available?!error&&<p>Loading repositories…</p>:<>
        <div className="across"><small>Select all the projects you want to keep in your workspace.</small><strong>{ids.length} / 12</strong></div>
        <div className="projectList">{available.filter(r=>r.name.toLowerCase().includes(q.toLowerCase())).map(r=><label className="setting" key={r.id}>
          <input type="checkbox" disabled={busy||(!ids.includes(r.id)&&ids.length>=12)} checked={ids.includes(r.id)} onChange={e=>select(e.target.checked?[...ids,r.id]:ids.filter(id=>id!==r.id))}/><FolderGit2/><span>{r.name}</span>
        </label>)}
        {!available.some(r=>r.name.toLowerCase().includes(q.toLowerCase()))&&<p>No repositories match. Check GitHub access and refresh the list.</p>}</div>
        <div className="across missing"><small>Missing a repository? Select it in GitHub, then refresh.</small>{manage}</div>
        {prefs}
        <div className="flex bottom4"><button className="btn4 dark" disabled={!ids.length||busy} onClick={()=>act(()=>save(true))}>Save & review <ArrowRight/></button>
        <button className="btn4" disabled={busy} onClick={()=>act(()=>save())}>Save selection</button></div>
      </>}
    </div>:<>
      <div className="box4"><div className="across"><strong className="flex"><Github/> @{me.login}</strong><a className="accent" href="#repos">Manage repositories <ChevronRight/></a></div>
      {!me.repos.length?<p>Select your first repository with Add repository above.</p>:<>
        {me.repos.map(r=><div className="across project4" key={r.id}><strong className="flex"><FolderGit2/>{r.name}</strong><button className="btn4" disabled={busy} onClick={()=>act(()=>run([r]))}>Review <ChevronRight/></button></div>)}
        {me.pending>0&&<Notice text="A push review is pending. Review all to catch up."/>}
        <div className="across bottom4"><button className="btn4 dark" disabled={busy} onClick={()=>act(()=>run(me.repos))}>Review all <ArrowRight/></button><a className="accent" href="#profile"><Bell/> Email & review settings</a></div></>}
      </div>
      <div className="box4"><h2><History/> Recent reviews</h2>
        {!me.history.length&&<p>Your completed reviews will appear here.</p>}
        {me.history.map((s,i)=><div className="across project4" key={i}><div><strong>{s.name}</strong><small>{new Date(s.at).toLocaleString()}{s.commit?' · Push '+s.commit.slice(0,7):''}</small></div>
        <div>{s.total} findings {s.delta!=null?'('+(s.delta>0?'+':'')+s.delta+')':''}<small>{s.critical} critical · {s.gaps} incomplete</small></div></div>)}</div>
    </>}
    <div className="flex extra4"><a href="#logs" className="accent"><FileText/> Review a log locally</a><a href="#public" className="accent">Public repository preview <ArrowRight/></a></div>
  </div>
}
export function mount(a,ui){
  const portal=document.querySelector('#portal'),dashboard=document.querySelector('#dashboard')
  const root=createRoot(portal)
  let callback=new URL(location.href).searchParams.get('github'),ready=false,hasReport=false
  const go=path=>{if(location.hash==='#'+path)render();else location.hash=path}
  function display(show){
    portal.hidden=!show;dashboard.hidden=show
    if(!show)root.render(null)
    if(show&&document.querySelector('#dialog').open)document.querySelector('#dialog').close()
    window.scrollTo(0,0)
  }
  function render(){
    let route=location.hash.slice(1)||'home'
    if(route.startsWith('connect='))route='public'
    if(['features','how'].includes(route)){
      display(true);root.render(<><Top user={a.user} route="home"/><Home user={a.user}/></>)
      requestAnimationFrame(()=>document.getElementById(route)?.scrollIntoView());return
    }
    if(!pages.includes(route))route='home'
    if(!ready&&!['home','login','signup','reset'].includes(route)){root.render(<p className="wide">Opening CodeInspector…</p>);return}
    if(['workspace','profile','repos'].includes(route)&&!a.user)route='login'
    if(a.user&&['login','signup','reset'].includes(route))route='workspace'
    if(route==='report'&&!hasReport)route=a.user?'workspace':'home'
    if(['demo','public','logs','report'].includes(route)){
      display(false)
      if(route!=='report'){hasReport=false;ui.clear()}
      if(route==='demo')ui.demo()
      if(route==='public')ui.public(new URLSearchParams(location.hash.slice(1)).get('connect')||'')
      if(route==='logs')ui.importLogs()
      return
    }
    display(true)
    const run=async list=>{
      ui.clear();hasReport=true;history.pushState(null,'','#report');display(false)
      await a.review(list)
    }
    const info=callback
    if(ready)callback=null
    root.render(<><Top user={a.user} route={route}/>{route==='home'?<Home user={a.user}/>:['login','signup','reset'].includes(route)?
      <Login {...{a,go,route,ready}}/>:<Workspace key={route} callback={info} {...{a,go,route,ui:{...ui,clear:()=>{hasReport=false;ui.clear()}},run}}/>}</>)
  }
  window.addEventListener('hashchange',render)
  if(callback)history.replaceState(null,'',location.pathname+'#repos')
  render()
  a.boot().catch(()=>ui.toast('Sign-in unavailable. Check the connection and reload.')).finally(()=>{
    ready=true
    if(a.user&&!location.hash)history.replaceState(null,'','#workspace')
    render()
  })
  return {go}
}
