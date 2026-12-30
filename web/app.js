import {sources,levels,guideFor} from './core.js'
import {clean,allItems,count,compare,preserve,applyTests,importSnapshot,snapshot,evidenceURL} from './core.js'
import {mount} from './portal.js'
import {makeAccount} from './account.js'
import {cloudReview,localBrief,setReviewAuth} from './brief.js'
import {parseResults,withDiagnostics,standaloneReport} from './diagnostics.js'
import {github,review,pollMinutes} from './github.js'
import {answer,chunks} from './agent.js'
import {demo} from './demo.js'
import {esc,icon,btn,badge,age,terrain} from './ui.js'

const $=id=>document.getElementById(id)
const dlg=$('dialog'), main=$('main')
const horizon=terrain(), started=Date.now()
let page='overview', mode='demo', reports=demo(started), api=null, last=started, errors=[]
let busy=false, names=[], timer, toastTimer, runController=0, watch=false, notify=false, engine='rnn'
let checked=new Set(), history=[], inbox=[], unread=0, notes=[], personalTests={}, chat=[], scope=null
let filter=defaults()
let engineSelected=false
let engines={gemini:false,grok:false},autoBrief=false,generated=null,personalDiagnostics={},rowLimit=40
const remoteEngine=()=>['gemini','grok'].includes(engine)?engine:null
const engineName=()=>({gemini:'Gemini Auto',grok:'Grok · metered',rnn:'Built-in RNN',device:'On-device AI',ollama:'Local Ollama',search:'Local search'})[engine]
async function detectEngines(){
  try{
    const res=await fetch('/api/status',{cache:'no-store',redirect:'error',signal:AbortSignal.timeout(6000)})
    if(!res.ok)return
    const data=await res.json()
    engines={gemini:data.gemini===true,grok:data.grok===true}
    if(!['localhost','127.0.0.1'].includes(location.hostname)&&!account.verified())engines.gemini=false
    if(engines.gemini&&!engineSelected&&engine==='rnn'&&!$('engine')&&!$('chat'))engine='gemini'
    if(!busy&&!dlg.open&&page==='overview'&&document.activeElement===document.body)render()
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
    record('Gemini review completed',result.engine+' · '+result.refs.length+' groups','spark')
    const button=document.querySelector('[data-do="brief"]')
    if(button)button.textContent='View review'
    toast('Gemini review ready. Open View review in the agent brief.')
  }catch(e){
    if(active===runController&&current===reports){
      record('Kept local guidance',clean(e.message),'info')
      toast('Local review available. '+clean(e.message,130))
    }
  }
}
function defaults(){return {level:'',repo:'',kind:'',reviewed:'',q:''}}
const pages={overview:['Overview','overview'],repos:['Repositories','repo'],activity:['Activity','activity']}
const labels={demo:'Demo data',live:'Live GitHub',file:'Imported report'}
const short=r=>r.split('/')[1]
const list=()=>allItems(reports)
const repoId=(r)=>reports.findIndex(x=>x.repo===r)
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
function record(title,text,ico='activity'){
  history.unshift({title,text,ico,time:new Date().toISOString()})
  history=history.slice(0,100)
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
function renderHeader(){
  $('nav').innerHTML=Object.entries(pages).map(([id,[title,ico]])=>`<button data-do="page" data-val="${id}" ${page===id?'aria-current="page"':''}>${icon(ico)}${title}</button>`).join('')
  $('tools').innerHTML=btn('account',account.user?'Workspace':'Sign in','','account-btn')+btn('ask','Ask agent','spark','ask','','Ask agent')+`<span class="sep"></span><span class="notifier">${btn('inbox','','bell','icon','','Notifications') }${unread?'<b></b>':''}</span>`+btn('settings','','settings','icon','','Settings')
}
function showPage(id){page=id;render();window.scrollTo(0,0)}
function render(){
  renderHeader()
  if(!reports.length){main.innerHTML=`<div class="lead"><h1>Review a project</h1><div class="actions">${btn('logs','Review a log','upload')}${connectBtn()}</div></div><div id="progress"></div>`;return}
  const t=page==='overview'?'Security overview':pages[page][0]
  const when=mode==='file'?'Report from ':'Last checked '
  main.innerHTML=`<div class="lead"><div><div class="row title"><h1>${t}</h1><span class="mode ${mode}">${labels[mode]}</span></div>
  <div class="row date" id="date">${icon('clock',15)}${when}${esc(age(new Date(last).toISOString()).toLowerCase())}</div></div>
  <div class="actions">${btn('logs','Add logs','upload')}${mode==='file'?btn('import','Import report','upload'):btn('run',busy?'Checking…':'Run check','refresh',busy?'loading':'')}${connectBtn()}</div></div>
  <div id="progress" role="status">${busy?'Reading from GitHub…':''}</div>
  ${errors.length?`<div class="notice alert">${icon('warn')}<div>${errors.map(e=>esc(e.repo)+' — '+esc(e.message)).join('<br>')}</div></div>`:''}
  ${page==='overview'?overview():page==='repos'?repositories():activity()}
  <footer><span>${icon('shield',16)} Read-only · ${esc(engineName())}</span><div>${btn('import','Import data','upload','link small')}${btn('export','Export report','download','link small')}</div></footer>`
  if(page==='overview') showRows()
  if(busy) main.querySelectorAll('[data-do="run"],[data-do="connect"]').forEach(b=>b.disabled=true)
}
function overview(){
  const items=list(), total=items.length, rc=reports.length
  const grouped=items.some(i=>i.kind==="runtime"&&i.key.startsWith("summary"))
  const hero=`<section class="hero">${horizon}<div class="hero-txt"><div class="hero-label">${icon('shield',20)}${grouped?"Finding groups":"Open findings"}</div>
    <div class="metric"><strong>${total}</strong><span>across ${rc} ${rc===1?'repository':'repositories'}</span></div>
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
    <form id="quick" class="quick"><input name="q" placeholder="Ask about your findings…" maxlength="500" aria-label="Ask about your findings"><button type="submit" aria-label="Ask agent">${icon('message',19)}</button></form>`,btn('brief',generated?'View review':'Review all','','link small'),'brief')
  const findings=section(`Findings <span class="total" id="result-count">${total}</span>`,
    `<div id="filter-line"></div><div id="results"></div>`,
    `<div class="row find-actions"><label class="search">${icon('search',17)}<input id="query" aria-label="Search findings" placeholder="Search findings" maxlength="100" value="${esc(filter.q)}"></label>${btn('filter','Filter','filter','compact')}</div>`,'findings')
  const repository=section('Repositories',reports.map((r,j)=>repoRow(r,j)).join(''),btn('page','View all','','link','repos'),'repo-card')
  const checks=section('Check coverage',`<div class="source-list">${Object.entries(sources).filter(([k])=>!['diagnostic','analysis','syntax','runtime'].includes(k)||reports.some(r=>r.checks[k])).map(([k,label])=>{
    const good=reports.filter(r=>r.checks[k]?.state==='ok').length
    return `<button data-do="coverage" data-val="${k}"><span>${icon(good===reports.length?'check':'info',16)}${label}</span><span class="check-count ${good===reports.length?'ready':''}">${good} / ${reports.length}</span></button>`
    }).join('')}</div>`,btn('coverage','','info','icon','','About coverage'),'coverage')
  return `<div class="grid">${hero}${agent}${findings}<div class="aside">${repository}${checks}</div></div>`
}
function repoRow(r,j){
  return `<button class="repo-row" data-do="repo" data-val="${j}"><span class="repo-box">${icon('repo',19)}</span>
    <span class="repo-txt"><strong>${esc(short(r.repo))}</strong><small><i class="lang ${['TypeScript','JavaScript','Python','Java','C++'].includes(r.language)?'lang'+['TypeScript','JavaScript','Python','Java','C++'].indexOf(r.language):'other'}"></i>${esc(r.language||r.branch)}</small></span>
    <span class="repo-num">${r.items.length}</span>${icon('right',16)}</button>`
}
function showRows(){
  const selected=Object.entries(filter).filter(([k,v])=>k!=='q'&&v)
  $('filter-line').innerHTML=selected.map(([k,v])=>btn('unfilter',k==='kind'?sources[v]:v,'x','chip',k)).join('')
  const sorted=list(), rowIndex=new Map(sorted.map((i,j)=>[i.id,j]))
  const items=sorted.filter(i=>(!filter.level||i.level===filter.level)&&(!filter.repo||i.repo===filter.repo)&&(!filter.kind||i.kind===filter.kind)&&(!filter.reviewed||checkedLabel(i)===filter.reviewed)&&
    [i.repo,i.evidence,i.title,i.level,sources[i.kind]].join(' ').toLowerCase().includes(filter.q.toLowerCase().trim()))
  $('result-count').textContent=items.length
  const passed=filter.kind==='access'&&filter.repo&&!filter.q&&!filter.level&&!filter.reviewed&&reports.find(r=>r.repo===filter.repo)?.checks.access?.state==='ok'
  $('results').innerHTML=items.length?`<div class="thead item"><span>Severity</span><span>Finding</span><span>Repository</span><span>Detected</span><span></span></div>`+items.slice(0,rowLimit).map(i=>`
    <button class="item item-btn" data-do="detail" data-val="${rowIndex.get(i.id)}">
    <span>${badge(i.level)}</span>
    <span class="description"><strong>${esc(i.title)}</strong><small>${esc(sources[i.kind])}${i.stale?' · Stale':''}${checked.has(i.id)?' · Reviewed':''}</small></span>
    <span class="repo-name">${icon('repo',15)}${esc(short(i.repo))}</span>
    <span class="ago">${esc(age(i.at))}</span>${icon('right',16)}</button>`).join('')+(items.length>rowLimit?`<div class="more-rows">${btn('more','Show more findings','plus','compact')}<small>${rowLimit} of ${items.length}</small></div>`:''):
    `<div class="empty">${icon('search',25)}<h3>${passed?'All supplied role tests matched':list().length?'No matching findings':'No findings in the available data'}</h3>${list().length?btn('reset','Clear filters','','link'):btn('coverage','Review coverage','','link')}</div>`
}
function coverageRows(r,kind=''){
  return Object.entries(sources).filter(([k])=>(!kind||kind===k)&&(!['diagnostic','analysis','syntax','runtime'].includes(k)||r.checks[k])).map(([k,title])=>{
    const c=r.checks[k]||{state:'skip',note:'No data'}
    return `<div class="check-row"><div><strong>${title}</strong><small>${esc(c.note)}</small></div><span class="status ${c.state}">${({ok:'Checked',skip:'Skipped',error:'Unavailable',partial:'Partial'})[c.state]}</span></div>`
  }).join('')
}
function repositories(){
  return `<div class="repo-grid">${reports.map((r,j)=>`<section class="card repository">${repoRow(r,j)}<div class="inside"><p>${esc(r.repo)} · ${esc(r.branch)}</p>${coverageRows(r)}<div class="dialog-actions">${btn('importTest','Role tests','shield','compact',j)}${btn('showrepo','Findings','','primary compact',j)}</div></div></section>`).join('')}</div>`
}
function events(rows) {
  const byId=rows.some(x=>x.items?.length)?new Map(list().map((i,j)=>[i.id,j])):null
  return rows.map(x=>`<div class="event"><span class="repo-box">${icon(x.ico)}</span><div><b>${esc(x.title)}</b><p>${esc(x.text)}</p>
    ${(x.items||[]).slice(0,5).map(i=>{const idx=byId.get(i.id);return idx===undefined?'':btn('detail',i.title,'','link',idx)}).join('')}
    <small>${esc(new Date(x.time).toLocaleString())}</small></div></div>`).join('')
}
function activity(){
  return section('Session history',events(history)||'<p>No events yet.</p>',btn('export','Export report','download','compact'),'history')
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
  modal('Filter findings',`<form id="filters" class="fields">${select('Repository','repo',reports.map(r=>[r.repo,r.repo]))}
    ${select('Severity','level',levels.map(l=>[l,l]))}${select('Source','kind',Object.entries(sources))}${select('Review status','reviewed',['Open','Reviewed','Stale'].map(l=>[l,l]))}
    <div class="dialog-actions">${btn('reset','Clear filters','','link')}<button class="btn primary">Apply filters</button></div></form>`)
}
function selectRepo(j){
  const r=reports[j]
  modal(short(r.repo),`<p>${esc(r.repo)} · ${esc(r.branch)} · ${esc(r.language||'Language unknown')}</p>${coverageRows(r)}
  <div class="dialog-actions">${btn('importTest','Role tests','shield','',j)}${btn('showrepo','View findings','','primary',j)}</div>`)
}
function coverage(kind){
  modal('Check coverage',`<p>A check counts when its source returned a complete response for the selected window. A zero can mean missing permission. Coverage cannot guarantee security.</p>${reports.map(r=>`<h3>${esc(r.repo)}</h3>${coverageRows(r,kind)}`).join('')}
  <div class="dialog-actions">${btn('import','Import data','upload')}${connectBtn()}</div>`)
}
function resetSession(){
  watch=false;clearInterval(timer)
  autoBrief=false;generated=null;personalDiagnostics={};rowLimit=40;checked.clear();inbox=[];history=[];notes=[];personalTests={};chat=[];scope=null;unread=0;filter=defaults();errors=[];page='overview';api=null;names=[]
}
function startDemo(){
  resetSession(); mode='demo';reports=demo(started); last=Date.now()
  record('Sample review completed','Eight example findings from three fictional repositories. Connect GitHub to review your projects.','shield')
  addInbox('Sample review','Three example findings need priority review.',list().slice(0,3))
  render()
}
function connect(value=''){
  modal('Connect GitHub',`<form id="connection" class="fields" autocomplete="off">
    ${btn('account',account.user?'Open workspace':'Sign in to save repositories','github','compact')}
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
  const token=$('token').value.trim(), input=$('target').value.trim()
  if(token&&!/^github_pat_[A-Za-z0-9_]{20,}$/.test(token)) throw new Error('Use a fine-grained GitHub token, or leave this field empty.')
  const client=github(token)
  const submit=form.querySelector('[type=submit]')
  submit.disabled=true;submit.textContent='Reading GitHub…'
  $('failure').textContent=''
  try {
    const repos=await client.list(input)
    if(!form.isConnected||!dlg.open) return
    pending={client,repos}
    modal('Choose repositories',`<form id="choose" class="fields"><p>Select up to 12 repositories you maintain. ${client.authenticated?'GitHub will check which alerts you can read.':'This review uses public data only.'}</p>
    <div class="choices">${repos.map((r,j)=>`<label class="option"><input type="checkbox" value="${j}" ${j<2?'checked':''}>${icon('repo')}${esc(r)}</label>`).join('')}</div>
    <label class="option"><input type="checkbox" id="poll" checked>Recheck automatically while this tab is open</label>
    ${engine==='gemini'?`<label class="option"><input type="checkbox" id="auto-brief" checked>Use Gemini for new or changed findings</label><small>Only categories, counts and severity go to Google. Keep this off for sensitive projects.</small>`:''}
    <small>New findings appear in the inbox. You can change notifications in Settings.</small>
    <small id="failure" role="alert"></small><div class="dialog-actions">${btn('connect','Back')}<button type="submit" class="btn primary">Run first check</button></div></form>`)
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
  const before=initial?[]:reports
  const run=++runController
  busy=true;render()
  if(initial) modal('Reviewing GitHub',`<div class="row loading">${icon('refresh')}<span id="running" role="status">Starting checks…</span></div><p>Reading repository metadata. No project code is executed.</p>${btn('stop','Cancel')}`)
  try {
    let result
    if(mode==='demo'&&!fresh){
      result={reports:demo(started).map(r=>withDiagnostics(personalTests[r.repo]?applyTests(r,personalTests[r.repo]):r,personalDiagnostics[r.repo])),errors:[]}
    } else {
      result=await review(fresh?.client||api,fresh?.names||names,{progress:(repo,step)=>{if(run!==runController) throw Error('Cancelled');progress(repo,step)},previous:before,tests:initial?{}:personalTests,diagnostics:initial?{}:personalDiagnostics})
    }
    if(run!==runController) return
    if(!result.reports.length){
      if(initial) modal('GitHub check unavailable',`<p>${esc(result.errors[0]?.message||'No results.')}</p><p>The previous workspace has been kept.</p><div class="dialog-actions">${btn('import','Import a report','upload')}${connectBtn()}</div>`)
      else toast('GitHub check failed. Earlier results were kept.')
      return
    }
    if(initial){
      resetSession();mode='live';names=fresh.names;api=fresh.client;setWatch(fresh.poll);autoBrief=!!fresh.automatic;close()
    }
    errors=result.errors
    const priorFailures=before.flatMap(r=>Object.values(r.checks)).filter(c=>c.state==='error').length
    const delta=compare(before,result.reports)
    reports=preserve(before,result.reports)
    last=Date.now()
    for(const i of [...delta.added,...delta.cleared]) checked.delete(i.id)
    const n=delta.added.length, unavailable=reports.flatMap(r=>Object.values(r.checks)).filter(c=>c.state==='error').length
    const details=`${n} new or changed · ${delta.cleared.length} no longer listed · ${unavailable} failed reads`
    record(mode==='demo'?'Demo review completed':errors.length||unavailable?'Review incomplete':'GitHub review completed',details,'refresh')
    if(n||unavailable>priorFailures||errors.some(e=>!reports.some(r=>r.repo===e.repo))){
      addInbox(n?'Findings to review':'Coverage incomplete',details,delta.added)
      if(notify && n && !initial && mode==='live') sendNotification(n)
    }
    if(n||delta.cleared.length||delta.unknown.length||unavailable)generated=null
    toast((mode==='demo'?'Sample data · ':'')+details)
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
  timer=setInterval(()=>{if(!busy&&!dlg.open) checkNow().catch(e=>toast(e.message))},mins*60000)
}
function settings(){
  const local=['localhost','127.0.0.1'].includes(location.hostname)
  const poll=pollMinutes(names.length,api?.authenticated)
  modal('Settings',`<div class="fields">
    <div class="notice">${icon('shield')}<span>${mode==='demo'?'You are viewing sample data.':mode==='file'?'You are viewing a local snapshot.':api.authenticated?'Connected to GitHub.':'Connected in public mode.'} Reports, notes and review history live in this tab. Export results before reloading.</span></div>
    <h3>Notifications</h3>
    <label class="option"><input id="watch" type="checkbox" ${watch?'checked':''} ${mode!=='live'?'disabled':''}>Check every ${poll} minutes while open</label>
    <label class="option"><input id="notify" type="checkbox" ${notify?'checked':''} ${mode!=='live'?'disabled':''}>Browser alerts for new findings</label>
    <small>${mode==='live'?'The browser may pause background tabs. The inbox works without notification permission.':'Connect GitHub to turn on periodic checks and browser alerts.'}</small>
    <h3>AI providers</h3>
    <div class="models">
      <div><strong>Google Gemini</strong><span class="status ${engines.gemini?'ok':''}">${engines.gemini?'Key set':'No key'}</span></div>
      <small>3.5 Flash-Lite handles routine reviews. 3.8 Flash handles serious security alerts.</small>
      <div><strong>Grok 4.3</strong><span class="status ${engines.grok?'ok':''}">${engines.grok?'Manual · metered':'Off'}</span></div>
      <small>${local?'Add keys to .env and restart the server. Grok also needs ENABLE_GROK=true.':'The hosted app uses private server settings. A local .env only affects the downloaded copy.'}</small>
    </div>
    <label>Answer engine<select id="engine">${engines.gemini?option('gemini','Gemini · auto-select',engine):''}${engines.grok?option('grok','Grok 4.3 · may incur charges',engine):''}${option('rnn','CodeInspector RNN · built in',engine)}${option('search','Local search + guided answers',engine)}${option('device','On-device AI (supported browsers)',engine)}${local?option('ollama','Ollama · local Qwen 2.5',engine):''}</select></label>
    <small>Cloud reviews send category, count, severity and task only. Source text, notes, titles, names and questions stay on this device. Grok is never selected automatically.</small>
    ${mode==='live'&&engines.gemini?`<label class="option"><input id="auto-toggle" type="checkbox" ${autoBrief?'checked':''} ${engine!=='gemini'?'disabled':''}>Gemini review after changes</label>`:''}
    <div class="row wrap-row">${btn('notes','Add notes','book')}${btn('import','Import data','upload')}</div>
    <div class="dialog-actions">${mode!=='demo'?btn('disconnect','Disconnect & clear','','link'):''}${btn('close','Done','','primary')}</div></div>`)
}
function download(name,data){
  const a=document.createElement('a')
  a.href=URL.createObjectURL(new Blob([JSON.stringify(data,null,2)],{type:'application/json'}))
  a.download=name;a.click()
  setTimeout(()=>URL.revokeObjectURL(a.href),5000)
}
function roleForm(j){
  const r=reports[j]
  modal('Compare a role test',`<form id="role" data-repo="${j}" class="fields">
    <p>Use a result you observed in <b>${esc(r.repo)}</b>. The comparison stays in this session. Saving the first result replaces any earlier sample or snapshot role tests.</p>
    <label>Role<input name="role" maxlength="72" required placeholder="Guest" autocomplete="off"></label>
    <label>Action<input name="action" maxlength="72" required placeholder="edit team settings" autocomplete="off"></label>
    <label>Expected decision<select name="expected">${option('deny','Deny','deny')}${option('allow','Allow','')}</select></label>
    <label>Observed decision<select name="actual" required><option value="">Select a result</option><option value="allow">Allow</option><option value="deny">Deny</option></select></label>
    <small role="alert" id="failure"></small><div class="dialog-actions">${btn('testFile','Import tests','upload','link',j)}<button class="btn primary" type="submit">Compare</button></div></form>`)
}
function saveTests(j,data){
  const r=applyTests(reports[j],data)
  generated=null
  const delta=compare([reports[j]],[r])
  reports=reports.map((existing,k)=>k===j?r:existing);personalTests[r.repo]=data
  for(const i of [...delta.added,...delta.cleared]) checked.delete(i.id)
  record('Role tests updated',r.repo+' · '+r.checks.access.note,'shield')
  if(delta.added.length)addInbox('Role mismatch',r.repo+' · '+r.checks.access.note,delta.added)
  filter=defaults();filter.repo=r.repo;filter.kind='access';page='overview'
}
function compareOne(form){
  const row=Object.fromEntries(new FormData(form))
  const j=+form.dataset.repo,repo=reports[j].repo
  row.role=clean(row.role,72);row.action=clean(row.action,72)
  const tests=(personalTests[repo]?.tests||[]).filter(t=>t.role!==row.role||t.action!==row.action)
  saveTests(j,{repo,tests:tests.concat(row)})
  close();render()
  toast(row.actual===row.expected?'Test matched the expected decision.':'Role mismatch recorded. Review the evidence.')
}
function importDialog(j=0,selected='report'){
  modal('Import data',`<form class="fields" id="importer">
    <label>Data type<select id="type">${option('report','CodeInspector report',selected)}${option('test','Role test results',selected)}${option('diagnostic','Build logs, npm, tests, ESLint or SARIF',selected)}${option('notes','Project notes',selected)}</select></label>
    <p id="import-help"></p>
    <label id="test-target">Repository<select id="test-repo">${reports.map((r,k)=>option(k,r.repo,j)).join('')}</select></label>
    <label id="local-report" hidden>Local project name<input id="local-slug" value="local/my-project" placeholder="owner/project" maxlength="140"></label>
    <div id="sample">${btn('example','Download example JSON','download','link')}</div>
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
  $('test-target').hidden=t!=='test'&&(t!=='diagnostic'||mode==='demo')
  $('local-report').hidden=t!=='diagnostic'||mode!=='demo'
  $('sample').hidden=t!=='test'
  $('import-help').textContent=({diagnostic:'Paste a log or import .log, .txt, npm audit v2, test, lint or SARIF results. Only one report per type is kept.',report:'Import a JSON export from the dashboard or CLI. This replaces your current workspace.',test:'Compare allow and deny decisions from your tests. This replaces earlier role results for the selected repository. The app never probes your service.',notes:'Add a Markdown or plain text file for local Q&A. Use up to 100 KB per file.'})[t]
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
    record('Report imported',reports.length+' repositories · '+list().length+' findings','file')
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
    record('Diagnostic report imported',d.status.note,'file')
    if(delta.added.length)addInbox('New diagnostics',d.status.note,delta.added)
    page='overview';filter=defaults();filter.kind=kind;filter.repo=r.repo
  }else if(type==='test'){
    saveTests(j,data)
  }else {
    const extra=chunks(f.name,content)
    if(notes.length+extra.length>450) throw new Error('This session has reached its notes limit. Clear the session first.')
    notes.push(...extra)
    record('Project notes indexed',f.name+' · '+extra.length+' passages','book')
  }
  close();render();toast('Imported '+clean(pasted?'log':f.name,90))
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
  return chat.map(m=>`<div class="question">${esc(m.q)}</div><div class="answer"><small>${icon('spark',15)} ${esc(m.result?.engine||'Retrieving evidence…')}</small>
    ${m.result?`<p>${esc(m.result.text)}</p>${m.result.refs.map((ref,i)=>`<details><summary>[${i+1}] ${esc(ref.title)}</summary><p>${esc(ref.text)}</p>${ref.url?external(ref.url,'Read guide'):''}</details>`).join('')}`:''}</div>`).join('')
}
function ask(item=null){
  scope=item
  modal('Ask agent',`<div class="chat-meta"><span class="mode">${labels[mode]}</span><span>${notes.length} note passages</span>${btn('notes','Add notes','plus','link small')}</div>
    <div id="messages">${chat.length?chatHTML():`<div class="intro"><span class="magic">${icon('spark',24)}</span><h2>What needs a closer look?</h2><p>Ask about findings, role tests or project notes. Expand a source to see the evidence.</p></div>`}</div>
    ${scope?`<div class="notice">${esc(scope.title)}${btn('ask','','x','icon','','Remove focus')}</div>`:
      `<div class="suggestions">${['What should I fix first?',list().some(i=>i.kind==='runtime'&&i.key.startsWith('summary'))?'How many vulnerabilities did npm report?':'Can guests break any rules?','What checks were skipped?'].map(q=>btn('suggest',q,'','chip',q)).join('')}</div>`}
    <form class="quick" id="chat"><input name="q" id="question" placeholder="Ask about your findings…" aria-label="Your question" maxlength="500" required><button type="submit" class="btn primary">Ask</button></form>
    <div class="row chat-bottom">${btn('settings',engineName(),'settings','link small')}${btn('clearChat','Clear chat','','link small')}</div>`,'chat')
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
      case 'role':return compareOne(form)
      case 'connection':return await findRepos(form)
      case 'choose':{
        const selected=Array.from(form.querySelectorAll('.choices input:checked'),el=>pending.repos[+el.value])
        if(!selected.length||selected.length>12) throw new Error('Choose between 1 and 12 repositories.')
        const client=pending.client;pending=null
        return await checkNow({client,names:selected,poll:$('poll').checked,automatic:$('auto-brief')?.checked})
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
      case 'page':close();return showPage(v)
      case 'close':if($('running'))return stop();pending=null;return close()
      case 'stop':return stop()
      case 'account':close();return portal.go(account.user?'workspace':'login')
      case 'connect':pending=null;if(account.user){close();return portal.go('repos')}return connect()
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
        record(checked.has(item.id)?'Marked reviewed':'Marked unreviewed',item.title,'check')
        close();render();return toast('Local review updated.')
      }
      case 'repo':return selectRepo(j)
      case 'showrepo':filter=defaults();filter.repo=reports[j].repo;close();return showPage('overview')
      case 'coverage':return coverage(v)
      case 'settings':return settings()
      case 'inbox':
        unread=0;renderHeader()
        return modal('Notifications',`<div class="events">${events(inbox)||'<p>No notifications in this session.</p>'}</div><div class="dialog-actions">${btn('settings','Notification settings','settings')}</div>`)
      case 'logs':return importDialog(0,'diagnostic')
      case 'import':return importDialog()
      case 'importTest':return roleForm(j)
      case 'testFile':return importDialog(j,'test')
      case 'notes':return importDialog(0,'notes')
      case 'example':return download('role-tests.json',{repo:reports[+$('test-repo').value].repo,tests:[{role:'Guest',action:'edit team settings',expected:'deny',actual:'allow'},{role:'Owner',action:'edit team settings',expected:'allow',actual:'allow'}]})
      case 'export':return download('codeinspector-'+mode+'.json',snapshot(reports))
      case 'ask':return ask()
      case 'focus':{const i=list()[j];ask(i);return await send('How should I review '+i.title+'?')}
      case 'suggest':return await send(v)
      case 'clearChat':chat=[];return ask()
      case 'disconnect':close();notify=false;resetSession();return portal.go(account.user?'workspace':'home')
    }
  }catch(e){error(e)}
})
document.addEventListener('input',e=>{
  if(e.target.id==='query'){rowLimit=40;filter.q=e.target.value;showRows()}
})
document.addEventListener('change',async e=>{
  const el=e.target
  if(el.id==='type') setImport()
  if(el.id==='engine'){
    engineSelected=true;engine=el.value;generated=null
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
  if($('portal').hidden&&(e.metaKey||e.ctrlKey)&&e.key==='k'&&!busy&&!dlg.open){e.preventDefault();ask()}
})
setInterval(()=>{
  if($('date')) $('date').innerHTML=icon('clock',15)+(mode==='file'?'Report from ':'Last checked ')+esc(age(new Date(last).toISOString()).toLowerCase())
},60000)
function clearWorkspace(){
  runController++;busy=false;pending=null;notify=false;close();resetSession()
  mode='demo';reports=[];main.replaceChildren();engine='rnn';engineSelected=false
}
const account=makeAccount({toast,run:async(client,names)=>{
  await detectEngines()
  await checkNow({client,names,poll:false,automatic:false})
}})
setReviewAuth(account.headers)
const portal=mount(account,{
  clear:clearWorkspace,
  demo:()=>{startDemo();void detectEngines()},
  public:value=>{render();connect(value)},
  importLogs:()=>{render();importDialog(0,'diagnostic')},
  toast
})
