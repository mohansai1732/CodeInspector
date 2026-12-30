// Manual live check. Uses only two synthetic cases, no user reports and no xAI calls.
import {pathToFileURL} from 'node:url'
import {settings} from '../lib/config.mjs'
import {createAI} from '../lib/ai.mjs'
export async function checkGoogle(config,request=globalThis.fetch,write=console.log){
  const service=createAI(config,request)
  const {gemini,models}=service.status()
  if(!gemini){write('Set GOOGLE_API_KEY in .env before running the live check. No calls made.');return 2}
  const cases=[
    ['lite',{category:'missing_workflow',severity:'Low',count:1}],
    ['flash',{category:'scanner_alert',severity:'High',count:1}]
  ]
  let failures=0
  for(const [slot,group] of cases){
    try{
      const reply=await service.review({provider:'gemini',purpose:'brief',groups:[group]})
      if(reply.model!==models[slot])throw Error('Unmatched route')
      write(reply.model+' · received a cited answer for a sample report')
    }catch(error){
      failures++
      write(models[slot]+' · '+(error.safe?error.message:'Review failed. Check your configuration.'))
    }
  }
  return failures?1:0
}
if(process.argv[1]&&pathToFileURL(process.argv[1]).href===import.meta.url)
  process.exitCode=await checkGoogle(settings())
