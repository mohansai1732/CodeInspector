// The review engine works on evidence only. It never requests or executes project code.
export const levels = ['Critical','High','Medium','Low']
export const sources = {
  access:'Role tests', dependency:'Dependabot', code:'Code scanning',
  secret:'Secret scanning', build:'GitHub Actions', ci:'Commit checks', branch:'Branch rules', bug:'Bug reports', diagnostic:'Test & lint reports', analysis:'SARIF reports',syntax:'Source checks',runtime:'Build & runtime logs'
}
export const guides = {
  runtime:{title:'Verify the recorded event',text:'Check the original log line and confirm the affected commit. Re-run the same build or test after the change.',url:'https://render.com/docs/logging'},
  syntax:{title:'Verify the source finding',text:'Check the reported file and line. Confirm with the project compiler, configuration or a focused test.',url:'https://www.typescriptlang.org/docs/'},
  secret:{
    title:'Verify the credential alert',
    text:'Review the alert privately in GitHub. If a real credential was exposed, revoke or rotate it, review its recent use and move its replacement into a secret manager.',
    url:'https://docs.github.com/en/code-security/secret-scanning/working-with-secret-scanning-and-push-protection/remediating-a-leaked-secret'
  },
  ci:{
    title:'Check the failed job',
    text:'Open the check on GitHub. Review its first error and reproduce the affected test locally. Confirm a new passing result on the same branch.',
    url:'https://docs.github.com/en/rest/checks/runs'
  },
  diagnostic:{
    title:'Verify this local result',
    text:'Open the original test or lint report. Reproduce the failure, fix the relevant behavior and import an updated report after rerunning the same check.',
    url:'https://jestjs.io/docs/cli'
  },
  access: {
    title:'Verify permissions on the server',
    text:'Check the server-side permission for this role and action. Deny access unless a policy grants it. Add a regression test for both allowed and denied users, then rerun the suite.',
    url:'https://cheatsheetseries.owasp.org/cheatsheets/Authorization_Cheat_Sheet.html'
  },
  dependency:{
    title:'Review a dependency update',
    text:'Open the advisory and confirm which dependency is affected. Update to a patched release when available, refresh the lockfile and run tests before merging. Confirm that GitHub closes the alert.',
    url:'https://docs.github.com/en/code-security/dependabot/dependabot-alerts/viewing-and-updating-dependabot-alerts'
  },
  code:{
    title:'Review a scanner alert',
    text:'Read the rule and location in the original alert. Verify the affected code with the maintainer, add a regression test and rerun the same scanner after the fix.',
    url:'https://docs.github.com/en/code-security/code-scanning/managing-code-scanning-alerts/assessing-code-scanning-alerts-for-your-repository'
  },
  build:{
    title:'Diagnose a failed check',
    text:'Open the workflow run and find the first failing step. Reproduce the test locally using the same runtime. Fix the cause and wait for a passing run on the same branch.',
    url:'https://docs.github.com/en/actions/monitoring-and-troubleshooting-workflows/monitoring-workflows/using-workflow-run-logs'
  },
  branch:{
    title:'Protect the default branch',
    text:'Review the active rules for the default branch. Consider requiring a pull request, an independent review and passing tests before merging. Check which roles can bypass your rules.',
    url:'https://docs.github.com/en/repositories/configuring-branches-and-merges-in-your-repository/managing-protected-branches/about-protected-branches'
  },
  bug:{
    title:'Verify the report',
    text:'Treat this as a user report. Confirm the expected behavior, reproduce it in a development environment and add a failing test before making a fix.',
    url:'https://docs.github.com/en/issues/tracking-your-work-with-issues'
  }
}
export const clean = (s,n=160) => String(s ?? '').replace(/[\p{Cc}\p{Cf}]+/gu,' ').replace(/\s+/g,' ').trim().slice(0,n)
export const validOwner = v => typeof v==='string' && /^[a-z\d](?:[a-z\d-]{0,37}[a-z\d])?$/i.test(v)
export const validRepo = v => typeof v==='string' && v.split('/').length===2 && validOwner(v.split('/')[0]) &&
  /^[\w.-]{1,100}$/.test(v.split('/')[1]) && !['.','..'].includes(v.split('/')[1])
