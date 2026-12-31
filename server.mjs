import {evidenceAgent} from './lib/evidence-agent.mjs'
import {appSetup} from './lib/install.mjs'
import {authSetup,normalizeFirebase} from './lib/cloud.mjs'
import {service} from './lib/accounts.mjs'
import {gzipSync} from 'node:zlib'
import {createHash} from 'node:crypto'
import {createServer} from 'node:http'
import {readFile} from 'node:fs/promises'
import {pathToFileURL} from 'node:url'
import {instruction} from './web/agent.js'

import {settings} from './lib/config.mjs'
import {createAI,dispatchAI} from './lib/ai.mjs'
const types={woff2:'font/woff2',txt:'text/plain',html:'text/html; charset=utf-8',svg:'image/svg+xml',css:'text/css',js:'text/javascript',ttf:'font/ttf'}
export async function ollama(input,request=globalThis.fetch) {
  if(typeof input!=='string'||!input.length||input.length>6500) throw new Error('Invalid prompt')
  const result=await request('http://127.0.0.1:11434/api/chat',{
    method:'POST',headers:{'Content-Type':'application/json'},redirect:'error',
    body:JSON.stringify({model:'qwen2.5:1.5b',stream:false,options:{temperature:0,num_predict:220,num_ctx:4096},
      messages:[{role:'system',content:instruction},{role:'user',content:input}]}),
    signal:AbortSignal.timeout(45000)
  })
  if(!result.ok) throw new Error('Local model unavailable')
  const text=(await result.json()).message?.content
  if(typeof text!=='string') throw new Error('Invalid completion')
  return text
}
export function localHandler(port,generate=ollama,ai=createAI({}),hostedOrigin=null,accounts=null){
  const hosts=new Set(['127.0.0.1:'+port,'localhost:'+port])
  if(hostedOrigin)hosts.add(new URL(hostedOrigin).host)
  const expectedOrigin=req=>hostedOrigin||'http://'+req.headers.host
  // Cache only the public files of this immutable Render release, never API responses.
  const assets=new Map()
  let running=false
  return async function handler(req,res){
    const finish=(status,text='',mime='text/plain')=>{
      res.writeHead(status,{'Content-Type':mime,'Cache-Control':'no-store','X-Content-Type-Options':'nosniff',
        'X-Frame-Options':'DENY','Referrer-Policy':'no-referrer'})
      res.end(text)
    }
    if(hostedOrigin && req.url==='/healthz' && req.method==='GET')return finish(200,'ok')
    if(!hosts.has(req.headers.host))return finish(403)
    if(accounts&&(/^\/api\/(?:account|github)\//.test(req.url)||req.url==='/api/config'))
      return accounts.handle(req,res)
    if(req.url.startsWith('/api/')){
      if(hostedOrigin&&req.url==='/api/review'&&req.method==='POST'){
        if(!accounts||!ai.status().gemini)return finish(403,JSON.stringify({message:'Hosted AI is disabled.'}),'application/json')
        try{await accounts.signed(req.headers)}
        catch{return finish(401,JSON.stringify({message:'Sign in to continue.'}),'application/json')}
      }

      let raw=''
      if(req.method==='POST'){
        if(req.headers.origin!==expectedOrigin(req)||req.headers['content-type']!=='application/json')return finish(403)
        const bytes=[]
        let length=0
        try{
          for await(const chunk of req){
            length+=chunk.length
            if(length>4096)return finish(413)
            bytes.push(chunk)
          }
        }catch{return finish(400)}
        raw=Buffer.concat(bytes).toString()
      }
      const [status,data]=await dispatchAI(ai,req.url,req.method,raw)
      return finish(status,JSON.stringify(data),'application/json')
    }
    if(req.method==='POST'&&req.url==='/local/answer'){
      if(hostedOrigin)return finish(404)
      if(req.headers.origin!==expectedOrigin(req)||req.headers['content-type']!=='application/json')return finish(403)
      if(running)return finish(429)
      running=true
      try {
        const parts=[]
        let len=0
        for await (const chunk of req){
          len+=chunk.length
          if(len>20000)return finish(413)
          parts.push(chunk)
        }
        const {input}=JSON.parse(Buffer.concat(parts).toString())
        const text=await generate(input)
        return finish(200,JSON.stringify({text}),'application/json')
      }catch{return finish(503,'Local model unavailable')}
      finally{running=false}
    }
    if(!['GET','HEAD'].includes(req.method))return finish(405)
    const path=req.url.split('?')[0]
    const file=path==='/'?'index.html':path.slice(1)
    if(!/^(?:fonts\/)?[\w-]+\.(html|js|css|svg|ttf|woff2|txt)$/.test(file))return finish(404)
    try{
      const mime=types[file.split('.').pop()]
      let asset=assets.get(file)
      if(!asset){
        const raw=await readFile(new URL('./web/'+file,import.meta.url))
        if(!hostedOrigin)return finish(200,req.method==='HEAD'?'':raw,mime)
        const compressed=raw.length>1024&&!file.endsWith('.woff2')?gzipSync(raw):null
        asset={raw,compressed,etag:'W/"'+createHash('sha256').update(raw).digest('hex')+'"'}
        assets.set(file,asset)
      }
      const zipped=asset.compressed&&/(?:^|,)\s*gzip\s*(?:,|$)/i.test(req.headers['accept-encoding']||'')
      const headers={'Content-Type':mime,'Cache-Control':'public, no-cache','ETag':asset.etag,
        'Vary':'Accept-Encoding','X-Frame-Options':'DENY','Referrer-Policy':'no-referrer','X-Content-Type-Options':'nosniff'}
      if(zipped)headers['Content-Encoding']='gzip'
      if(req.headers['if-none-match']===asset.etag){res.writeHead(304,headers);return res.end()}
      res.writeHead(200,headers)
      return res.end(req.method==='HEAD'?'':zipped?asset.compressed:asset.raw)
    }catch{return finish(404)}
  }
}
if(process.argv[1]&&pathToFileURL(process.argv[1]).href===import.meta.url){
  const config=normalizeFirebase(settings())
  const flag=process.argv.indexOf('--port')
  const port=Number(flag>=0?process.argv[flag+1]:config.PORT||8787)
  if(!Number.isInteger(port)||port<1024||port>65535)throw Error('Set PORT between 1024 and 65535')
  const hostedOrigin=config.RENDER==='true'?new URL(config.RENDER_EXTERNAL_URL).origin:null
  const origin=hostedOrigin||config.APP_URL||'http://127.0.0.1:'+port
  const accounts=service({...config,APP_URL:origin})
  const hostedAI=config.ENABLE_HOSTED_GEMINI==='true'&&accounts.config.firebase?{...config,ENABLE_GROK:'false'}:{}
  if(hostedOrigin&&accounts.config.install){
    void appSetup(config).then(status=>console.info('GitHub setup:',status))
  }
  if(hostedOrigin&&accounts.config.firebase){
    // A failed diagnostic should never prevent startup. Only fixed, non-secret statuses reach logs.
    void authSetup(config).then(status=>console.info('Firebase setup:',status)).catch(()=>console.warn('Firebase setup: unavailable'))
  }
  createServer(localHandler(port,ollama,createAI(hostedOrigin?hostedAI:config,fetch,Date.now,evidenceAgent),hostedOrigin,accounts)).listen(port,hostedOrigin?'0.0.0.0':'127.0.0.1',()=>console.log('CodeInspector is ready at '+origin))
}
