import test from 'node:test'
import assert from 'node:assert/strict'
import {changeLogin,resetPassword,reviewCache} from '../web/account.js'

const user={uid:'one',email:'user@example.invalid'}
const project={id:12,name:'owner/demo'}
const me={installationId:3,login:'owner',repos:[project],syntax:true}
const report={repo:project.name,at:'2026-05-12T12:00:00.000Z'}

test('a previous scan can be reopened until it expires or a newer review arrives',()=>{
  let now=0
  const cache=reviewCache(()=>now)
  cache.sync(user,me)
  cache.put(project,report)
  cache.sync(user,{...me,history:[{name:project.name,at:report.at}]})
  assert.equal(cache.get(project),report)
  assert.equal(cache.get({id:14,name:'owner/other'}),undefined)
  cache.sync(user,{...me,history:[{name:project.name,at:'2026-05-12T12:00:01.000Z'}]})
  assert.equal(cache.get(project),undefined)
  cache.put(project,report)
  now=30*60000
  assert.equal(cache.get(project),undefined)
})
test('reports cannot follow changes of sign-in, access, repository identity or scan preferences',()=>{
  const cache=reviewCache()
  for(const [who,settings] of [[null,me],[{uid:'two'},me],[user,{...me,installationId:4}],
    [user,{...me,syntax:false}],[user,{...me,repos:[]}],[user,{...me,repos:[{...project,name:'owner/renamed'}]}]]){
    cache.sync(user,me)
    cache.put(project,report)
    cache.sync(who,settings)
    assert.equal(cache.get(project),undefined)
  }
  cache.sync(user,me)
  cache.put(project,report)
  cache.clear()
  assert.equal(cache.get(project),undefined)
})
test('password reset uses Firebase with the trimmed email and never confirms account existence',async()=>{
  const auth={}
  const sendPasswordResetEmail=async(a,e)=>{assert.equal(a,auth);assert.equal(e,user.email)}
  const note=await resetPassword({sendPasswordResetEmail},auth,' '+user.email+' ')
  assert.match(note,/reset link/)
  const fail=code=>({sendPasswordResetEmail:async()=>{throw {code}}})
  assert.equal(await resetPassword(fail('auth/user-not-found'),auth,user.email),note)
  await assert.rejects(resetPassword(fail('auth/network-request-failed'),auth,user.email),{code:'auth/network-request-failed'})
})
test('validate before reauthentication and only change a password after successful reauthentication',async()=>{
  const calls=[]
  const sdk={
    EmailAuthProvider:{credential:(email,current)=>({email,current})},
    reauthenticateWithCredential:async(u,c)=>{
      assert.equal(u,user)
      assert.equal(c.email,user.email)
      if(c.current!=='previous')throw Error('Wrong password')
      calls.push('verify')
    },
    updatePassword:async(u,p)=>{assert.equal(u,user);assert.equal(p,'replacement');calls.push('update')}
  }
  const values={kind:'password',current:'previous',password:'replacement',confirmation:'replacement'}
  await assert.rejects(changeLogin(sdk,user,{...values,confirmation:'different'}),/do not match/)
  await assert.rejects(changeLogin(sdk,user,{...values,current:'invalid'}),/Wrong password/)
  assert.deepEqual(calls,[])
  await changeLogin(sdk,user,values)
  assert.deepEqual(calls,['verify','update'])
})
test('email confirmation targets the new inbox only after account confirmation',async()=>{
  const calls=[]
  const sdk={
    GoogleAuthProvider:class {},
    reauthenticateWithPopup:async(u,p)=>{assert.equal(u,user);assert(p instanceof sdk.GoogleAuthProvider);calls.push('verify')},
    verifyBeforeUpdateEmail:async(u,e)=>{assert.equal(u,user);calls.push(e)}
  }
  const data={kind:'email',provider:'google.com',email:' new@example.invalid '}
  await assert.rejects(changeLogin(sdk,user,{...data,email:user.email.toUpperCase()}),/different email/)
  assert.match(await changeLogin(sdk,user,data),/verification link/)
  assert.deepEqual(calls,['verify','new@example.invalid'])
})