export function parseTarget(input) {
  const value = String(input).trim().replace(/^https:\/\/github\.com\//i,'').replace(/\/$/,'').replace(/\.git$/i,'')
  if (!validOwner(value) && !validRepo(value)) throw new Error('Enter a GitHub username or owner/repository.')
  return value
}
export const iso = t => (typeof t==='number' || typeof t==='string') && Number.isFinite(new Date(t).getTime()) ? new Date(t).toISOString() : null
export const rank = (a,b) => levels.indexOf(a.level)-levels.indexOf(b.level) ||
  (b.at||'').localeCompare(a.at||'') || a.id.localeCompare(b.id)
export const count = (items,l) => items.filter(i=>i.level===l).length
export const allItems = reports => reports.flatMap(r=>r.items).sort(rank)
export const available = status => ['ok','partial'].includes(status?.state)
export const check = (state,note) => ({state,note:clean(note,240)})
export function report(repo, branch='main', language='', now=Date.now()){
  if(!validRepo(repo)) throw new Error('Invalid repository name.')
  return {repo,branch:clean(branch,120),language:clean(language,40),at:iso(now),checks:{},items:[]}
}
export function finding(repo, kind, key, level, title, evidence, at=null, ref=null) {
  if(!validRepo(repo)||!Object.hasOwn(sources,kind)||!levels.includes(level)) throw new Error('Invalid finding.')
  if(typeof key!=='string'||!key||key.length>250) throw new Error('Invalid finding key.')
  const id=`${repo.toLowerCase()}/${kind}/${key}`
  return {id,repo,kind,key,level,title:clean(title,140),evidence:clean(evidence,450),at:iso(at),
    ref:Number.isSafeInteger(ref)&&ref>0?ref:null}
}
export function evidenceURL(item){
  if(!validRepo(item.repo)) return null
  const root=`https://github.com/${item.repo}`
  if(item.kind==='branch') return root+'/branches'
  if(item.kind==='build'&&!item.ref) return root+'/actions'
  const path={ci:'runs',secret:'security/secret-scanning',bug:'issues',dependency:'security/dependabot',code:'security/code-scanning',build:'actions/runs'}[item.kind]
  return path && item.ref ? `${root}/${path}/${item.ref}` : null
}

// The test runner supplies BOTH the intended and observed decisions. No live requests.
export function applyTests(r,data) {
  if(!data || data.repo!==r.repo || !Array.isArray(data.tests) || !data.tests.length || data.tests.length>500)
    throw new Error('Choose a JSON file with a matching repo and 1–500 test results.')
  const seen=new Set(), items=[]
  for(const row of data.tests) {
    if(!row || !['role','action'].every(k=>typeof row[k]==='string' && clean(row[k],90)===row[k] && row[k].length) ||
       !['expected','actual'].every(k=>['allow','deny'].includes(row[k]))) throw new Error('Each test needs a role, action, expected and actual. Decisions must be allow or deny.')
    const {role,action,expected,actual}=row, key=JSON.stringify([role,action])
    if(seen.has(key)) throw new Error('Use a unique role and action for each test.')
    seen.add(key)
    if(expected===actual) continue
    const over=actual==='allow'
    items.push(finding(r.repo,'access',key,over?'High':'Medium',`${role} ${over?'can':'cannot'} ${action}`,
      `Test result for ${role} → ${action}. Expected ${expected}, observed ${actual}. ${over?'The test recorded excess access.':'The test recorded an unexpected denial.'} Verify the test setup before drawing conclusions.`,data.at))
  }
  const note=`${data.tests.length} supplied test${data.tests.length===1?'':'s'} · ${items.length} mismatch${items.length===1?'':'es'}`
  return {...r,items:[...r.items.filter(i=>i.kind!=='access'),...items],checks:{...r.checks,access:check('ok',note)}}
}
export function compare(before,after) {
  const prev=new Map(allItems(before).map(i=>[i.id,i])), next=new Map(allItems(after).map(i=>[i.id,i]))
  const added=[],cleared=[],unknown=[]
  for(const i of next.values()) {
    const old=prev.get(i.id)
    if(!old||old.level!==i.level||old.evidence!==i.evidence||old.title!==i.title||old.ref!==i.ref) added.push(i)
  }
  for(const i of prev.values()) if(!next.has(i.id)) {
    const r=after.find(r=>r.repo===i.repo)
    if(r) (r.checks[i.kind]?.state==='ok'?cleared:unknown).push(i)
  }
  return {added,cleared,unknown}
}

// Preserve earlier items with an explicit stale marker if a provider is unavailable.
export function preserve(before, after) {
  return after.map(r=>{
    const prev=before.find(p=>p.repo===r.repo)
    if(!prev) return r
    const known=new Set(r.items.map(i=>i.id))
    const older=prev.items.filter(i=>!known.has(i.id) && r.checks[i.kind]?.state!=='ok')
    return {...r,items:[...r.items,...older.map(i=>({...i,stale:true}))]}
  })
}
export function snapshot(reports){return {format:'codeinspector/1',reports}}
export function importSnapshot(data){
  if(!['codeinspector/1','branchwatch/1'].includes(data?.format)||!Array.isArray(data.reports)||!data.reports.length||data.reports.length>12)
    throw new Error('Choose a CodeInspector JSON report with 1–12 repositories.')
  const repos=new Set(), ids=new Set()
  return data.reports.map(raw=>{
    if(!raw||!iso(raw.at)||!Array.isArray(raw.items)||raw.items.length>4200||!raw.checks||repos.has(String(raw.repo).toLowerCase()))
      throw new Error('Invalid report or duplicate repository.')
    repos.add(raw.repo.toLowerCase())
    const r=report(raw.repo,raw.branch,raw.language,raw.at)
    for(const k of Object.keys(sources)) {
      const c=raw.checks[k]
      if(['diagnostic','analysis','syntax','runtime'].includes(k)&&!c&&!raw.items.some(i=>i?.kind===k))continue
      if(c && ['ok','partial','error','skip'].includes(c.state)) r.checks[k]=check(c.state,c.note)
      else r.checks[k]=check('skip','No evidence in this file.')
    }
    r.items=raw.items.map(i=>{
      if(!i || typeof i.title!=='string'||typeof i.evidence!=='string') throw new Error('Invalid report entry.')
      const item=finding(r.repo,i.kind,i.key,i.level,i.title,i.evidence,i.at,i.ref)
      if(ids.has(item.id)) throw new Error('Duplicate finding.')
      ids.add(item.id)
      if(i.stale || !available(r.checks[i.kind])) item.stale=true
      return item
    })
    return r
  })
}

export function guideFor(i) {
  if(i.kind==='diagnostic'&&i.title.startsWith('npm ·'))return guides.dependency
  if(i.kind==='analysis')return guides.code
  if(i.kind==='diagnostic'&&i.title.startsWith('Lint '))return {...guides.diagnostic,url:'https://eslint.org/docs/latest/use/formatters/'}
  return i.kind==='build' && i.key==='coverage' ? {
    title:'Check your continuous integration setup',
    text:'Confirm whether tests run in another CI service. If they do not, add a workflow that runs your project tests on pull requests and on changes to the default branch.',
    url:'https://docs.github.com/en/actions/get-started/quickstart'
  } : guides[i.kind]
}
