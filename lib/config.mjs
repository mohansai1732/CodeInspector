import {readFileSync} from 'node:fs'
import {parseEnv} from 'node:util'

// Load only the local file beside package.json. The process environment wins.
export function settings(env=process.env, url=new URL('../.env',import.meta.url)){
  let file={}
  try {file=parseEnv(readFileSync(url,'utf8'))}
  catch(e){if(e.code!=='ENOENT')throw new Error('Could not read .env. Check its location and format.')}
  return {...file,...env}
}
