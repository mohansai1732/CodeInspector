import React,{useState,useEffect,useLayoutEffect,useRef,useMemo} from 'react'
import {createRoot} from 'react-dom/client'
import {ArrowLeft,ArrowRight,ChevronRight,Github,Search,Mail,RefreshCw,ExternalLink,Plus,Eye,EyeOff,LogOut,History,FolderGit2,FileText,LayoutDashboard,X} from 'lucide-react'

const docs='https://github.com/mohansai1732/CodeInspector/blob/main/docs/SETUP.md'
const brand=<a className="brand" href="#dashboard"><img src="./mark.svg" alt=""/>CodeInspector</a>
const setupLink=<a className="accent" href={docs} target="_blank" rel="noreferrer">Read setup guide <ExternalLink/></a>
function Notice({text,error=false}){
  return text?<div role={error?'alert':'status'} className={'note4 '+(error?'err':'')}>{text}</div>:null
}
function Login({a,route,go,ready,ui}){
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
      else if(reset){note(await a.reset(email));return}
      else{
        const pw=e.currentTarget.elements.password.value
        await (create?s.createUserWithEmailAndPassword:s.signInWithEmailAndPassword)(a.auth,email.trim(),pw)
      }
      ui.clear();go('dashboard')
    }catch(err){fail(a.describe(err))}finally{wait(false)}
  }
  const title=create?'Create your account':reset?'Reset your password':'Sign in'
  return <section className="authBack"><div className="box4 authCard">
    {brand}
    <h1>{title}</h1><p>{create?'Start with your email. You can connect GitHub after signup.':reset?'Enter the email you used to create your account.':'Access your repositories and review history.'}</p>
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
    <div className="guestLinks"><a href="#public"><Github/> Public repository</a><a href="#logs"><FileText/> Review a log</a></div>
  </div></section>
}

function Dialog({title,close,busy,children,footer}){
  const ref=useRef(null)
  useLayoutEffect(()=>{
    const node=ref.current
    node.showModal()
    if(!window.matchMedia?.('(pointer: coarse)').matches)node.querySelector('input[type=search]')?.focus()
    return ()=>node.close()
  },[])
  return <dialog className="panel" aria-labelledby="panelTitle" ref={ref}
    onCancel={e=>{e.preventDefault();if(!busy)close()}}
    onClick={e=>{if(e.target===ref.current&&!busy)close()}}>
    <div className="across panelHead"><h2 id="panelTitle">{title}</h2>
      <button aria-label="Close" disabled={busy} onClick={close}><X/></button></div>
    <div className="panelBody">{children}</div>
    {footer&&<div className="panelFoot">{footer}</div>}
  </dialog>
}

function Credentials({a,busy,act,clearNotice}){
  const [kind,edit]=useState('')
  const providers=a.user.providerData?.map(p=>p.providerId)||[]
  const provider=providers.includes('password')?'password':providers.find(p=>['google.com','github.com'].includes(p))||'password'
  function choose(next){
    clearNotice()
    edit(next)
  }
  async function submit(e){
    e.preventDefault()
    const form=e.currentTarget
    const values=Object.fromEntries(new FormData(form))
    await act(async()=>{
      const message=await a.change({...values,kind,provider})
      form.reset()
      edit('')
      return message
    })
  }
  if(!kind)return <div className="flex accessLinks">
    <button disabled={busy} className="btn4" onClick={()=>choose('email')}>Change email</button>
    <button disabled={busy} className="btn4" onClick={()=>choose('password')}>Change password</button>
  </div>
  return <form className="credentials" onSubmit={submit}>
    <h3>{kind==='email'?'Change email':'Change password'}</h3>
    {provider==='password'?<>
      <label>Current password<input type="password" autoComplete="current-password" name="current" required/></label>
      <button className="accent" type="button" disabled={busy} onClick={()=>act(()=>a.reset(a.user.email))}>Forgot password?</button>
    </>:<small>Confirm your identity with {provider==='google.com'?'Google':'GitHub'} when prompted.</small>}
    {kind==='email'?<>
      <label>New email address<input type="email" name="email" autoComplete="email" required/></label>
      <small>Your current email stays active until you confirm the new address.</small>
    </>:<>
      <label>New password<input type="password" autoComplete="new-password" minLength={6} name="password" required/></label>
      <label>Confirm new password<input type="password" autoComplete="new-password" minLength={6} name="confirmation" required/></label>
    </>}
    <div className="flex">
      <button className="btn4 dark" disabled={busy}>{busy?'Please wait…':kind==='email'?'Send verification link':'Update password'}</button>
      <button className="btn4" type="button" disabled={busy} onClick={()=>choose('')}>Cancel</button>
    </div>
  </form>
}

