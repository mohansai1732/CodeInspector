import {randomBytes,createHash,sign} from 'node:crypto'
import {fail,keyText} from './cloud.mjs'
import {validRepo} from '../web/core.js'
const encode=value=>Buffer.from(JSON.stringify(value)).toString('base64url')
const random=()=>randomBytes(32).toString('base64url')
const positive=n=>Number.isSafeInteger(n)&&n>0
export function appToken(env,now=Date.now()){
  const iat=Math.floor(now/1000)-60
  const payload=encode({alg:'RS256',typ:'JWT'})+'.'+encode({iat,exp:iat+540,iss:env.GITHUB_APP_ID})
  let key
  try{
    const file=env.GITHUB_PRIVATE_KEY_FILE?.trim().replace(/^(["'])(.*)\1$/,'$2')
    key=keyText(env.GITHUB_PRIVATE_KEY,file)
  }catch{
    throw fail(503,'GitHub App key file unavailable. Check GITHUB_PRIVATE_KEY_FILE and the matching Render Secret File.')
  }
  try{
    return payload+'.'+sign('RSA-SHA256',Buffer.from(payload),key.trim().replaceAll('\\n','\n')).toString('base64url')
  }catch{
    throw fail(503,'Invalid GitHub App private key. Check the complete PEM file on Render.')
  }
}
// Verify the app identity once at startup, without requesting user or repository data.
export async function appSetup(env,request=fetch){
  let jwt
  try{jwt=appToken(env)}catch(e){return e.publicMessage||'check-app-key'}
  try{
    const result=await request('https://api.github.com/app',{
      headers:{Authorization:'Bearer '+jwt,Accept:'application/vnd.github+json','User-Agent':'CodeInspector'},
      redirect:'error',signal:AbortSignal.timeout(8000)
    })
    if(result.status===401)return 'app-id-or-key-rejected'
    if(!result.ok)return 'app-check-unavailable'
    const app=await result.json()
    if(String(app.id)!==env.GITHUB_APP_ID||app.slug!==env.GITHUB_APP_SLUG)return 'check-app-id-and-slug'
    return 'app-verified'
  }catch{return 'app-check-unavailable'}
}
export function appClient(env,request=fetch,clock=Date.now){
  const pending=new Map()
  const redirect=env.APP_URL?new URL('/api/github/callback',env.APP_URL).href:''
  async function send(url,init){
    const response=await request(url,{...init,redirect:'error',signal:AbortSignal.timeout(10000)})
    if(!response.ok)throw fail(502,'GitHub could not confirm access. Check your app installation and permissions.')
    return response.json()
  }
  const api=(path,token,data)=>send('https://api.github.com'+path,{
    method:data?'POST':'GET',headers:{Authorization:'Bearer '+token,Accept:'application/vnd.github+json','Content-Type':'application/json','User-Agent':'CodeInspector'},
    body:data?JSON.stringify(data):undefined
  })
  function begin(uid){
    for(const [id,row] of pending)if(row.until<=clock())pending.delete(id)
    if(pending.size>=300)throw fail(429,'Too many pending connections.')
    const state=random(),verifier=random(),session=random()
    pending.set(state,{uid,session,verifier,until:clock()+600000})
    const q=new URLSearchParams({client_id:env.GITHUB_CLIENT_ID,redirect_uri:redirect,state,
      code_challenge:createHash('sha256').update(verifier).digest('base64url'),code_challenge_method:'S256'})
    return {session,url:'https://github.com/login/oauth/authorize?'+q}
  }
  async function complete(state,code,session){
    const row=pending.get(state)
    if(!row||row.until<=clock()||session!==row.session||!code||code.length>300)throw fail(403,'Restart the GitHub connection.')
    pending.delete(state)
    const response=await send('https://github.com/login/oauth/access_token',{
      method:'POST',headers:{Accept:'application/json','Content-Type':'application/json'},
      body:JSON.stringify({client_id:env.GITHUB_CLIENT_ID,client_secret:env.GITHUB_CLIENT_SECRET,redirect_uri:redirect,code,code_verifier:row.verifier})
    })
    if(!response.access_token)throw fail(403,'GitHub authorization was declined or expired.')
    const token=response.access_token
    const owner=await api('/user',token)
    const data=await api('/user/installations?per_page=100',token)
    const install=data.installations?.find(x=>String(x.app_id)===env.GITHUB_APP_ID&&x.account?.type==='User'&&
      x.account.id===owner.id&&!x.suspended_at)
    if(!positive(install?.id)||!positive(owner.id))throw fail(409,'Install CodeInspector on your personal account first.')
    return {uid:row.uid,installation:install.id,ownerId:owner.id,login:owner.login}
  }
  async function access(account,repoId){
    if(!positive(account?.installation)||repoId!==undefined&&!positive(repoId))throw fail(403,'Link your GitHub account first.')
    const base='/app/installations/'+account.installation
    const jwt=appToken(env,clock())
    const info=await api(base,jwt)
    if(info.account?.id!==account.ownerId||info.account.type!=='User'||info.suspended_at||info.id!==account.installation)
      throw fail(403,'Installation unavailable.')
    const data=await api(base+'/access_tokens',jwt,repoId?{repository_ids:[repoId]}:{})
    if(!data.token)throw fail(502,'GitHub did not return a repository grant.')
    return data.token
  }
  async function list(account){
    const token=await access(account)
    const repos=[]
    for(let page=1;page<=3;page++){
      const data=await api('/installation/repositories?per_page=100&page='+page,token)
      for(const r of data.repositories){
        if(!r.archived&&positive(r.id)&&r.owner?.id===account.ownerId&&validRepo(r.full_name))
          repos.push({id:r.id,name:r.full_name})
      }
      if(data.repositories.length<100)break
    }
    return repos
  }
  async function grant(account,id){
    const repo=account.repos?.find(r=>r.id===id)
    if(!repo||!validRepo(repo.name))throw fail(403,'Select this repository in your account first.')
    const token=await access(account,id)
    const meta=await api('/repos/'+repo.name,token)
    if(meta.id!==id||meta.owner?.id!==account.ownerId||meta.full_name!==repo.name||meta.archived)
      throw fail(403,'The repository changed. Select it again.')
    return {repo,token,branch:meta.default_branch}
  }
  return {begin,complete,grant,list,api}
}
