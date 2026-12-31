import {withDiagnostics} from './diagnostics.js'
import {validRepo,parseTarget,clean,iso,check,report,finding,rank,levels} from './core.js'

const origin='https://api.github.com'
const maxPages=4
const pageSize=100
export const pollMinutes=(n,authenticated)=>authenticated?15:n>=6?65:Math.max(15,n*7)
function nextPage(link,path,repoId){
  const match=(link||'').match(/<([^>]+)>;\s*rel="next"/i)
  if(!match)return null
  // Treat pagination URLs as untrusted. Never forward credentials to another origin or endpoint.
  const next=new URL(match[1]),base=new URL(path,origin)
  // GitHub can replace /repos/owner/name with /repositories/{id} on later pages.
  // Validate that alias against metadata and reuse the original endpoint for requests.
  const alias=Number.isSafeInteger(repoId)&&repoId>0
    ?base.pathname.replace(/^\/repos\/[^/]+\/[^/]+\//,'/repositories/'+repoId+'/'):null
  if(next.origin!==origin||next.username||next.password||next.hash||
     (next.pathname!==base.pathname&&next.pathname!==alias))throw Error('Unsupported paging link.')
  for(const [key,val] of base.searchParams){
    if(!['page','before','after','since'].includes(key)&&next.searchParams.get(key)!==val)throw Error('Paging changed the selected filters.')
  }
  for(const key of next.searchParams.keys()){
    if(next.searchParams.getAll(key).length!==1||(!base.searchParams.has(key)&&!['page','after','before','since'].includes(key)))
      throw Error('Unsupported paging parameters.')
  }
  return base.pathname+next.search
}
// Project only the fields used in the review. Do not retain issue bodies, secrets, logs or source.
function project(kind,data){
  if(kind==='meta')return {id:data?.id,full_name:data?.full_name,default_branch:data?.default_branch,language:data?.language,
    has_issues:data?.has_issues,secretScanningOff:data?.security_and_analysis?.secret_scanning?.status==='disabled'}
  if(kind==='branch')return {protected:data?.protected}
  if(kind==='build')return requireList(data?.workflow_runs).map(({id,name,workflow_id,run_number,conclusion,created_at,updated_at})=>({id,name,workflow_id,run_number,conclusion,created_at,updated_at}))
  if(kind==='ci')return requireList(data?.check_runs).map(({id,name,status,conclusion,completed_at,app,output})=>({id,name,status,conclusion,completed_at,appId:app?.id,annotations:output?.annotations_count}))
  const rows=requireList(data)
  switch(kind){
    case 'list':return rows.map(({full_name,archived})=>({full_name,archived}))
    case 'secret':return rows.map(({number,state,created_at})=>({number,state,created_at}))
    case 'bug':return rows.map(({number,title,state,created_at,pull_request,labels})=>({number,title,state,created_at,pull_request:!!pull_request,
      labels:labels?.filter(l=>l.name?.toLowerCase()==='critical').map(()=>({name:'critical'}))}))
    case 'code':return rows.map(a=>({
      number:a.number,state:a.state,created_at:a.created_at,tool:{name:a.tool?.name},
      rule:{id:a.rule?.id,description:a.rule?.description,name:a.rule?.name,severity:a.rule?.severity,security_severity_level:a.rule?.security_severity_level},
      most_recent_instance:{location:{path:a.most_recent_instance?.location?.path,start_line:a.most_recent_instance?.location?.start_line}}
    }))
    case 'dependency':return rows.map(a=>({
      number:a.number,state:a.state,created_at:a.created_at,dependency:{package:{name:a.dependency?.package?.name}},
      security_advisory:{ghsa_id:a.security_advisory?.ghsa_id,summary:a.security_advisory?.summary,severity:a.security_advisory?.severity},
      security_vulnerability:{severity:a.security_vulnerability?.severity,first_patched_version:{identifier:a.security_vulnerability?.first_patched_version?.identifier}}
    }))
    default:throw Error('Unknown source.')
  }
}
export function github(token='',request=globalThis.fetch) {
  if(token && !/^[\w.~+\/=\-]{8,2048}$/.test(token)) throw new Error('Invalid token format. Never use your GitHub password.')
  // Client-scoped cache, discarded on disconnect. No cached data crosses accounts.
  const cache=new Map()
  let blockedUntil=0
  async function get(path,kind){
    if(!/^\/(users|user|repos)(?:\/|\?|$)/.test(path))throw Error('Invalid GitHub endpoint.')
    if(Date.now()<blockedUntil)throw Error('GitHub rate limit reached. Retry after '+new Date(blockedUntil).toLocaleTimeString()+'.')
    const headers={Accept:'application/vnd.github+json'}
    if(token)headers.Authorization='Bearer '+token
    const prior=cache.get(path)
    if(prior?.etag)headers['If-None-Match']=prior.etag
    let res
    try{
      res=await request(origin+path,{method:'GET',credentials:'omit',headers,referrerPolicy:'no-referrer',redirect:'error',
        cache:'no-store',signal:AbortSignal.timeout(13000)})
    }catch{throw Error('GitHub is unreachable. Check your connection or import a local report.')}
    if(res.status===304&&prior)return prior
    const remaining=res.headers.get('x-ratelimit-remaining')
    if(!res.ok){
      cache.delete(path)
      const reset=Number(res.headers.get('x-ratelimit-reset'))*1000
      if(res.status===429||remaining==='0'||res.headers.has('retry-after')){
        const seconds=Number(res.headers.get('retry-after'))||60
        blockedUntil=Math.max(Date.now()+seconds*1000,remaining==='0'?reset||0:0)
        throw Error('GitHub rate limit reached. Retry after '+new Date(blockedUntil).toLocaleTimeString()+'.')
      }
      if(res.status===401)throw Object.assign(Error('GitHub rejected the token. Check its expiry and access.'),{reason:'access'})
      if(res.status===403)throw Object.assign(Error('GitHub denied this read. Check permissions and feature availability.'),{reason:'access'})
      if(res.status===404)throw Object.assign(Error('Unavailable. Check the name, feature settings and repository access.'),{reason:'access'})
      throw Error('GitHub returned HTTP '+res.status+'.')
    }
    let data,total
    try{
      const raw=await res.json()
      data=project(kind,raw)
      if((kind==='build'||kind==='ci')&&Number.isSafeInteger(raw.total_count))total=raw.total_count
    }catch{throw Error('GitHub returned incomplete data.')}
    const result={data,total,link:res.headers.get('link'),etag:res.headers.get('etag')}
    if(result.etag){
      cache.delete(path)
      if(cache.size>=128)cache.delete(cache.keys().next().value)
      cache.set(path,result)
    }else cache.delete(path)
    return result
  }
  async function pages(path,kind,limit=maxPages,repoId){
    const rows=[],seen=new Set()
    let reason="",total=0
    while(path&&seen.size<limit){
      if(seen.has(path)){reason='GitHub repeated a page link.';break}
      seen.add(path)
      try{
        const page=await get(path,kind)
        total=Math.max(total,page.total||0)
        rows.push(...page.data)
        path=nextPage(page.link,path,repoId)
      }catch(e){
        if(seen.size===1&&!rows.length)throw e
        reason=e.message.startsWith('GitHub ')?e.message:'The next page link could not be verified.'
        break
      }
    }
    const distinct=new Map()
    for(const row of rows){
      const key=row.number??row.id??row.full_name
      if(key===undefined)throw Error('GitHub returned an entry without a reference.')
      if(!distinct.has(key))distinct.set(key,row)
    }
    if(!reason&&path)reason='Reached the '+limit+'-page review limit.'
    if(!reason&&total>distinct.size)reason='GitHub reported more records than it returned.'
    return {data:[...distinct.values()],reason}
  }
  async function list(input){
    if(!input.trim()&&!token)throw Error('Enter a username or repository.')
    const value=input.trim()?parseTarget(input):''
    if(validRepo(value))return [value]
    const path=token?'/user/repos?affiliation=owner,collaborator,organization_member&':'/users/'+value+'/repos?'
    const {data}=await pages(path+'sort=updated&per_page=100','list',3)
    const repos=data.filter(r=>!r.archived&&validRepo(r.full_name)&&(!value||r.full_name.split('/')[0].toLowerCase()===value.toLowerCase())).map(r=>r.full_name)
    if(!repos.length)throw Error('No matching project in the latest 300 accessible repositories. Try owner/repository.')
    return repos
  }
  async function prepareScan(name,onStep=()=>{}) {
    if(!validRepo(name))throw Error('Use owner/repository.')
    const root='/repos/'+name
    onStep(name,'Repository')
    const {data:meta}=await get(root,'meta')
    if(!validRepo(meta?.full_name)||meta.full_name.toLowerCase()!==name.toLowerCase()||!meta.default_branch)
      throw Error('Repository metadata is incomplete. Check the repository name.')
    let r=report(name,meta.default_branch,meta.language)
    const branch=encodeURIComponent(meta.default_branch)
    async function read(kind,path,convert){
      onStep(name,kind)
      try{
        const {data,reason}=kind==='branch'?await get(root+path,kind):await pages(root+path,kind,maxPages,meta.id)
        const formatted=kind==='build'?{workflow_runs:data}:data
        const {items,note,partial=false}=convert(name,formatted,meta.default_branch)
        r.items.push(...items)
        r.checks[kind]=check(reason||partial?'partial':'ok',note+(reason?' · Partial results. '+reason:''))
      }catch(err){
        r.checks[kind]={...check('error',err.message),reason:err.reason==='access'?'access':'retry'}
      }
    }
    return {
      report:r,
      async delivery(){
        await read('branch','/branches/'+branch,branchResult)
        await read('build','/actions/runs?branch='+branch+'&per_page='+pageSize,buildResult)
        await read('ci','/commits/'+branch+'/check-runs?filter=latest&per_page=100',ciResult)
      },
      async issues(){
        if(meta.has_issues!==false)await read('bug','/issues?labels=bug&state=open&per_page=100',bugResult)
        else r.checks.bug={...check('skip','Issues are disabled for this repository.'),reason:'disabled'}
      },
      async alerts(){
        if(token){
          await read('dependency','/dependabot/alerts?state=open&per_page=100',dependencyResult)
          await read('code','/code-scanning/alerts?state=open&per_page=100',codeResult)
          await read('secret','/secret-scanning/alerts?state=open&hide_secret=true&per_page=100',secretResult)
        }else for(const k of ['dependency','code','secret'])r.checks[k]=check('skip','Requires an authorized read-only GitHub connection.')
        if(meta.secretScanningOff)r.checks.secret.reason='disabled'
      },
      finish(){r.items.sort(rank);return r}
    }
  }
  async function scan(name,onStep){
    const plan=await prepareScan(name,onStep)
    await plan.delivery()
    await plan.issues()
    await plan.alerts()
    return plan.finish()
  }
  return {list,scan,prepareScan,authenticated:!!token}
}
export function secretResult(name,data){
  const items=requireList(data).filter(a=>a.state==='open').map(a=>finding(name,'secret',String(a.number),'High',
    'Open credential alert #'+a.number,'GitHub flagged a possible credential. Its value is excluded. A maintainer should verify and revoke any exposed credential.',a.created_at,a.number))
  return {items,note:items.length+' open credential alerts · values excluded'}
}
export function ciResult(name,data,branch){
  const rows=requireList(data)
  const bad=new Set(['failure','timed_out','action_required','startup_failure'])
  const incomplete=rows.filter(r=>!r.conclusion||!['success','neutral','skipped'].includes(r.conclusion)&&!bad.has(r.conclusion))
  const items=rows.filter(r=>bad.has(r.conclusion)).map(r=>finding(name,'ci',String(r.id),'High',
    clean(r.name||'Commit check',95)+' failed',
    `Latest commit check on ${branch} returned ${r.conclusion}. ${Number.isSafeInteger(r.annotations)?r.annotations+' annotations. ':''}Review the original check. Its parent workflow may also be listed.`,r.completed_at,r.id))
  return {items,partial:incomplete.length>0,note:`${rows.length} check${rows.length===1?'':'s'} on ${branch} · ${items.length} failed · ${incomplete.length} inconclusive`}
}
function requireList(x){
  if(!Array.isArray(x) || x.some(i=>!i || typeof i!=='object')) throw new Error('GitHub returned incomplete data.')
  return x
}
function severity(value){
  return levels.find(l=>l.toLowerCase()===String(value).toLowerCase())||({error:'High',note:'Low'}[value]||'Medium')
}
export function branchResult(name,data,branch) {
  if(typeof data?.protected!=='boolean') throw new Error('Protection status unavailable.')
  return {items:data.protected?[]:[finding(name,'branch','default','Medium',`${branch} has no branch protection`,
    `GitHub reports that the default branch (${branch}) is unprotected. This describes repository settings, not who can use the application.`)],
    note:data.protected?'Protection reported on '+branch+' · exact rules unverified':'No protection reported on '+branch}
}
export function buildResult(name,data,branch){
  const runs=requireList(data?.workflow_runs)
  const latest=new Map()
  for(const run of runs) {
    if(run.name==='CodeInspector review') continue
    const key=String(run.workflow_id||run.name)
    const other=latest.get(key)
    if(!other || (iso(run.created_at)||'')>(iso(other.created_at)||'')) latest.set(key,run)
  }
  const items=[]
  let waiting=0
  for(const [key,run] of latest){
    if(!run.conclusion || ['skipped','cancelled','neutral','stale'].includes(run.conclusion)) {waiting++;continue}
    if(run.conclusion==='success') continue
    items.push(finding(name,'build',key,'High',clean(run.name||'Workflow',80)+' failed',
      `Run #${run.run_number||run.id} on ${branch} ended with ${run.conclusion}. Review the first failing step. A failed workflow alone does not identify a software bug.`,run.updated_at||run.created_at,run.id))
  }
  if(!latest.size) items.push(finding(name,'build','coverage','Low','No recent workflow runs',
    `GitHub returned no project workflow runs for ${branch} in the checked window. Verify your test workflow and its triggers. Other CI services may still be in use.`))
  return {items,partial:waiting>0,note:`${runs.length} run${runs.length===1?'':'s'} · ${latest.size} workflow${latest.size===1?'':'s'} on ${branch}`+(waiting?` · ${waiting} inconclusive`:'')}
}
export function bugResult(name,data) {
  const items=requireList(data).filter(row=>!row.pull_request && row.state==='open').map(row=>
    finding(name,'bug',String(row.number),row.labels?.some(l=>l.name?.toLowerCase()==='critical')?'Critical':'Low',row.title,`Open issue #${row.number} carries the bug label. The report has not been independently verified.`,row.created_at,row.number))
  return {items,note:items.length+' open issue'+(items.length===1?'':'s')+' labeled bug'}
}
export function dependencyResult(name,data) {
  const items=requireList(data).filter(a=>a.state==='open').map(a=>{
    const pkg=clean(a.dependency?.package?.name||'Dependency',80)
    const fix=clean(a.security_vulnerability?.first_patched_version?.identifier,50)
    const adv=a.security_advisory||{}
    const level=severity(a.security_vulnerability?.severity||adv.severity)
    return finding(name,'dependency',String(a.number),level,pkg+' needs a security review',
      `${adv.ghsa_id||'GitHub advisory'} · ${clean(adv.summary,190)}. ${fix?'First patched version listed for this range is '+fix+'.':'Check the advisory for patch availability.'}`,a.created_at,a.number)
  })
  return {items,note:items.length+' open dependency alert'+(items.length===1?'':'s')}
}
export function codeResult(name,data) {
  const items=requireList(data).filter(a=>a.state==='open').map(a=>{
    const rule=a.rule||{}
    const loc=a.most_recent_instance?.location
    return finding(name,'code',String(a.number),severity(rule.security_severity_level||rule.severity),
      rule.description||rule.name||'Code scanning alert',`${a.tool?.name||'GitHub scanner'} · ${rule.id||'rule unavailable'}`+
      (loc?.path?` · ${loc.path}${loc.start_line?' line '+loc.start_line:''}`:'')+'. Review the original finding before acting.',a.created_at,a.number)
  })
  return {items,note:items.length+' open scanner alert'+(items.length===1?'':'s')}
}
export async function review(api,names,{progress,previous=[],diagnostics={}}={}) {
  if(!Array.isArray(names)||!names.length||names.length>12) throw new Error('Select 1–12 repositories.')
  const reports=[], errors=[]
  for(const repo of [...new Set(names)]) {
    try {reports.push(withDiagnostics(await api.scan(repo,progress),diagnostics[repo]))}
    catch(e){
      errors.push({repo,message:clean(e.message)})
      const old=previous.find(r=>r.repo===repo)
      if(old) reports.push({...old,checks:Object.fromEntries(Object.keys(old.checks).map(k=>[k,check('error','Repository refresh failed. Showing previous evidence.')])),items:old.items.map(i=>({...i,stale:true}))})
    }
  }
  return {reports,errors}
}