function Preferences({cfg,syntax,parse,auto,watch,busy}){
  return <div className="options">
    <label className="setting"><input type="checkbox" checked={syntax} disabled={!cfg.syntax||busy} onChange={e=>parse(e.target.checked)}/>
      <span>Check source files<small>{cfg.syntax?'Parse supported files without running your code or sending it to AI providers.':'Source checks are disabled on this server.'}</small></span></label>
    <label className="setting"><input type="checkbox" checked={auto} disabled={!cfg.webhooks||busy} onChange={e=>watch(e.target.checked)}/>
      <span>Review after a push<small>{cfg.webhooks?'Review the default branch when GitHub delivers a push event.':'Requires a configured GitHub webhook.'}</small></span></label>
  </div>
}

function matchesQuery(repo,query){
  const value=query.trim().replace(/^https?:\/\/github\.com\//i,'').replace(/\/$/,'').replace(/\.git$/i,'')
  return repo.name.toLowerCase().includes(value.toLowerCase())
}

// Changes stay in this dialog until Save. Closing unmounts the draft.
function AccountPanel({a,me,profile,close,onSave,callback,disconnect,remove,reviewPublic}){
  const [syntax,parse]=useState(!!me.syntax),[auto,watch]=useState(!!me.auto)
  const [mail,subscribe]=useState(!!me.mail&&!!a.user?.emailVerified),[waiting,pending]=useState(false)
  const [available,list]=useState(null),[ids,select]=useState(()=>me.repos.map(r=>r.id))
  const [q,search]=useState(''),[connect,link]=useState(false),[reload,refresh]=useState(0)
  const [busy,wait]=useState(false),[error,fail]=useState(''),[note,say]=useState('')
  const cfg=a.config, picker=!profile&&!!me.login
  const [loading,setLoading]=useState(picker),[added,highlight]=useState(()=>new Set())
  const previousList=useRef(null),returning=useRef(false)
  const installation=Number.isSafeInteger(me.installationId)&&me.installationId>0
    ?'https://github.com/settings/installations/'+me.installationId:cfg.install
  function refreshList(){
    returning.current=false
    setLoading(true);refresh(n=>n+1)
  }
  // Only recheck on return from the access link. Mobile browsers can fire both events.
  useEffect(()=>{
    if(!picker)return
    function onReturn(){
      if(returning.current&&!document.hidden)refreshList()
    }
    window.addEventListener('focus',onReturn)
    document.addEventListener('visibilitychange',onReturn)
    return ()=>{
      window.removeEventListener('focus',onReturn)
      document.removeEventListener('visibilitychange',onReturn)
    }
  },[picker])
  useEffect(()=>{
    if(!picker)return
    let cancel=false
    fail('');say('')
    a.api('repositories').then(({repos})=>{
      if(cancel)return
      const allowed=new Set(repos.map(r=>r.id))
      const before=previousList.current
      const fresh=before?repos.filter(r=>!before.has(r.id)):[]
      previousList.current=allowed
      select(previous=>previous.filter(id=>allowed.has(id)))
      highlight(new Set(fresh.map(r=>r.id)))
      if(fresh.length){
        search(value=>fresh.every(r=>matchesQuery(r,value))?value:'')
        say('Select the new repositories below, then save your selection.')
      }else if(before){
        say('No new repositories found. Check that you saved access on GitHub.')
      }
      list(repos)
    }).catch(e=>{if(!cancel){list(null);fail(a.describe(e))}})
      .finally(()=>{if(!cancel)setLoading(false)})
    return ()=>{cancel=true}
  },[reload,picker])
  function quickReview(){
    const changed=ids.length!==me.repos.length||me.repos.some(r=>!ids.includes(r.id))||
      syntax!==!!me.syntax||auto!==!!me.auto
    if(changed&&!confirm('Discard unsaved changes and start a public review?'))return
    close()
    const query=q.trim()
    const target=query&&me.login&&!query.includes('/')?me.login+'/'+query:query||me.login||''
    reviewPublic(target,true)
  }
  async function act(fn){
    if(busy)return
    wait(true);fail('');say('')
    try{
      const message=await fn()
      if(typeof message==='string')say(message)
    }catch(e){fail(a.describe(e))}finally{wait(false)}
  }
  async function save(review=false){
    const data=await a.api('save',{ids,syntax,auto,mail:mail&&!!a.user?.emailVerified})
    onSave({...me,repos:data.repos,mail:data.mail,syntax,auto},review)
  }
  async function confirmEmail(){
    await a.user.reload()
    if(!a.user?.emailVerified)throw Error('Open the verification link in your inbox first, then return here.')
    await a.user.getIdToken(true)
    await save()
  }
  const prefs=<Preferences {...{cfg,syntax,parse,auto,watch,busy}}/>
  const matches=available?.filter(r=>matchesQuery(r,q))
    .sort((a,b)=>Number(added.has(b.id))-Number(added.has(a.id)))
  const actions=picker&&available?<><button className="btn4" disabled={busy||loading} onClick={()=>act(()=>save())}>Save selection</button>
    <button className="btn4 dark" disabled={!ids.length||busy||loading} onClick={()=>act(()=>save(true))}>Save & review <ArrowRight/></button></>:null
  const publicAction=<button type="button" className="accent" disabled={busy} onClick={quickReview}>Review a public repository once <ArrowRight/></button>
  return <Dialog title={profile?'Profile & settings':'Add repository'} close={close} busy={busy} footer={actions}>
    <Notice text={error} error/>{!picker&&<Notice text={note}/>}
    {profile?<div className="profile4">
      <strong className="flex"><Mail/>{me.email}</strong>
      <p>{a.user?.emailVerified?'Verified email':'Verify your email only if you want critical alerts.'}</p>
      <Credentials {...{a,busy,act}} clearNotice={()=>{fail('');say('')}}/>
      {me.login&&me.repos.length>0?<>{prefs}
        <label className="setting"><input type="checkbox" disabled={!cfg.email||busy} checked={mail} onChange={e=>subscribe(e.target.checked)}/>
          <span>Critical email alerts<small>{cfg.email?'Receive new critical GitHub alerts and critical bug reports. Up to 10 emails a day.':'Email delivery needs sender setup.'}</small></span></label>
        {mail&&!a.user?.emailVerified?<div className="flex">
          {waiting&&<button className="btn4 dark" disabled={busy} onClick={()=>act(confirmEmail)}>I verified my email</button>}
          <button className="btn4" disabled={busy} onClick={()=>act(async()=>{await a.sdk.sendEmailVerification(a.user);pending(true);say('Open the link in your inbox, then return here.')})}>{waiting?'Resend link':'Verify email for alerts'}</button></div>:
        <button disabled={busy} className="btn4 dark" onClick={()=>act(()=>save())}>Save preferences</button>}
        {me.lastMail&&<p>Last email request · {me.lastMail}</p>}
      </>:<p>Add a repository to configure reviews and email alerts.</p>}
      <details><summary>Account controls</summary>
        <p>Disconnecting clears stored preferences and review history.</p>
        <div className="flex">
        {me.login&&<button className="btn4" disabled={busy} onClick={()=>act(disconnect)}>Disconnect GitHub</button>}
        <button className="btn4 red" disabled={busy} onClick={()=>act(remove)}>Delete account</button></div>
      </details>
    </div>:!me.login?<div className="connect4">
      <Notice text={callback==='install'?'Install on your personal GitHub account first.':callback==='restart'?'Authorization expired or was declined. Try again.':null} error/>
      <Github/><h3>Connect GitHub</h3>
      <p>Choose your personal account and the repositories to share. Click Install on GitHub, then return here to authorize read access.</p>
      {cfg.install?<><a className="btn4 dark" href={cfg.install} target="_blank" rel="noreferrer" onClick={()=>link(true)}>{connect?'Reopen GitHub':'Choose repositories on GitHub'} <ExternalLink/></a>
        <button className="accent" disabled={busy} onClick={()=>act(async()=>{location.assign((await a.api('connect')).url)})}>Continue after installation <ArrowRight/></button></>:setupLink}
      {publicAction}
    </div>:<>
      <div className="across"><strong className="flex"><Github/> @{me.login}</strong>
        <button disabled={busy||loading} className="accent" onClick={refreshList}><RefreshCw/> {loading?'Refreshing…':'Refresh list'}</button></div>
      <label className="search4"><Search/><input type="search" placeholder="Search by name or GitHub URL" aria-label="Search repositories" value={q} onChange={e=>search(e.target.value)}/></label>
      <Notice text={note}/>
      {available&&<>
        <div className="across selection"><small>Checked repositories stay on your dashboard.</small><b>{ids.length} / 12</b></div>
        <div className="projectList" key={reload} aria-busy={loading}>{matches.map(r=><label className="setting" key={r.id}>
          <input type="checkbox" disabled={busy||loading||(!ids.includes(r.id)&&ids.length>=12)} checked={ids.includes(r.id)} onChange={e=>select(e.target.checked?[...ids,r.id]:ids.filter(id=>id!==r.id))}/>
          <FolderGit2/><span>{r.name}</span>{added.has(r.id)&&<b className="newRepo">New</b>}</label>)}
          {!matches.length&&<p>{q?'No match in your connected repositories.':'No repositories shared yet.'}</p>}</div>
      </>}
      <div className="moreRepos">
        {installation&&<a className="btn4" href={installation} target="_blank" rel="noopener noreferrer"
          onClick={()=>{returning.current=true}}><Plus/> Add from GitHub <ExternalLink/></a>}
        <small>On GitHub, go to <b>Repository access → Select repositories</b>. Keep existing projects selected, add more and click <b>Save</b>. This list refreshes when you return.</small>
        {publicAction}
      </div>
      {available&&prefs}
    </>}
  </Dialog>
}


function Dashboard({a,ui,go,route,callback}){
  const [me,update]=useState(null),[error,fail]=useState(''),[busy,wait]=useState(false)
  const [panel,open]=useState(route==='repos'||callback?'repos':route==='profile'?'profile':null)
  const [refresh,reload]=useState(0)
  const [view,setView]=useState('home')
  const history=view==='history',detail=view==='report'
  function showReport(){
    setView('report')
    window.scrollTo(0,0)
  }
  const user=a.user
  useEffect(()=>{
    if(!user)return
    let cancel=false
    fail('')
    a.api('me').then(d=>{if(!cancel){a.sync(d);update(d)}}).catch(e=>{if(!cancel)fail(a.describe(e))})
    return ()=>{cancel=true}
  },[refresh,user])
  useEffect(()=>{
    const home=()=>setView('home')
    const reviewed=()=>reload(x=>x+1)
    const add=()=>open('repos')
    window.addEventListener('report-clear',home)
    window.addEventListener('report-open',showReport)
    window.addEventListener('account-reviewed',reviewed)
    window.addEventListener('add-repository',add)
    return ()=>{
      window.removeEventListener('report-clear',home)
      window.removeEventListener('report-open',showReport)
      window.removeEventListener('account-reviewed',reviewed)
      window.removeEventListener('add-repository',add)
    }
  },[])
  useLayoutEffect(()=>{
    const results=document.getElementById('dashboard')
    results.hidden=history||!!user&&!detail
    return ()=>{results.hidden=true}
  },[history,user,detail])
  async function signout(remove=false){
    if(remove){
      if(!confirm('Permanently delete your login, preferences and review history?'))return
      await a.api('delete')
    }
    await a.sdk.signOut(a.auth)
    ui.clear();go('login')
  }
  async function disconnect(){
    if(!confirm('Clear history and disconnect GitHub?'))return
    await a.api('disconnect')
    ui.clear();navigate(false);open(null);update(null);reload(x=>x+1)
  }
  async function run(rows,reuse=true){
    if(busy||ui.running())return ui.toast('A review is already in progress.')
    wait(true);fail('')
    try{
      await a.review(rows,reuse)
    }catch(e){fail(a.describe(e))}finally{wait(false)}
  }
  function saved(data,review){
    const changed=!!me.syntax!==data.syntax||me.repos.some(r=>!data.repos.some(v=>v.id===r.id))
    if(changed)ui.clear()
    a.sync(data);update(data);open(null)
    if(changed||panel==='repos')navigate(false)
    if(review)void run(data.repos,false)
    else ui.toast(panel==='profile'?'Preferences saved.':'Repositories updated.')
  }
  function navigate(next){
    setView(next?'history':'home');window.scrollTo(0,0)
    if(next)reload(x=>x+1)
  }
  const projects=me?.repos||[]
  const latest=useMemo(()=>{
    const rows=new Map()
    for(const row of me?.history||[])if(!rows.has(row.name))rows.set(row.name,row)
    return rows
  },[me?.history])
  const date=s=>new Date(s.at).toLocaleString(undefined,{month:'short',day:'numeric',hour:'numeric',minute:'2-digit'})
  return <div className="console4">
    <aside className="rail">
      <div onClick={e=>{if(user){e.preventDefault();navigate(false)}}}>{brand}</div>
      <div className="railLinks">
        <button aria-current={!history?'page':undefined} onClick={()=>navigate(false)}><LayoutDashboard/> Dashboard</button>
        {user&&<button aria-current={history?'page':undefined} onClick={()=>navigate(true)}><History/> Review history</button>}
        <button disabled={busy} onClick={()=>ui.importLogs()}><FileText/> Add logs</button>
      </div>
      <div className="account4">
        {user?<><button className="identity4" disabled={!me||busy} onClick={()=>open('profile')} title={user.email} aria-label={'Open profile for '+user.email} aria-haspopup="dialog">
          <span>{user.email?.[0]?.toUpperCase()}</span><strong>{user.email}</strong></button>
          <button title="Sign out" aria-label="Sign out" disabled={busy} onClick={()=>signout().catch(e=>fail(a.describe(e)))}><LogOut/></button></>:
          <a className="btn4 dark full" href="#login">Sign in <ArrowRight/></a>}
      </div>
    </aside>
    <div className="content4">
      {detail&&user?<button className="accent back4" onClick={()=>navigate(false)}><ArrowLeft/> Back to dashboard</button>:
      <div className="across row4">
        <h1>{history?'Review history':'Dashboard'}</h1>
        {!history&&<div className="flex">
          {projects.length>1&&<button disabled={busy} className="btn4" onClick={()=>run(projects)}><RefreshCw/> Review all</button>}
          <button className="btn4 dark" disabled={busy||!!user&&!me} onClick={()=>user?open('repos'):ui.public('')}><Plus/> Add repository</button>
        </div>}
      </div>}
      <Notice text={error} error/>{error&&<button className="accent" onClick={()=>reload(x=>x+1)}><RefreshCw/> Retry</button>}
      {user&&!detail&&(!me?!error&&<p role="status">Opening dashboard…</p>:history?
        <section className="table4">
          {!me.history.length&&<div className="nothing"><History/><h2>No reviews yet</h2><p>Run a review from the dashboard to see its summary here.</p></div>}
          {me.history.map((s,i)=><div className="project4" key={i}><div><strong>{s.name}</strong><small>{date(s)}{s.commit?' · Push '+s.commit.slice(0,7):''}</small></div>
            <div>{s.total} findings {s.delta!=null?'('+(s.delta>0?'+':'')+s.delta+')':''}<small>{s.critical} critical · {s.gaps} incomplete</small></div></div>)}
        </section>:<>
          {me.pending>0&&<Notice text="A push review is pending. Run a review to catch up."/>}
          <section className="table4">
            {!projects.length?<div className="nothing"><FolderGit2/><h2>No repositories yet</h2><p>Choose <b>Add repository</b> to start your first GitHub review.</p></div>:<>
              <div className="repoLine columns"><span>Repository</span><span>Last review</span><span>Findings</span><span/></div>
              {projects.map(r=>{
                const s=latest.get(r.name)
                return <div key={r.id} className="repoLine">
                  <strong className="repoTitle"><FolderGit2/>{r.name}</strong>
                  <span className="last4">{s?date(s):'Not reviewed'}</span>
                  <span className="finds4">{s?<>{s.total}<span className="mobileLabel"> findings</span>{s.critical>0&&<b>{s.critical} critical</b>}</>:'—'}</span>
                  <button className="btn4 review4" disabled={busy} onClick={()=>run([r])}>Review <ChevronRight/></button></div>
              })}
            </>}
          </section>
        </>)}
    </div>
    {panel&&me&&<AccountPanel {...{a,me,callback,disconnect}} reviewPublic={ui.public} profile={panel==='profile'} close={()=>open(null)} onSave={saved} remove={()=>signout(true)}/>}
  </div>
}

export function mount(a,ui){
  const root=createRoot(document.querySelector('#portal'))
  let callback=new URL(location.href).searchParams.get('github'),ready=false
  function go(path){
    if(location.hash==='#'+path)render()
    else location.hash=path
  }
  function render(){
    ui.close()
    window.scrollTo(0,0)
    let route=location.hash.slice(1)
    const target=route.startsWith('connect=')?new URLSearchParams(route).get('connect'):''
    if(target)route='public'
    const guest=['logs','public','demo'].includes(route)
    if(!ready&&!['login','signup','reset'].includes(route)){
      root.render(<div role="status" className="authBack">Opening dashboard…</div>);return
    }
    if(!a.user&&!guest){
      if(!['login','signup','reset'].includes(route))route='login'
      root.render(<Login {...{a,ui,go,route,ready}}/>)
      return
    }
    const show=callback
    callback=null
    if(!guest&&route!=='dashboard')history.replaceState(null,'',location.pathname+'#dashboard')
    root.render(<Dashboard key={(a.user?.uid||a.user?.email||'guest')+route} {...{a,ui,go,route}} callback={show}/>)
    if(route==='demo'){ui.clear();ui.demo()}
    if(route==='public')ui.public(target)
    if(route==='logs')ui.importLogs()
  }
  window.addEventListener('hashchange',render)
  if(callback)history.replaceState(null,'',location.pathname+'#repos')
  render()
  a.boot().catch(()=>ui.toast('Sign-in unavailable. Check your connection and reload.')).finally(()=>{ready=true;render()})
  return {go}
}
