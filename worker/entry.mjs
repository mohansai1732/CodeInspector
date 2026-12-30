// The build inserts the reviewed server module and a fixed asset map.
// Every account-scoped API route requires the host's authenticated identity.
const services=new WeakMap()
const responseHeaders={'Cache-Control':'private, no-store','X-Content-Type-Options':'nosniff','Referrer-Policy':'no-referrer'}
function jsonReply(status,data){
  return new Response(JSON.stringify(data),{status,headers:{...responseHeaders,'Content-Type':'application/json'}})
}
async function readSmall(req){
  if(Number(req.headers.get('content-length'))>4096)throw Error()
  const reader=req.body?.getReader()
  if(!reader)throw Error()
  const decoder=new TextDecoder()
  let len=0,raw=''
  for(;;){
    const {value,done}=await reader.read()
    if(done)break
    len+=value.byteLength
    if(len>4096){await reader.cancel();throw Error()}
    raw+=decoder.decode(value,{stream:true})
  }
  return raw+decoder.decode()
}
export default {
  async fetch(req,env){
    const u=new URL(req.url),path=u.pathname
    if(path.startsWith('/api/')){
      if(!req.headers.get('oai-authenticated-user-id'))return jsonReply(401,{message:'Sign in to the private dashboard.'})
      if(req.method==='POST' && (req.headers.get('origin')!==u.origin||req.headers.get('content-type')!=='application/json'))
        return jsonReply(403,{message:'Same-origin JSON only.'})
      if(!services.has(env))services.set(env,createAI(env))
      let body=''
      if(req.method==='POST'){
        try{body=await readSmall(req)}catch{return jsonReply(413,{message:'Invalid request size.'})}
      }
      const [status,result]=await dispatchAI(services.get(env),path,req.method,body)
      return jsonReply(status,result)
    }
    if(!['GET','HEAD'].includes(req.method))return new Response(null,{status:405})
    const key=path==='/'?'/index.html':path
    if(!Object.hasOwn(assets,key))return new Response('Not found',{status:404})
    const [mime,content]=assets[key]
    const bytes=req.method==='HEAD'?null:Uint8Array.from(atob(content),ch=>ch.charCodeAt(0))
    return new Response(bytes,{headers:{...responseHeaders,'Content-Type':mime}})
  }
}
