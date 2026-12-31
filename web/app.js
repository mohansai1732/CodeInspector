import {sources,levels,guideFor} from './core.js'
import {clean,allItems,count,compare,preserve,importSnapshot,snapshot,evidenceURL} from './core.js'
import {mount} from './portal.js'
import {setupBanner,setupDialog,setupList} from './setup.js'
import {makeAccount} from './account.js'
import {cloudReview,localBrief,setReviewAuth} from './brief.js'
import {parseResults,withDiagnostics,standaloneReport} from './diagnostics.js'
import {github,review,pollMinutes} from './github.js'
import {answer,chunks} from './agent.js'
import {demo} from './demo.js'
import {esc,icon,btn,badge,age,terrain} from './ui.js'

const $=id=>document.getElementById(id)
const dlg=$('dialog'), main=$('main')
let horizon
const started=Date.now()
let cachedCount=0, mode='demo', reports=[], api=null, last=started, errors=[]
let busy=false, names=[], timer, toastTimer, runController=0, watch=false, notify=false, engine='rnn'
let checked=new Set(), inbox=[], unread=0, notes=[], chat=[], scope=null
let filter=defaults()
let engineSelected=false
let engines={gemini:false},autoBrief=false,generated=null,personalDiagnostics={},rowLimit=40
const remoteEngine=()=>engine==='gemini'?engine:null
const reportLabel=()=>cachedCount&&cachedCount===reports.length?'Saved review':cachedCount?'Includes saved reviews':labels[mode]
const timeLabel=()=>mode==='file'?'Report from ':reports.length>1&&cachedCount?'Oldest review ':'Last checked '
const openReport=()=>window.dispatchEvent(new Event('report-open'))
async function detectEngines(){
  try{
    const res=await fetch('/api/status',{cache:'no-store',redirect:'error',signal:AbortSignal.timeout(6000)})
    if(!res.ok)return
    const data=await res.json()
    engines={gemini:data.gemini===true}
    if(!['localhost','127.0.0.1'].includes(location.hostname)&&!account.verified())engines.gemini=false
    if(engines.gemini&&!engineSelected&&engine==='rnn'&&!$('cloud')&&!$('chat'))engine='gemini'
  }catch{/* Static hosting keeps the built-in model. */}
}
async function makeBrief(auto=false){
  const provider=remoteEngine()
  if(auto&&provider!=='gemini')return
  if(!auto&&(!provider||!generated)){ask();return send('Review the current findings',true)}
  const items=list().filter(i=>!i.stale)
  if(!items.length)return
  if(!auto){
    const result=generated
    chat.push({q:'Review the current findings',result});if(chat.length>15)chat.shift()
    return ask()
  }
  const active=runController
  const current=reports
  try{
    const result=await cloudReview(items,'brief',provider)
    if(active!==runController||current!==reports||engine!==provider)return
    generated=result
    const button=document.querySelector('[data-do="brief"]')
    if(button)button.textContent='View review'
    toast('Summary ready. Open View review in the agent brief.')
  }catch(e){
    if(active===runController&&current===reports){
      toast('Local review available. '+clean(e.message,130))
    }
  }
}
function defaults(){return {level:'',repo:'',kind:'',reviewed:'',q:''}}

