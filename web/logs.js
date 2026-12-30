import {finding,check,clean} from './core.js'

// Untrusted log lines stay on the device. Only known events and aggregate counts enter reports.
export function readLog(repo,raw){
  if(typeof raw!=='string'||raw.length>2000000)throw Error('Choose a log up to 2 MB.')
  const rows=new Map()
  const patterns=[
    [/Missing Clerk Publishable Key|Clerk:.*[Pp]ublishable[Kk]ey.*missing/i,'clerk','High','Clerk could not start','Check the frontend publishable key at build time and rebuild.'],
    [/Some chunks are larger than .* after minification/i,'bundle','Low','Large production bundle','Vite reported a large chunk. Measure initial load and consider lazy loading infrequently used routes. This warning alone does not fail the build.'],
    [/\b(?:ERR_MODULE_NOT_FOUND|MODULE_NOT_FOUND|Cannot find module|Could not resolve|Failed to resolve import)\b/i,'module','High','Module resolution failed','Check the import path, filename case, build root and installed packages.'],
    [/npm (?:ERR!|error) code (?:ERESOLVE|EUSAGE|ETARGET)/i,'install','High','Dependency installation failed','Check package and lockfile versions with the same Node and npm versions used by the builder.'],
    [/npm warn deprecated /i,'deprecated','Low','Deprecated dependencies','Inspect dependency ownership before upgrading. A deprecation warning alone does not confirm a defect.'],
    [/JavaScript heap out of memory|heap limit Allocation failed|Out of memory \(used over/i,'oom','High','Memory limit exceeded','Check peak memory during the reported phase and reduce concurrent tasks.'],
    [/No open ports detected|Port scan timeout/i,'port','High','Web service did not bind a port','Check service type, start command and PORT binding.'],
    [/\b(?:TypeError|ReferenceError|RangeError|SyntaxError|NullPointerException|IndexError|ValueError|AttributeError|ModuleNotFoundError|AssertionError|KeyError|ZeroDivisionError|ArrayIndexOutOfBoundsException|ClassNotFoundException):/,'exception','High','Runtime or test exception','Inspect the first stack frame owned by the application and reproduce the failure with a test.'],
    [/\berror TS\d{3,6}:|compilation failed|fatal error:|cannot find symbol/i,'compiler','High','Compiler error','Check the first compiler diagnostic and match the runtime and toolchain versions.'],
    [/build failed|exited with status [1-9]|command failed with exit code [1-9]/i,'exit','High','Unsuccessful process exit','Review the earlier error lines to identify the first failure.'],
    [/Tests?:.*[1-9]\d* failed|^FAIL\s+\S|^FAILED\s+\S/i,'tests','High','Test execution failed','Open the test runner report and check the failed assertion.']
  ]
  const lines=raw.split(/\r?\n/)
  function add(key,title,level,detail,i){
    if(rows.size>=100&&!rows.has(key))return
    if(rows.has(key)){rows.get(key).count++;return}
    rows.set(key,{title,level,detail,i,count:1})
  }
  for(let i=0;i<lines.length;i++){
    const line=lines[i].slice(0,3500).replace(/\x1b\[[0-9;]*m/g,'')
    for(const [re,key,level,title,detail] of patterns)if(re.test(line))add(key,title,level,detail,i)
    if(/\b[1-9]\d* vulnerabilit(?:y|ies)\b/i.test(line)){
      const count=line.match(/\b([1-9]\d{0,8}) vulnerabilit(?:y|ies)\b/i)?.[1]
      const counts=[...line.matchAll(/\b([1-9]\d{0,8}) (critical|high|moderate|low|info)\b/gi)].map(m=>m[1]+' '+m[2].toLowerCase())
      const severity=counts.some(x=>x.endsWith('critical'))?'Critical':counts.some(x=>x.endsWith('high'))?'High':counts.some(x=>x.endsWith('moderate'))?'Medium':'Low'
      if(count)add('summary-'+count+'-'+counts.slice(0,5).join('-').replaceAll(' ','-'),'Dependency summary · '+count+' reported'+(severity==='Critical'?' · '+counts.find(x=>x.endsWith('critical')):''),severity,
        count+' reported in one summary. '+counts.join(', ')+'. This log does not identify packages. Import an existing npm audit JSON report for details.',i)
    }
  }
  const items=[...rows].map(([k,row])=>finding(repo,'runtime',k,row.level,row.title,
    'Log line '+(row.i+1)+' · '+row.count+' occurrence(s). '+row.detail))
  return {kind:'runtime',items,status:check('partial',lines.length+' lines reviewed · '+items.length+' recognized event groups. Imported evidence only.')}
}

export function npmReport(repo,raw){
  if(!raw.vulnerabilities||typeof raw.vulnerabilities!=='object'||Array.isArray(raw.vulnerabilities))throw Error('Expected an npm audit v2 JSON report.')
  const entries=Object.entries(raw.vulnerabilities),items=[]
  for(const [name,v] of entries.slice(0,500)){
    const levels={critical:'Critical',high:'High',moderate:'Medium',low:'Low',info:'Low'}
    if(!v||!Object.hasOwn(levels,v.severity))throw Error('Invalid npm severity.')
    const fix=v.fixAvailable
    const guidance=fix===true?'An update was listed.':fix?.version?'Suggested version '+clean(fix.version,40)+(fix.isSemVerMajor?' (major change).':'.'):'No suggested upgrade in the report.'
    const detail=Array.isArray(v.via)?v.via.find(x=>typeof x?.title==='string')?.title:''
    items.push(finding(repo,'diagnostic','npm-'+items.length,levels[v.severity],'npm · '+clean(name,100),
      (v.isDirect?'Direct dependency. ':'Indirect dependency. ')+clean(detail||'Recorded npm finding.',120)+' '+guidance+' Verify compatibility and rerun your project tests.'))
  }
  return {kind:'diagnostic',items,status:check(entries.length>500?'partial':'ok','npm report · '+entries.length+' packages · '+items.length+' shown')}
}
