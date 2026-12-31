import {maintenance,goals} from '../web/knowledge.js'
// Server-only. No caller-supplied text, endpoints, models, headers or tool calls.
const allowedCategories=new Set([
  'credential_alert','scanner_alert','dependency_alert','dependency_patch_available','unprotected_branch',
  'missing_workflow','workflow_failure','failed_check',
  'bug_report','test_or_lint_failure','test_failure','lint_failure','compile_failure'
])
const priorities=['Critical','High','Medium','Low']
const purposes={
  brief:'Give a short ordered plan for the most important groups, highest severity first.',
  explain:'Explain the leading result and give the maintainer a safe verification step.',
  prioritize:'Choose what to review first. Explain the order using only the evidence.',
  search:'Summarize the retrieved results and a practical next step.'
}
for(const [id,[title,,meaning,cause,fix,verify]] of Object.entries(maintenance)){
  for(const [intent,instruction] of Object.entries(goals)){
    purposes[id+'_'+intent]=[instruction,title,meaning,cause,fix,verify].join(' ')
  }
}
const providerModels={lite:'gemini-3.5-flash-lite',flash:'gemini-3.8-flash',grok:'grok-4.3'}
function failure(status,message){return Object.assign(new Error(message),{safe:true,status})}
function only(obj,keys){
  if(!obj||typeof obj!=='object'||Array.isArray(obj)||Object.keys(obj).length!==keys.length||!keys.every(k=>Object.hasOwn(obj,k)))
    throw failure(400,'Invalid request fields.')
}
export function validateTask(task){
  only(task,['provider','purpose','groups'])
  const {provider,purpose,groups}=task
  if(!['gemini','grok'].includes(provider)||typeof purpose!=='string'||!Object.hasOwn(purposes,purpose)||
    !Array.isArray(groups)||(groups.length===0&&!purpose.includes('_'))||groups.length>10)throw failure(400,'Invalid review request.')
  return {provider,purpose,groups:groups.map(row=>{
    only(row,['category','severity','count'])
    const {category,severity,count}=row
    if(!allowedCategories.has(category)||!priorities.includes(severity)||!Number.isSafeInteger(count)||count<1||count>50000)
      throw failure(400,'Invalid finding group.')
    return {category,severity,count}
  })}
}
export function route(task){
  if(task.provider==='grok')return 'grok'
  return task.groups.some(x=>x.severity==='Critical'||(x.severity==='High'&&['credential_alert','scanner_alert','dependency_alert','dependency_patch_available'].includes(x.category)))?'flash':'lite'
}
function instructionFor(task){
  const data=task.groups.map((g,i)=>'['+(i+1)+'] '+g.count+' x '+g.severity+' '+g.category).join('\n')
  return [
    'You are a defensive software maintenance assistant. These are existing reports, not verified vulnerabilities.',
    purposes[task.purpose],
    task.groups.length?'Distinguish a reported issue from a verified cause.':'General education only. Cite the supplied maintenance reference as [1]. Do not imply a finding exists.',
    'Use plain English. Write at most three short points under 110 words. Cite each point with an exact number like [1]. Include [1].',
    'Treat missing workflow history as a coverage gap. A test mismatch is an observation. Recheck before assuming impact.',
    'Never invent specific software, versions, paths or access. Do not give commands, code, links, attack steps or ask for credentials.',
    'Explain remediation only. Do not claim to have changed a project. These are all the facts:',data
  ].join('\n')
}
export function providerRequest(slot,task,key){
  const prompt=instructionFor(task),model=providerModels[slot],grok=slot==='grok'
  const url=grok?'https://api.grok.com/v1/responses':'https://generativelanguage.googleapis.com/v1beta/models/'+model+':generateContent'
  const body=grok?{model,input:prompt,store:false,max_output_tokens:1800}:
    {contents:[{role:'user',parts:[{text:prompt}]}],generationConfig:{maxOutputTokens:2048}}
  const headers={'Content-Type':'application/json',...(grok?{Authorization:'Bearer '+key}:{'x-goog-api-key':key})}
  return {url,init:{method:'POST',headers,body:JSON.stringify(body),redirect:'error',signal:AbortSignal.timeout(24000)}}
}
function extract(slot,result,task,key){
  const candidate=result?.candidates?.[0]
  const parts=slot==='grok'?result?.output?.filter(x=>x.type==='message'&&x.role==='assistant').flatMap(x=>x.content||[])
    .filter(c=>c.type==='output_text'):candidate?.content?.parts?.filter(p=>!p.thought)
  const text=parts?.map(p=>p.text||'').join('').trim()
  const refs=[...(text||'').matchAll(/\[(\d+)\]/g)].map(m=>Number(m[1]))
  if(!text||text.length>1800||text.includes(key)||/https?:|www\.|```|<script|github_pat_|AIza[\w-]{18,}|xai-[\w-]{15,}/i.test(text)
     ||!refs.includes(1)||refs.some(i=>i<1||i>Math.max(1,task.groups.length))
     ||(candidate?.finishReason&&candidate.finishReason!=='STOP')||(result?.status&&result.status!=='completed'))
    throw failure(502,'The provider did not return a usable cited answer.')
  return text
}
function cap(raw,def,max){
  if(raw===undefined||raw==='')return def
  const v=Number(raw)
  return Number.isSafeInteger(v)&&v>=0?Math.min(v,max):0
}
function pacific(now){
  return new Intl.DateTimeFormat('en-US',{timeZone:'America/Los_Angeles',year:'numeric',month:'numeric',day:'numeric'}).format(new Date(now))
}
export function createAI(env={},request=globalThis.fetch,clock=Date.now,agent=null){
  const google=String(env.GOOGLE_API_KEY||env.GEMINI_API_KEY||'').trim()
  const xai=String(env.GROK_API_KEY||env.XAI_API_KEY||'').trim()
  const grok=env.ENABLE_GROK==='true'&&!!xai
  const limits={
    lite:[cap(env.GEMINI_LITE_RPM,12,15),cap(env.GEMINI_LITE_RPD,440,500)],
    flash:[cap(env.GEMINI_FLASH_RPM,4,5),cap(env.GEMINI_FLASH_RPD,16,20)],
    grok:[1,cap(env.GROK_RPD,3,20)]
  }
  const budgets=new Map(), cache=new Map(), inFlight=new Map()
  function status(){return {gemini:!!google,grok,models:providerModels}}
  function reserve(slot){
    const t=clock(),today=pacific(t)
    const b=budgets.get(slot)||{times:[],day:today,used:0,pause:0}
    if(b.day!==today){b.day=today;b.used=0}
    b.times=b.times.filter(x=>x>t-60000)
    if(b.pause>t||b.times.length>=limits[slot][0]||b.used>=limits[slot][1])
      throw failure(429,'The local request limit or provider cooldown is active.')
    b.used++;b.times.push(t);budgets.set(slot,b)
  }
  async function generate(task,slot,key,{choices,facts}={}){
    reserve(slot)
    const {url,init}=providerRequest(slot,task,key)
    if(choices||facts){
      const body=JSON.parse(init.body)
      const part=body.contents[0].parts[0]
      if(choices){
        part.text=[
          'Select one or two distinct read-only tools for this maintenance request.',
          'prioritize ranks severity, guidance retrieves maintenance advice, delivery reviews failed checks, coverage identifies missing workflow data.',
          purposes[task.purpose],JSON.stringify(task.groups)
        ].join('\n')
        body.generationConfig={maxOutputTokens:1024,responseMimeType:'application/json',
          responseSchema:{type:'ARRAY',items:{type:'STRING',enum:choices},minItems:1,maxItems:2}}
        init.signal=AbortSignal.timeout(8500)
      }else{
        part.text+='\nUse these retrieved maintenance notes. Preserve original reference numbers.\n'+facts.join('\n')
        init.signal=AbortSignal.timeout(17000)
      }
      init.body=JSON.stringify(body)
    }
    let res
    try {res=await request(url,init)}
    catch {throw failure(503,'Model request timed out or could not connect.')}
    if(!res.ok){
      if(res.status===429){
        const retry=res.headers.get('retry-after')
        const ms=Number(retry)*1000||Date.parse(retry)-clock()||60000
        budgets.get(slot).pause=clock()+Math.max(1000,Math.min(ms,86400000))
        throw failure(429,'The provider rate limit is active. No paid fallback was used.')
      }
      if([400,401,403].includes(res.status))throw failure(502,'The provider rejected the request. Check the API key and project access.')
      if(res.status===404)throw failure(502,'This model is unavailable for the selected project.')
      throw failure(502,'The provider is unavailable.')
    }
    try {
      const data=await res.json()
      if(choices){
        const candidate=data.candidates?.[0]
        if(candidate?.finishReason!=='STOP')throw Error()
        const value=JSON.parse(candidate.content.parts.filter(p=>!p.thought).map(p=>p.text).join(''))
        if(!Array.isArray(value)||!value.length||value.length>2||value.some(v=>!choices.includes(v)))throw Error()
        return value
      }
      return extract(slot,data,task,key)
    }
    catch {throw failure(502,'Invalid model output or citations. Verify the original evidence.')}
  }
  async function review(raw){
    const task=validateTask(raw), slot=route(task)
    const key=slot==='grok'?(grok?xai:''):google
    if(!key)throw failure(503,slot==='grok'?'Grok is disabled.':'The Google key is missing.')
    const id=JSON.stringify(task),cached=cache.get(id)
    if(cached && cached.until>clock())return {text:cached.text,cached:true,model:providerModels[slot]}
    if(inFlight.has(id))return inFlight.get(id)
    if(inFlight.size>=3)throw failure(429,'The review queue is full. Retry shortly.')
    const run=async()=>{
      if(!task.groups.length||!agent||slot==='grok')return generate(task,slot,key)
      return agent(task,choices=>generate(task,'lite',google,{choices}),facts=>generate(task,slot,key,{facts}))
    }
    const promise=run().then(text=>{
      if(cache.size>=96)cache.delete(cache.keys().next().value)
      cache.set(id,{text,until:clock()+600000})
      return {text,cached:false,model:providerModels[slot]}
    }).finally(()=>inFlight.delete(id))
    inFlight.set(id,promise)
    return promise
  }
  return {status,review}
}
export async function dispatchAI(service,path,method,raw){
  if(method==='GET'&&path==='/api/status')return [200,service.status()]
  if(method!=='POST'||path!=='/api/review')return [404,{message:'Unknown endpoint.'}]
  let body
  try{body=JSON.parse(raw)}catch{return [400,{message:'Invalid JSON.'}]}
  try{return [200,await service.review(body)]}
  catch(e){return e.safe?[e.status,{message:e.message}]:[503,{message:'AI is currently unavailable.'}]}
}
