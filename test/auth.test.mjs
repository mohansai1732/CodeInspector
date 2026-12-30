import {test} from 'node:test'
import assert from 'node:assert/strict'
import {authSetup,normalizeFirebase} from '../lib/cloud.mjs'
import {describe} from '../web/account.js'
import {readFileSync} from 'node:fs'

const env={FIREBASE_PROJECT_ID:'test-project',RENDER_EXTERNAL_URL:'https://ci.example.org',FIREBASE_API_KEY:'example-web'}
const fake=()=>({getAccessToken:async()=>({access_token:'test-token'})})
test('Firebase diagnostics only read config and never return credentials',async()=>{
  const output=await authSetup(env,async(url,options)=>{
    assert.equal(url,'https://identitytoolkit.googleapis.com/admin/v2/projects/test-project/config')
    assert.equal(options.method||'GET','GET')
    assert.equal(options.redirect,'error')
    assert.equal(options.headers.Authorization,'Bearer test-token')
    return Response.json({client:{apiKey:env.FIREBASE_API_KEY},signIn:{email:{enabled:true}},authorizedDomains:['ci.example.org']})
  },fake)
  assert.equal(output,'email-password-enabled, signup-allowed, site-authorized, default-web-key')
})
test('signup and provider restrictions are separate from a failed configuration read',async()=>{
  const result=await authSetup(env,async()=>Response.json({client:{permissions:{disabledUserSignup:true}}}),fake)
  assert.equal(result,'email-password-disabled, signup-disabled, check-authorized-domains, verify-web-key')
  assert.equal(await authSetup(env,async()=>new Response(null,{status:403}),fake),'config-read-forbidden')
  assert.equal(await authSetup(env,async()=>new Response(null,{status:404}),fake),'auth-config-missing')
  assert.equal(await authSetup(env,async()=>{throw Error('sensitive response')},fake),'check-project-config')
  assert.equal(await authSetup(env,null,()=>{throw Error('sensitive file')}),'check-admin-file')
})
test('login and registration give specific recovery instructions without raw Firebase errors',()=>{
  for(const [code,expected] of [['email-already-in-use',/already registered/],['configuration-not-found',/Set up Authentication/],
    ['operation-not-allowed',/Email\/Password/],['too-many-requests',/Wait/],['invalid-credential',/Forgot password/],
    ['invalid-api-key',/FIREBASE_API_KEY/],['admin-restricted-operation',/sign-up permissions/],['unknown',/auth\/unknown/]]){
    const answer=describe({code:'auth/'+code,message:'raw private data'})
    assert.match(answer,expected)
    assert(!answer.includes('raw private data'))
  }
})
test('Firebase debugging files are allowed only under the pinned SDK path',()=>{
  const html=readFileSync(new URL('../web/index.html',import.meta.url),'utf8')
  const sdk=readFileSync(new URL('../web/account.js',import.meta.url),'utf8')
  const src=html.match(/connect-src ([^;]+)/)[1].split(' ').filter(x=>x.includes('gstatic.com'))
  assert.equal(src.length,1)
  assert.match(src[0],/^https:\/\/www\.gstatic\.com\/firebasejs\/\d+\.\d+\.\d+\/$/)
  assert(sdk.includes(src[0]+'firebase-auth.js'))
})
test('copying quoted Firebase values from a web snippet preserves exact identifiers',()=>{
  const clean=normalizeFirebase({FIREBASE_PROJECT_ID:' "test-project", ',FIREBASE_AUTH_DOMAIN:"'test-project.firebaseapp.com',",
    FIREBASE_API_KEY:'  "example-web" ',FIREBASE_SERVICE_ACCOUNT_FILE:' "/etc/secrets/firebase-admin.json" ',OTHER:' "raw" '})
  assert.deepEqual(clean,{FIREBASE_PROJECT_ID:'test-project',FIREBASE_AUTH_DOMAIN:'test-project.firebaseapp.com',
    FIREBASE_API_KEY:'example-web',FIREBASE_SERVICE_ACCOUNT_FILE:'/etc/secrets/firebase-admin.json',OTHER:' "raw" '})
})
test('admin file diagnostics distinguish location, contents, project and key errors privately',async()=>{
  const probe=file=>authSetup({...env,FIREBASE_SERVICE_ACCOUNT_FILE:file})
  assert.equal(await probe('/missing/nonexistent-credentials.json'),'admin-file-missing')
  assert.equal(await probe('{broken'),'admin-json-invalid')
  assert.equal(await probe('{}'),'admin-json-missing-fields')
  const dummy={client_email:'not-an-email',project_id:'mismatch',private_key:'invalid'}
  assert.equal(await probe(JSON.stringify(dummy)),'admin-project-mismatch')
  assert.equal(await probe(JSON.stringify({...dummy,project_id:env.FIREBASE_PROJECT_ID})),'admin-credential-invalid')
})
