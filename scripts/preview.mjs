// Preview the actual deployment bundle without loading .env, any provider, or Ollama.
// npm start remains the private, loopback-only server for configured reviews.
import {createServer} from 'node:http'
import app from '../dist/server/index.js'
const flag=process.argv.indexOf('--port')
const port=Number(flag>=0?process.argv[flag+1]:4173)
if(!Number.isInteger(port)||port<1024||port>65535)throw Error('Invalid preview port')
const env=Object.freeze({})
createServer(async(req,res)=>{
  if(!['GET','HEAD'].includes(req.method))return res.writeHead(405).end()
  try{
    const response=await app.fetch(new Request('http://preview.invalid'+req.url,{
      method:req.method,headers:{'oai-authenticated-user-id':'example'}
    }),env)
    res.writeHead(response.status,Object.fromEntries(response.headers))
    res.end(Buffer.from(await response.arrayBuffer()))
  }catch{res.writeHead(500).end()}
}).listen(port,'127.0.0.1',()=>console.log('No-key preview at http://127.0.0.1:'+port))
