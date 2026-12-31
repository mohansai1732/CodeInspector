import assert from 'node:assert/strict'
import worker from '../dist/server/index.js'
const origin='https://review.example.invalid', blank={}, sample={GOOGLE_API_KEY:'never-share-this-mock-value'}
const identity={'oai-authenticated-user-id':'test'}
const read=(path,headers={},env=blank)=>worker.fetch(new Request(origin+path,{headers}),env)
const post=(body,from=origin,headers=identity)=>worker.fetch(new Request(origin+'/api/review',{
  method:'POST',headers:{...headers,origin:from,'content-type':'application/json'},body
}),blank)
for(const path of ['/','/portal.js','/chain-runtime.js','/topics.js','/retrieval.js','/portal.css','/logs.js','/app.js','/setup.js','/style.css','/brief.js']){
  const response=await read(path)
  assert.equal(response.status,200)
  assert((await response.arrayBuffer()).byteLength>100)
}
for(const path of ['/.env','/.env.example','/lib/ai.mjs','/model/train.py','/test/eval.mjs','/.openai/hosting.json','/server.mjs','/README.md','/examples/tests.json']){
  assert.equal((await read(path)).status,404)
}
assert.equal((await read('/api/status')).status,401)
assert.equal((await (await read('/api/status',identity)).json()).gemini,false)
const status=await (await read('/api/status',identity,sample)).json()
assert.equal(status.gemini,true)
assert(!JSON.stringify(status).includes(sample.GOOGLE_API_KEY))
const task=JSON.stringify({provider:'gemini',purpose:'brief',groups:[{category:'workflow_failure',severity:'High',count:1}]})
assert.equal((await post(task,'https://another.invalid')).status,403)
assert.equal((await post(task,origin,{})).status,401)
assert.equal((await post('x'.repeat(4200))).status,413)
assert.equal((await post('broken')).status,400)
assert.equal((await post(task)).status,503)
console.log('Worker static files, sign-in boundary, private files, input limits and missing-key handling passed.')
