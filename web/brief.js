import {guideFor} from './core.js'
// Convert real findings to bounded categories on the device. Keep all free text local.
const categoryByKind={
  runtime:'workflow_failure',syntax:'compile_failure',analysis:'scanner_alert',secret:'credential_alert',code:'scanner_alert',dependency:'dependency_alert',
  branch:'unprotected_branch',build:'workflow_failure',ci:'failed_check',
  access:'permission_mismatch',bug:'bug_report',diagnostic:'test_or_lint_failure'
}
export function fingerprint(i){
  if(i.kind==='runtime'&&i.key?.startsWith('summary')||i.kind==='diagnostic'&&i.key?.startsWith('npm-'))return 'dependency_alert'
  if(i.kind==='access')return i.level==='High'?'excess_permission':'unexpected_denial'
  if(i.kind==='dependency' && /first patched version/i.test(i.evidence))return 'dependency_patch_available'
  if(i.kind==='build'&&i.key==='coverage')return 'missing_workflow'
  if(i.kind==='ci'||i.kind==='diagnostic'){
    if(/lint|style check/i.test(i.title))return 'lint_failure'
    if(/test|spec/i.test(i.title))return 'test_failure'
    if(/typecheck|type check|type error|compile/i.test(i.title))return 'compile_failure'
  }
  return categoryByKind[i.kind]
}
export function profile(items,purpose='brief',provider='gemini'){
  const buckets=new Map()
  for(const item of items){
    if(item.stale)continue
    const category=fingerprint(item)
    if(!category)continue
    const key=category+'/'+item.level
    if(!buckets.has(key)) buckets.set(key,{category,severity:item.level,count:0,first:item})
    buckets.get(key).count++
  }
  const groups=[...buckets.values()].slice(0,10)
  return {
    payload:{provider,purpose,groups:groups.map(({category,severity,count})=>({category,severity,count}))},
    refs:groups.map(({first,count})=>({title:first.repo+' · '+first.title,url:guideFor(first).url,text:first.evidence+' '+guideFor(first).text+(count>1?' One of '+count+' similar findings.':''),item:first,type:'finding'})),
    omitted:buckets.size-groups.length
  }
}
let getAuth=async()=>({})
export function setReviewAuth(fn){getAuth=fn}
export async function requestReview(payload,request=fetch){
  const data=await request('/api/review',{method:'POST',headers:{'Content-Type':'application/json',...await getAuth()},credentials:'same-origin',
    redirect:'error',cache:'no-store',signal:AbortSignal.timeout(30000),body:JSON.stringify(payload)})
  const result=await data.json()
  if(!data.ok||!result.text)throw Error(result.message||'Provider unavailable.')
  return {text:result.text,engine:result.model+(result.cached?' · cached':'')}
}
export async function cloudReview(items,purpose,provider,request=fetch){
  const {payload,refs,omitted}=profile(items,purpose,provider)
  if(!refs.length)return {text:'No current matching evidence. Check source coverage or refresh your repositories.',engine:'Local review',refs}
  const result=await requestReview(payload,request)
  return {...result,refs,text:result.text+(omitted?'\n\nAdditional categories are visible in Findings.':'')}
}
// An offline brief remains available with no key, or after a provider error.
export function localBrief(items){
  const grouped=new Map()
  for(const item of items){
    if(item.stale)continue
    const tag=(fingerprint(item)||item.kind)+'/'+item.level
    if(!grouped.has(tag))grouped.set(tag,{item,count:0})
    grouped.get(tag).count++
  }
  const refs=[], lines=[]
  for(const {item,count} of grouped.values()){
    const guide=guideFor(item)
    const title=item.repo+' · '+item.title
    refs.push({title,text:item.evidence+' '+guide.text,item,type:'finding',url:guide.url})
    lines.push(item.level+' · '+title+(count>1?' and '+(count-1)+' similar':'')+'. '+guide.title+' ['+refs.length+']')
  }
  return {refs,text:lines.join('\n\n')||'No current findings to review. Check coverage for missing or outdated data.',engine:'Local review',mode:'brief'}
}
