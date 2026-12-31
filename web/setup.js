import {validRepo} from './core.js'
import {btn,esc,icon} from './ui.js'

// Destinations are fixed paths. No URLs, instructions or HTML come from the repository.
const sources=[
  {key:'bug',name:'GitHub Issues',path:'settings',link:'General settings',
    why:'Includes open issues labeled “bug”. Critical email alerts require both “bug” and “critical” labels.',
    step:'In General → Features, check Issues. Add the “bug” label to the reports you want included.'},
  {key:'dependency',name:'Dependabot alerts',path:'settings/security_analysis',link:'Advanced Security',
    why:'Includes alerts for vulnerable dependencies.',
    step:'Under Dependency Scanning, enable Dependency graph, then Dependabot alerts.'},
  {key:'code',name:'Code scanning',path:'settings/security_analysis',link:'Advanced Security',
    why:'Includes CodeQL or other scanner alerts. Check your scan history if you expected more results.',
    step:'If no scanner is configured, choose CodeQL analysis → Set up → Default. Wait for the first analysis to finish.'},
  {key:'secret',name:'Secret scanning',path:'settings/security_analysis',link:'Advanced Security',
    why:'Includes credential alerts with secret values hidden.',
    step:'Under Secret Protection, check whether secret scanning is available and enabled.'},
  {key:'build',name:'GitHub Actions',path:'settings/actions',link:'Actions settings',
    why:'Includes failed builds and test runs on the default branch.',
    step:'Under Actions → General, check the workflow policy. Use an approved build or test workflow on the default branch.'}
]
function status(report,source){
  const check=report.checks[source.key]
  if(check?.reason==='disabled')return ['Off',source.step]
  if(check?.state==='partial')return ['Partial','Some results are missing. See Check coverage for details before changing settings.']
  if(check?.reason==='retry')return ['Try later','GitHub did not complete the request. Retry later before changing settings.']
  if(check?.state==='ok'){
    if(source.key==='build'&&report.items.some(i=>!i.stale&&i.kind==='build'&&i.key==='coverage'))
      return ['No runs','No recent runs on the default branch. Check your workflows if you expected build or test results.']
    return ['Readable',source.why]
  }
  if(check?.state==='skip'||!check)return ['Not checked',source.step]
  return ['Check access',source.step]
}

export function setupRows(report){
  if(!validRepo(report?.repo))return []
  return sources.map(source=>{
    const [label,help]=status(report,source)
    return {...source,label,help,ready:label==='Readable',url:'https://github.com/'+report.repo+'/'+source.path}
  }).sort((a,b)=>Number(a.ready)-Number(b.ready))
}

export function setupBanner(reports){
  if(!reports.length)return ''
  const counts=reports.map(r=>setupRows(r).filter(row=>!row.ready).length)
  const first=counts.findIndex(Boolean)
  const attention=counts.filter(Boolean).length
  const title=attention?'Improve review coverage':'GitHub sources connected'
  const hint=reports.length===1
    ?attention?counts[0]===1?'1 source to check':counts[0]+' sources to check':'All five GitHub sources were readable'
    :attention?attention+' of '+reports.length+' repositories to check':'All five sources responded for each repository'
  return `<button type="button" class="setup-strip${attention?'':' complete'}" data-do="setup" data-val="${Math.max(0,first)}" aria-haspopup="dialog">
    <span class="setup-mark">${icon(attention?'settings':'check',17)}</span>
    <span><strong>${title}</strong><small>${hint}</small></span>
    <span class="setup-action">View setup ${icon('right',16)}</span>
  </button>`
}

export function setupList(report){
  const rows=setupRows(report)
  return `<ul class="setup-list">${rows.map(row=>`<li>
    <div class="setup-text">
      <div class="setup-name"><strong>${esc(row.name)}</strong><span class="setup-state ${row.ready?'readable':''}">${esc(row.label)}</span></div>
      <small>${esc(row.help)}</small>
    </div>
    <a class="setup-link" target="_blank" rel="noopener noreferrer" href="${esc(row.url)}" aria-label="${esc(row.name)} settings for ${esc(report.repo)} on GitHub (new tab)">${esc(row.link)} <span aria-hidden="true">↗</span></a>
  </li>`).join('')}</ul>
  <div class="setup-end">
    <small>After saving on GitHub, return here to run a fresh review of this repository.</small>
    ${btn('setup-refresh','Run again','refresh','primary compact')}
  </div>`
}

export function setupDialog(reports,selected){
  const heading=reports.length===1
    ?`<strong class="setup-repo">${icon('github')} ${esc(reports[0].repo)}</strong>`
    :`<label>Repository<select id="setup-repo">${reports.map((r,i)=>`<option value="${i}" ${i===selected?'selected':''}>${esc(r.repo)}</option>`).join('')}</select></label>`
  return `${heading}
    <p>These optional features help CodeInspector check reported bugs, dependencies, code, secrets and builds. Some require admin access or an eligible plan. If a feature is already on, check the app’s read permissions.</p>
    <div id="setup-list">${setupList(reports[selected])}</div>
    <small>Readable means GitHub answered the last request. It does not confirm a recent scan or a clean project.</small>`
}
