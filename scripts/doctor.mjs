import {configuration} from '../lib/cloud.mjs'
import {settings} from '../lib/config.mjs'
import {createAI} from '../lib/ai.mjs'
import {existsSync} from 'node:fs'
const env=settings(),status=createAI(env).status()
console.log('CodeInspector · local configuration only')
console.log('Node',process.versions.node,Number(process.versions.node.split('.')[0])>=22?'OK':'requires v22+')
console.log('Local .env',existsSync(new URL('../.env',import.meta.url))?'present':'missing')
console.log('Gemini',status.gemini?'configured · '+status.models.lite+' and '+status.models.flash:'no key · local review available')
console.log('Grok',status.grok?'enabled · manual use may incur charges':'disabled')
console.log('GitHub CLI access',env.GH_TOKEN?'token configured':'public only')
const c=configuration(env)
for(const [name,value] of Object.entries({Firebase:c.firebase,'GitHub App':c.install,Webhooks:c.webhooks,Email:c.email,'Syntax checks':c.syntax}))
  console.log(name,value?'settings present':'disabled or incomplete')
for(const name of ['FIREBASE_SERVICE_ACCOUNT_FILE','GITHUB_PRIVATE_KEY_FILE'])
  if(env[name])console.log(name,existsSync(env[name])?'file present':'file missing')
console.log('No requests made. Key validity and billing must be checked with the provider.')