const labels={demo:'Demo data',live:'Live GitHub',file:'Imported report'}
const short=r=>r.split('/')[1]
// The report array is replaced on import and refresh. Filtering never needs a second sort.
const indexes=new WeakMap()
function index(){
  if(!indexes.has(reports)){
    const sorted=allItems(reports)
    indexes.set(reports,{sorted,rowIndex:new Map(sorted.map((item,i)=>[item.id,i]))})
  }
  return indexes.get(reports)
}
const list=()=>index().sorted
const section=(title,body,action='',cls='')=>`<section class="card ${cls}"><div class="section-head"><h2>${title}</h2>${action}</div>${body}</section>`
const checkedLabel=i=>i.stale?'Stale':checked.has(i.id)?'Reviewed':'Open'
const option=(value,label,selected)=>`<option value="${esc(value)}" ${value===selected?'selected':''}>${esc(label)}</option>`
const external=(url,name)=>`<a class="link" rel="noopener noreferrer" target="_blank" href="${esc(url)}">${esc(name)}</a>`
function toast(t){
  clearTimeout(toastTimer)
  $('toast').textContent=t
  $('toast').hidden=false
  toastTimer=setTimeout(()=>$('toast').hidden=true,5200)
}
function addInbox(title,text,items=[]){
  inbox.unshift({title,text,items:items.slice(0,5).map(({id,title})=>({id,title})),time:new Date().toISOString(),ico:'bell'})
  inbox=inbox.slice(0,40)
  unread++
}
function modal(title,body,cls=''){
  dlg.className=cls
  dlg.innerHTML=`<div class="dialog-head"><h2 id="dialog-title">${esc(title)}</h2>${btn('close','','x','icon','','Close')}</div><div class="dialog-body">${body}</div>`
  if(!dlg.open) dlg.showModal()
  dlg.scrollTop=0
}
function close(){if(dlg.open)dlg.close();dlg.replaceChildren()}
function connectBtn(){return btn('connect',account.user?'Add repository':'Connect GitHub','github','primary')}
function render(){
  if(!reports.length){main.replaceChildren();return}
  const t=reports.length===1?esc(reports[0].repo):'Review · '+reports.length+' repositories'
  const when=timeLabel()
  main.innerHTML=`<div class="lead"><div><div class="row title"><h2>${t}</h2><span class="mode ${mode}">${reportLabel()}</span></div>
  <div class="row date" id="date">${icon('clock',15)}${when}${esc(age(new Date(last).toISOString()).toLowerCase())}</div></div>
  <div class="actions">
    ${btn('coverage','Check coverage','shield')}
    ${mode!=='file'?btn('run',busy?'Checking…':api?.managed?'Run again':'Run check','refresh',busy?'loading':''):''}
    <span class="notifier">${btn('inbox','','bell','icon','','Notifications')}${unread?'<b></b>':''}</span>
    ${btn('settings','','settings','icon','','Settings')}
  </div></div>
  <div id="progress" role="status">${busy?'Reading from GitHub…':''}</div>
  ${errors.length?`<div class="notice alert">${icon('warn')}<div>${errors.map(e=>esc(e.repo)+' — '+esc(e.message)).join('<br>')}</div></div>`:''}
  ${mode==='live'&&api?.managed?setupBanner(reports):''}
  ${overview()}
  <footer><span>${icon('shield',16)} Read-only</span><div>${btn('import','Import data','upload','link small')}${btn('export','Export report','download','link small')}</div></footer>`
  showRows()
  if(busy) main.querySelectorAll('[data-do="run"],[data-do="connect"],[data-do="setup"]').forEach(b=>b.disabled=true)
}
function overview(){
  const items=list(), total=items.length, rc=reports.length
  const grouped=items.some(i=>i.kind==="runtime"&&i.key.startsWith("summary"))
  const hero=`<section class="hero">${horizon??=terrain()}<div class="hero-txt"><div class="hero-label">${icon('shield',20)}${grouped?"Finding groups":"Open findings"}</div>
    <div class="metric"><strong>${total}</strong><span>${rc===1?'in this repository':'across '+rc+' repositories'}</span></div>
    <div class="stats">${levels.map(l=>`<button class="stat ${l.toLowerCase()} ${filter.level===l?'chosen':''}" data-do="severity" data-val="${l}"><i></i><b>${count(items,l)}</b> ${l}</button>`).join('')}</div></div></section>`
  const next=items.find(i=>!checked.has(i.id)&&!i.stale)
  const gaps=reports.flatMap(r=>Object.values(r.checks)).filter(c=>c.state!=='ok').length
  let brief=next?`Review <b>${esc(short(next.repo))}</b> first. ${esc(next.title.replace(/^Critical dependency in /,'A critical alert affects '))}.`:'No fresh findings are waiting for review.'
  if(next) {
    const other=items.filter(i=>i!==next&&!checked.has(i.id)&&!i.stale&&levels.indexOf(i.level)<2)
    brief+=other.length?` Then review ${other.length} other high-priority finding${other.length>1?'s':''}.`:' Check the evidence before acting.'
  }
  if(grouped)brief=esc(items.find(i=>i.kind==="runtime"&&i.key.startsWith("summary")).evidence)
  if(gaps&&mode!=='file') brief+=` ${gaps} source checks are incomplete.`
  const agent=section(`<span class="magic">${icon('spark',21)}</span>Agent brief`,`<p>${brief}</p>
    <form id="quick" class="quick"><input name="q" placeholder="Ask about your findings…" maxlength="500" aria-label="Ask about your findings"><button type="submit" aria-label="Ask agent">${icon('message',19)}</button></form>`,btn('brief',generated?'View review':'Summarize','','link small'),'brief')
  const findings=section(`Findings <span class="total" id="result-count">${total}</span>`,
    `<div id="filter-line"></div><div id="results" class="${rc===1?'singleRepo':''}"></div>`,
    `<div class="row find-actions"><label class="search">${icon('search',17)}<input id="query" aria-label="Search findings" placeholder="Search findings" maxlength="100" value="${esc(filter.q)}"></label>${btn('filter','Filter','filter','compact')}</div>`,'findings')
  return `<div class="grid">${hero}${agent}${findings}</div>`
}
function showRows(){
  const selected=Object.entries(filter).filter(([k,v])=>k!=='q'&&v)
  $('filter-line').innerHTML=selected.map(([k,v])=>btn('unfilter',k==='kind'?sources[v]:v,'x','chip',k)).join('')
  const {sorted,rowIndex}=index(), query=filter.q.trim().toLowerCase()
  const items=sorted.filter(i=>(!filter.level||i.level===filter.level)&&(!filter.repo||i.repo===filter.repo)&&(!filter.kind||i.kind===filter.kind)&&(!filter.reviewed||checkedLabel(i)===filter.reviewed)&&
    (!query||[i.repo,i.evidence,i.title,i.level,sources[i.kind]].join(' ').toLowerCase().includes(query)))
  $('result-count').textContent=items.length

  $('results').innerHTML=items.length?`<div class="thead item"><span>Severity</span><span>Finding</span><span>Repository</span><span>Detected</span><span></span></div>`+items.slice(0,rowLimit).map(i=>`
    <button class="item item-btn" data-do="detail" data-val="${rowIndex.get(i.id)}">
    <span>${badge(i.level)}</span>
    <span class="description"><strong>${esc(i.title)}</strong><small>${esc(sources[i.kind])}${i.stale?' · Stale':''}${checked.has(i.id)?' · Reviewed':''}</small></span>
    <span class="repo-name">${icon('repo',15)}${esc(short(i.repo))}</span>
    <span class="ago">${esc(age(i.at))}</span>${icon('right',16)}</button>`).join('')+(items.length>rowLimit?`<div class="more-rows">${btn('more','Show more findings','plus','compact')}<small>${rowLimit} of ${items.length}</small></div>`:''):
    `<div class="empty">${icon('search',25)}<h3>${list().length?'No matching findings':'No findings in the available data'}</h3>${list().length?btn('reset','Clear filters','','link'):btn('coverage','Review coverage','','link')}</div>`
}
function coverageRows(r,kind=''){
  return Object.entries(sources).filter(([k])=>(!kind||kind===k)&&(!['diagnostic','analysis','syntax','runtime'].includes(k)||r.checks[k])).map(([k,title])=>{
    const c=r.checks[k]||{state:'skip',note:'No data'}
    return `<div class="check-row"><div><strong>${title}</strong><small>${esc(c.note)}</small></div><span class="status ${c.state}">${({ok:'Checked',skip:'Skipped',error:'Unavailable',partial:'Partial'})[c.state]}</span></div>`
  }).join('')
}
function events(rows) {
  const byId=rows.some(x=>x.items?.length)?new Map(list().map((i,j)=>[i.id,j])):null
  return rows.map(x=>`<div class="event"><span class="repo-box">${icon(x.ico)}</span><div><b>${esc(x.title)}</b><p>${esc(x.text)}</p>
    ${(x.items||[]).slice(0,5).map(i=>{const idx=byId.get(i.id);return idx===undefined?'':btn('detail',i.title,'','link',idx)}).join('')}
    <small>${esc(new Date(x.time).toLocaleString())}</small></div></div>`).join('')
}
function detail(j){
  const i=list()[j]
  if(!i) return
  const url=mode==='live'?evidenceURL(i):null
  modal('Finding details',`<div class="row">${badge(i.level)} <span class="mode">${checkedLabel(i)}</span></div><h2 class="finding-title">${esc(i.title)}</h2>
  <p>${esc(i.repo)} · ${esc(sources[i.kind])} · ${i.at?esc(age(i.at)):'Time unknown'}</p>
  ${i.stale?'<p class="notice alert">Last known finding. Refresh failed or returned partial data.</p>':''}
  <h3>Evidence</h3><div class="notice">${esc(i.evidence)}</div>
  <h3>${esc(guideFor(i).title)}</h3><p>${esc(guideFor(i).text)}</p>
  <div class="row wrap-row">${external(guideFor(i).url,'Read the guide')}${url?external(url,'Open on GitHub'):''}</div>
  <p class="tiny">Review status is local to this session. GitHub stays unchanged.</p>
  <div class="dialog-actions">${btn('focus','Ask agent','spark','',j)}${btn('review',checked.has(i.id)?'Mark unreviewed':'Mark reviewed','check','primary',j)}</div>`)
}
function filters(){
  const select=(label,k,choices)=>`<label>${label}<select name="${k}">${option('','All','')}${choices.map(([v,l])=>option(v,l,filter[k])).join('')}</select></label>`
  modal('Filter findings',`<form id="filters" class="fields">${reports.length>1?select('Repository','repo',reports.map(r=>[r.repo,r.repo])):''}
    ${select('Severity','level',levels.map(l=>[l,l]))}${select('Source','kind',Object.entries(sources))}${select('Review status','reviewed',['Open','Reviewed','Stale'].map(l=>[l,l]))}
    <div class="dialog-actions">${btn('reset','Clear filters','','link')}<button class="btn primary">Apply filters</button></div></form>`)
}
function setupIndex(){
  return Number($('setup-repo')?.value||0)
}
function coverage(kind){
  modal('Check coverage',`<p>A check counts when its source returned a complete response for the selected window. A zero can mean missing permission. Coverage cannot guarantee security.</p>${reports.map(r=>`<h3>${esc(r.repo)}</h3>${coverageRows(r,kind)}`).join('')}
  <div class="dialog-actions">${btn('import','Import data','upload')}${connectBtn()}</div>`)
}
function resetSession(){
  cachedCount=0;watch=false;clearInterval(timer)
  autoBrief=false;generated=null;personalDiagnostics={};rowLimit=40;checked.clear();inbox=[];notes=[];chat=[];scope=null;unread=0;filter=defaults();errors=[];api=null;names=[]
}
function startDemo(){
  resetSession(); mode='demo';reports=demo(started); last=Date.now()
  addInbox('Sample review','Review the sample findings.',list().slice(0,3))
  render()
}
function connect(value='',once=false){
  if(once){
    modal('One-time public review',`<form id="connection" data-once class="fields" autocomplete="off">
      <p>Check public workflows, commit checks, branch protection and reported bugs. Private alerts, source checks and email require a connected repository.</p>
      <label>GitHub username or repository URL<input id="target" type="text" required maxlength="180" placeholder="username or owner/repo" value="${esc(value)}" autocapitalize="none" spellcheck="false"></label>
      <small>This replaces the current report and imported notes in this tab. Your saved repositories stay the same.</small>
      <small role="alert" id="failure"></small>
      <div class="dialog-actions">${btn('connect','Back')}<button class="btn primary" type="submit">Find repositories</button></div>
    </form>`)
    $('target').focus()
    return
  }
  modal('Connect GitHub',`<form id="connection" class="fields" autocomplete="off">
    ${btn('account',account.user?'Dashboard':'Sign in to save repositories','github','compact')}
    <p>Read your repositories directly from GitHub. Connecting replaces the current session, including any imported notes.</p>
    <label>GitHub username or repository<input type="text" id="target" maxlength="180" placeholder="username or owner/repo" value="${esc(value)}" autocapitalize="none" spellcheck="false"></label>
    <details><summary>Include security alerts or private repositories</summary>
      <p class="tiny">Optional. Use a fine-grained token limited to your selected repositories. Choose read access for Actions, Checks, Contents, Issues, Dependabot alerts, Code scanning alerts and Secret scanning alerts. Leave other permissions off.</p>
      <label>Read-only token<input id="token" type="password" placeholder="github_pat_…" autocomplete="off" maxlength="300" spellcheck="false"></label>
      <p class="tiny">The token stays in memory in this tab and goes only to api.github.com. Reload to forget it. Leave the username empty to list repositories available to the token.</p>
    </details>
    <div class="notice">${icon('info')}<span>Public mode checks branch protection, workflows, commit checks and issues labeled bug. GitHub security alerts require authorized access.</span></div>
    <small role="alert" id="failure"></small><div class="dialog-actions">${btn('import','Import report','upload','link')}<button class="btn primary" type="submit">Find repositories</button></div>
  </form>`)
  $('target').focus()
}
let pending=null
async function findRepos(form){
  if(pending||busy) return
  const once=form.hasAttribute('data-once')
  const token=once?'':$('token').value.trim(), input=$('target').value.trim()
  if(token&&!/^github_pat_[A-Za-z0-9_]{20,}$/.test(token)) throw new Error('Use a fine-grained GitHub token, or leave this field empty.')
  const client=github(token)
  const submit=form.querySelector('[type=submit]')
  submit.disabled=true;submit.textContent='Reading GitHub…'
  $('failure').textContent=''
  try {
    const repos=await client.list(input)
    if(!form.isConnected||!dlg.open) return
    pending={client,repos,once,input}
    modal('Choose repositories',`<form id="choose" class="fields"><p>Select up to 12 repositories you maintain. ${client.authenticated?'GitHub will check which alerts you can read.':'This review uses public data only.'}</p>
    <div class="choices">${repos.map((r,j)=>`<label class="option"><input type="checkbox" value="${j}" ${j<2?'checked':''}>${icon('repo')}${esc(r)}</label>`).join('')}</div>
    ${once?'':`<label class="option"><input type="checkbox" id="poll" checked>Recheck automatically while this tab is open</label>`}
    ${!once&&engine==='gemini'?`<label class="option"><input type="checkbox" id="auto-brief" checked>Summarize new or changed findings online</label><small>Only categories, counts and severity go to Google. Keep this off for sensitive projects.</small>`:''}
    ${once?'':'<small>New findings appear in the inbox. You can change notifications in Settings.</small>'}
    <small id="failure" role="alert"></small><div class="dialog-actions">${btn('connect','Back')}<button type="submit" class="btn primary">${once?'Run review':'Run first check'}</button></div></form>`)
  } finally {submit.disabled=false;submit.textContent='Find repositories'}
}
function progress(repo,step){
  const msg=short(repo)+' · '+(sources[step]||step)
  if($('progress')) $('progress').textContent=msg
  if($('running')) $('running').textContent=msg
}
async function checkNow(fresh=null){
  if(busy) return
  if(mode==='file'&&!fresh) return importDialog()
  const initial=!!fresh
  const restored=fresh?.client.cached||0
  const allCached=initial&&restored===fresh.names.length
  // Keep local logs and review flags when rechecking the same saved projects.
  const sameProjects=fresh?.client.managed && api?.managed && mode==='live' &&
    names.length===fresh.names.length && names.every((name,i)=>name===fresh.names[i])
  const replace=initial&&!sameProjects
  const before=replace?[]:reports
  const diagnostics=replace&&!(fresh?.client.managed&&api?.managed)?{}:personalDiagnostics
  const run=++runController
  busy=true
  if(!initial)render()
  if(initial&&!allCached) modal('Reviewing GitHub',`<div class="row loading">${icon('refresh')}<span id="running" role="status">Starting checks…</span></div><p>Reading repository metadata. No project code is executed.</p>${btn('stop','Cancel')}`)
  try {
    let result
    if(mode==='demo'&&!fresh){
      result={reports:demo(started).map(r=>withDiagnostics(r,personalDiagnostics[r.repo])),errors:[]}
    } else {
      result=await review(fresh?.client||api,fresh?.names||names,{progress:(repo,step)=>{if(run!==runController) throw Error('Cancelled');progress(repo,step)},previous:before,diagnostics})
    }
    if(run!==runController) return
    if(!result.reports.length){
      if(initial) modal('GitHub check unavailable',`<p>${esc(result.errors[0]?.message||'No results.')}</p><p>Check repository access or try again later.</p><div class="dialog-actions">${btn('import','Import a report','upload')}${connectBtn()}</div>`)
      else toast('GitHub check failed. Earlier results were kept.')
      return
    }
    if(initial){
      if(replace){
        resetSession()
        personalDiagnostics=diagnostics
        mode='live';names=fresh.names;autoBrief=!!fresh.automatic
      }
      api=fresh.client
      if(replace)setWatch(fresh.poll)
      close()
    }
    errors=result.errors
    const priorFailures=before.flatMap(r=>Object.values(r.checks)).filter(c=>c.state==='error').length
    const delta=compare(before,result.reports)
    reports=preserve(before,result.reports)
    cachedCount=restored
    last=api?.managed?Math.min(...reports.map(r=>Date.parse(r.at)||Date.now())):Date.now()
    if(initial)openReport()
    if(allCached)return
    for(const i of [...delta.added,...delta.cleared]) checked.delete(i.id)
    const n=delta.added.length, unavailable=reports.flatMap(r=>Object.values(r.checks)).filter(c=>c.state==='error').length
    const details=restored?`${restored} saved · ${reports.length-restored} checked · ${errors.length} failed`:`${n} new or changed · ${delta.cleared.length} no longer listed · ${unavailable} failed reads`
    if(!restored&&(n||unavailable>priorFailures||errors.some(e=>!reports.some(r=>r.repo===e.repo)))){
      addInbox(n?'Findings to review':'Coverage incomplete',details,delta.added)
      if(notify && n && !initial && mode==='live') sendNotification(n)
    }
    if(n||delta.cleared.length||delta.unknown.length||unavailable)generated=null
    toast((mode==='demo'?'Sample data · ':'')+details)
    if(api?.managed)window.dispatchEvent(new Event('account-reviewed'))
    if(mode==='live'&&n&&autoBrief)void makeBrief(true)
  } finally {
    if(run===runController) {busy=false;render()}
  }
}
function stop(){
  runController++;busy=false;pending=null;close();render()
}
async function sendNotification(n){
  if(!('Notification' in window)||Notification.permission!=='granted')return
  const options={body:n+' new or changed findings. Open CodeInspector to review.',tag:'codeinspector'}
  try {
    const sw=await navigator.serviceWorker.register('./sw.js')
    await navigator.serviceWorker.ready
    await sw.showNotification('CodeInspector',options)
  } catch {
    try {new Notification('CodeInspector',options)} catch {toast('This browser only supports the in-app inbox.')}
  }
}
function setWatch(on){
  clearInterval(timer);watch=on
  if(!on)return
  const mins=pollMinutes(names.length,api.authenticated)
  timer=setInterval(()=>{if(!busy&&!document.querySelector('dialog[open]')) checkNow().catch(e=>toast(e.message))},mins*60000)
}
function settings(){
  const poll=pollMinutes(names.length,api?.authenticated)
  modal('Settings',`<div class="fields">
    ${mode==='live'?`<h3>Notifications</h3>
      <label class="option"><input id="watch" type="checkbox" ${watch?'checked':''}>Check every ${poll} minutes while open</label>
      <label class="option"><input id="notify" type="checkbox" ${notify?'checked':''}>Browser alerts for new findings</label>
      <small>${account.user?'Manage email alerts by clicking your email or avatar.':'Automatic checks require an open tab.'}</small>`:''}
    ${engines.gemini?`<h3>Summaries</h3>
      <label class="option"><input id="cloud" type="checkbox" ${remoteEngine()?'checked':''}>Allow online summaries</label>
      <small>Only finding categories, severity, counts and the task are shared. Your source code and notes stay private.</small>
      ${mode==='live'?`<label class="option"><input id="auto-toggle" type="checkbox" ${autoBrief?'checked':''} ${remoteEngine()?'':'disabled'}>Summarize new findings automatically</label>`:''}`:''}
    <h3>Review data</h3>
    <div class="row wrap-row">${btn('notes','Add notes','book')}${btn('import','Import data','upload')}${btn('export','Export report','download')}</div>
    <small>Export a copy before reloading if you need to keep this report.</small>
    <div class="dialog-actions">${mode!=='demo'?btn('disconnect','Clear this session','','link'):''}${btn('close','Done','','primary')}</div></div>`)
}
function download(name,data){
  const a=document.createElement('a')
  a.href=URL.createObjectURL(new Blob([JSON.stringify(data,null,2)],{type:'application/json'}))
  a.download=name;a.click()
  setTimeout(()=>URL.revokeObjectURL(a.href),5000)
}
function importDialog(j=0,selected='report'){
  modal('Import data',`<form class="fields" id="importer">
    <label>Data type<select id="type">${option('report','CodeInspector report',selected)}${option('diagnostic','Build logs, npm, tests, ESLint or SARIF',selected)}${option('notes','Project notes',selected)}</select></label>
    <p id="import-help"></p>
    <label id="test-target">Repository<select id="test-repo">${reports.map((r,k)=>option(k,r.repo,j)).join('')}</select></label>
    <label id="local-report" hidden>Local project name<input id="local-slug" value="local/my-project" placeholder="owner/project" maxlength="140"></label>

    <label id="paste-row" hidden>Paste a build or runtime log<textarea id="paste-log" maxlength="2000000" placeholder="Paste the error lines here, or select a file below. Remove any secrets first."></textarea></label>
    <label>Local file<input type="file" id="upload" required></label>
    <small>Files are processed in this tab. Keep credentials and personal data out of uploads.</small>
    <small role="alert" id="failure"></small><div class="dialog-actions">${btn('close','Cancel')}<button type="submit" class="btn primary">Import</button></div>
  </form>`)
  setImport()
}
function setImport(){
  const t=$('type').value
  $('paste-row').hidden=t!=='diagnostic'
  $('upload').required=t!=='diagnostic'
  $('test-target').hidden=t!=='diagnostic'||mode==='demo'
  $('local-report').hidden=t!=='diagnostic'||mode!=='demo'

  $('import-help').textContent=({diagnostic:'Paste a log or import .log, .txt, npm audit v2, test, lint or SARIF results. Only one report per type is kept.',report:'Import a JSON export from the dashboard or CLI. This replaces the report in this tab.',notes:'Add a Markdown or plain text file for local Q&A. Use up to 100 KB per file.'})[t]
  $('upload').accept=t==='notes'?'.md,.txt':t==='diagnostic'?'.json,.sarif,.txt,.log':'.json'
  $('upload').value=''
}
async function ingest(form){
  const type=$('type').value, f=$('upload').files[0],j=+$('test-repo').value
  const pasted=type==='diagnostic'?$('paste-log').value.trim():''
  if(!pasted&&(!f||f.size>(type==='notes'?100000:type==='report'?40000000:8000000))) throw new Error('Missing or oversized file.')
  const content=pasted||await f.text()
  if(!form.isConnected||busy)return
  let data
  if(type==='diagnostic'&&(pasted||/\.(log|txt)$/i.test(f.name)))data={runtimeLog:content}
  else if(type!=='notes'){try {data=JSON.parse(content)}catch{throw new Error('This is not valid JSON.')}}
  if(!reports.length&&!['report','diagnostic'].includes(type))throw Error('Import a review or diagnostic first.')
  if(type==='report'){
    const parsed=importSnapshot(data)
    resetSession();mode='file';reports=parsed;last=Math.max(...parsed.map(r=>+new Date(r.at)))
  }else if(type==='diagnostic'){
    const local=mode==='demo'
    const prev=local?null:reports[j]
    const r=local?standaloneReport($('local-slug').value.trim(),data):withDiagnostics(prev,parseResults(prev.repo,data))
    if(local){resetSession();mode='file';reports=[r];last=Date.now()}
    else reports=reports.map((existing,k)=>k===j?r:existing)
    generated=null
    const kind=data?.runtimeLog!==undefined?'runtime':data?.runs?'analysis':'diagnostic'
    const d={kind,items:r.items.filter(i=>i.kind===kind),status:r.checks[kind]}
    personalDiagnostics[r.repo]=[...(personalDiagnostics[r.repo]||[]).filter(x=>x.kind!==kind),d]
    const delta=compare(prev?[prev]:[],[r])
    for(const item of [...delta.added,...delta.cleared])checked.delete(item.id)
    if(delta.added.length)addInbox('New diagnostics',d.status.note,delta.added)
    filter=defaults();filter.kind=kind;if(reports.length>1)filter.repo=r.repo
  }else {
    const extra=chunks(f.name,content)
    if(notes.length+extra.length>450) throw new Error('This session has reached its notes limit. Clear the session first.')
    notes.push(...extra)
  }
  close();render();openReport();toast('Imported '+clean(pasted?'log':f.name,90))
  if(type==='notes') ask()
}
async function generate(system,input){
  if(engine==='ollama'){
    if(!['localhost','127.0.0.1'].includes(location.hostname)) throw Error()
    const res=await fetch('/local/answer',{method:'POST',redirect:'error',headers:{'Content-Type':'application/json'},body:JSON.stringify({input}),signal:AbortSignal.timeout(50000)})
    if(!res.ok)throw Error()
    return (await res.json()).text
  }
  if(engine!=='device'||!globalThis.LanguageModel)throw Error()
  const session=await LanguageModel.create({initialPrompts:[{role:'system',content:system}],signal:AbortSignal.timeout(120000)})
  try {return await session.prompt(input)} finally {session.destroy()}
}
function chatHTML(){
  return chat.map(m=>`<div class="question">${esc(m.q)}</div><div class="answer"><small>${icon('spark',15)} ${m.result?'Review assistant':'Retrieving evidence…'}</small>
    ${m.result?`<p>${esc(m.result.text)}</p>${m.result.refs.map((ref,i)=>`<details><summary>[${i+1}] ${esc(ref.title)}</summary><p>${esc(ref.text)}</p>${ref.url?external(ref.url,'Read guide'):''}</details>`).join('')}`:''}</div>`).join('')
}
function ask(item=null){
  scope=item
  modal('Ask agent',`<div class="chat-meta"><span class="mode">${reportLabel()}</span><span>${notes.length} note passages</span>${btn('notes','Add notes','plus','link small')}</div>
    <div id="messages">${chat.length?chatHTML():`<div class="intro"><span class="magic">${icon('spark',24)}</span><h2>What needs a closer look?</h2><p>Ask about findings, build logs or project notes. Expand a source to see the evidence.</p></div>`}</div>
    ${scope?`<div class="notice">${esc(scope.title)}${btn('ask','','x','icon','','Remove focus')}</div>`:
      `<div class="suggestions">${['What should I fix first?',list().some(i=>i.kind==='runtime'&&i.key.startsWith('summary'))?'How many vulnerabilities did npm report?':'Which checks failed?','What checks were skipped?'].map(q=>btn('suggest',q,'','chip',q)).join('')}</div>`}
    <form class="quick" id="chat"><input name="q" id="question" placeholder="Ask about your findings…" aria-label="Your question" maxlength="500" required><button type="submit" class="btn primary">Ask</button></form>
    <div class="row chat-bottom">${btn('settings','Settings','settings','link small')}${btn('clearChat','Clear chat','','link small')}</div>`,'chat')
  $('question').focus()
  $('messages').scrollTop=$('messages').scrollHeight
}
async function send(q,full=false){
  const question=clean(q,500)
  if(!question||!$('chat')||$('chat').querySelector('button').disabled)return
  const msg={q:question};chat.push(msg);if(chat.length>15)chat.shift()
  const area=$('messages'),form=$('chat')
  form.querySelector('button').disabled=true
  $('question').value=''
  area.innerHTML=chatHTML();area.scrollTop=area.scrollHeight
  if(full&&remoteEngine()){
    try{msg.result=await cloudReview(list(),'brief',remoteEngine())}
    catch(e){
      msg.result=localBrief(list())
      msg.result.engine+=' · '+clean(e.message,140)
    }
  }else if(full)msg.result=localBrief(list())
  else msg.result=await answer(question,reports,{notes,focus:scope,neural:engine!=='search',remote:remoteEngine(),generate:['device','ollama'].includes(engine)?generate:null})
  if(area.isConnected){
    area.innerHTML=chatHTML()
    area.scrollTop=area.scrollHeight
    form.querySelector('button').disabled=false
    $('question').focus()
  }
}
function error(e){
  if($('failure')) $('failure').textContent=e.message
  else toast(e.message)
}
document.addEventListener('submit',async e=>{
  if(e.target.closest('#portal'))return
  e.preventDefault()
  const form=e.target
  try {
    switch(form.id){

      case 'connection':return await findRepos(form)
      case 'choose':{
        const selected=Array.from(form.querySelectorAll('.choices input:checked'),el=>pending.repos[+el.value])
        if(!selected.length||selected.length>12) throw new Error('Choose between 1 and 12 repositories.')
        const client=pending.client;pending=null
        return await checkNow({client,names:selected,poll:!!$('poll')?.checked,automatic:$('auto-brief')?.checked})
      }
      case 'quick':{const q=form.elements.q.value;form.reset();ask();return await send(q)}
      case 'chat':return await send(form.elements.q.value)
      case 'filters':filter={...filter,...Object.fromEntries(new FormData(form))};close();return render()
      case 'importer':return await ingest(form)
    }
  } catch(e){error(e)}
})
document.addEventListener('click',async e=>{
  if(e.target.closest('#portal'))return
  const el=e.target.closest('[data-do]')
  if(!el)return
  e.preventDefault()
  const k=el.dataset.do,v=el.dataset.val,j=Number(v)
  if(busy&&!['stop','close'].includes(k))return toast('Finishing the current review…')
  if(k!=='connect'&&k!=='close'&&$('choose'))return
  try{
    switch(k){

      case 'close':if($('running'))return stop();pending=null;return close()
      case 'stop':return stop()
      case 'account':close();return portal.go(account.user?'dashboard':'login')
      case 'connect':{
        const prior=pending
        pending=null
        if(prior?.once)return connect(prior.input,true)
        if(account.user){close();return window.dispatchEvent(new Event('add-repository'))}
        return connect()
      }
      case 'setup':
        if(mode==='live'&&api?.managed&&reports[j])modal('Repository setup',setupDialog(reports,j),'setup-dialog')
        return
      case 'setup-refresh':{
        const chosen=reports[setupIndex()]
        if(mode!=='live'||!api?.managed||!chosen)return
        close()
        // Use the current authenticated client. Refresh just this repository, even in Review all.
        return await checkNow({client:api,names:[chosen.repo],poll:false,automatic:false})
      }
      case 'run':return await checkNow()
      case 'brief':return await makeBrief()
      case 'more':rowLimit+=40;return showRows()
      case 'severity':filter.level=filter.level===v?'':v;return render()
      case 'filter':return filters()
      case 'reset':filter=defaults();close();return render()
      case 'unfilter':filter[v]='';return render()
      case 'detail':return detail(j)
      case 'review':{
        const item=list()[j]
        if(checked.has(item.id))checked.delete(item.id);else checked.add(item.id)
        close();render();return toast('Local review updated.')
      }
      case 'coverage':return coverage(v)
      case 'settings':return settings()
      case 'inbox':
        unread=0;render()
        return modal('Notifications',`<div class="events">${events(inbox)||'<p>No notifications in this session.</p>'}</div><div class="dialog-actions">${btn('settings','Notification settings','settings')}</div>`)
      case 'logs':return importDialog(0,'diagnostic')
      case 'import':return importDialog()
      case 'notes':return importDialog(0,'notes')

      case 'export':return download('codeinspector-'+mode+'.json',snapshot(reports))
      case 'ask':return ask()
      case 'focus':{const i=list()[j];ask(i);return await send('How should I review '+i.title+'?')}
      case 'suggest':return await send(v)
      case 'clearChat':chat=[];return ask()
      case 'disconnect':clearWorkspace();window.dispatchEvent(new Event('report-clear'));return portal.go(account.user?'dashboard':'login')
    }
  }catch(e){error(e)}
})
document.addEventListener('input',e=>{
  if(e.target.id==='query'){rowLimit=40;filter.q=e.target.value;showRows()}
})
document.addEventListener('change',async e=>{
  const el=e.target
  if(el.id==='setup-repo'&&reports[setupIndex()]){
    $('setup-list').innerHTML=setupList(reports[setupIndex()])
  }
  if(el.id==='type') setImport()
  if(el.id==='cloud'){
    engineSelected=true;engine=el.checked?'gemini':'rnn';generated=null
    if(engine!=='gemini')autoBrief=false
    if($('auto-toggle')){$('auto-toggle').disabled=engine!=='gemini';$('auto-toggle').checked=autoBrief}
    render()
  }
  if(el.id==='auto-toggle')autoBrief=el.checked&&engine==='gemini'
  if(el.id==='watch') setWatch(el.checked)
  if(el.id==='notify'){
    if(!el.checked){notify=false;return}
    try {
      notify='Notification' in window && await Notification.requestPermission()==='granted'
    } catch {notify=false}
    el.checked=notify
    if(!notify){el.checked=false;modal('Browser alerts unavailable','<p>Your browser did not grant permission. New findings still appear in the inbox while the dashboard is open.</p>'+btn('settings','Back to settings'))}
  }
})
dlg.addEventListener('cancel',e=>{e.preventDefault();if($('running'))stop();else{pending=null;close()}})
window.addEventListener('keydown',e=>{
  if(!$('dashboard').hidden&&reports.length&&!document.querySelector('dialog[open]')&&(e.metaKey||e.ctrlKey)&&e.key==='k'&&!busy&&!dlg.open){e.preventDefault();ask()}
})
setInterval(()=>{
  if($('date')) $('date').innerHTML=icon('clock',15)+timeLabel()+esc(age(new Date(last).toISOString()).toLowerCase())
},60000)
function clearWorkspace(){
  account.clear()
  runController++;busy=false;pending=null;notify=false;close();resetSession()
  mode='demo';reports=[];main.replaceChildren();$('toast').hidden=true;engine='rnn';engineSelected=false
}
const account=makeAccount({toast,run:async(client,names)=>{
  if(!client.cached)void detectEngines()
  await checkNow({client,names,poll:false,automatic:false})
}})
setReviewAuth(account.headers)
const portal=mount(account,{
  clear:clearWorkspace,close,running:()=>busy,
  demo:()=>{startDemo();void detectEngines()},
  public:connect,
  importLogs:()=>importDialog(0,'diagnostic'),
  toast
})
