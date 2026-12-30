import {parse} from 'acorn'
import {check,clean,finding} from '../web/core.js'
// Only parse ordinary JavaScript and JSON data. No eval, project imports or filesystem extraction.
export function syntaxResult(repo,path,text){
  const json=path.endsWith('.json')
  const options={ecmaVersion:'latest',sourceType:path.endsWith('.cjs')?'script':'module',allowHashBang:true}
  try{
    if(json)JSON.parse(text.replace(/^\uFEFF/,''))
    else parse(text,options)
    return null
  }catch(err){
    if(!(err instanceof SyntaxError))throw err
    const line=err.loc?.line||Number(err.message.match(/line (\d+)/)?.[1])
    const location=Number.isSafeInteger(line)?' line '+line:''
    return finding(repo,'syntax',path,'Medium',(json?'JSON':'JavaScript')+' syntax error · '+clean(path,100),
      'Parsing failed in '+clean(path,160)+location+'. Check the file with the project’s own parser. JSX, TypeScript and custom syntax are outside this check.')
  }
}
export async function syntaxReview(client,grant,report){
  const {repo,branch,token}=grant
  let checked=0,skipped=0,partial=false,bytes=0
  try{
    const root='/repos/'+repo.name
    const data=await client.api(root+'/git/trees/'+encodeURIComponent(branch)+'?recursive=1',token)
    partial=!!data.truncated
    const eligible=data.tree.filter(x=>x.type==='blob'&&x.mode!=='120000'&&/\.(?:[cm]?js|json)$/.test(x.path)&&
      !/(^|\/)(node_modules|vendor|build|dist|coverage|\.git)(\/|$)|\.min\.js$|lock\.json$/.test(x.path))
    const deadline=Date.now()+14000
    for(const entry of eligible){
      if(checked+skipped>=20||Date.now()>deadline){partial=true;break}
      if(!Number.isSafeInteger(entry.size)||entry.size>100000||entry.size<0||bytes+entry.size>600000||
         entry.path.length>230||!/^[0-9a-f]{40,64}$/.test(entry.sha)){skipped++;continue}
      const blob=await client.api(root+'/git/blobs/'+entry.sha,token)
      if(blob.encoding!=='base64'||typeof blob.content!=='string'||blob.content.length>150000){skipped++;continue}
      const raw=Buffer.from(blob.content,'base64')
      if(raw.length!==entry.size){skipped++;continue}
      bytes+=raw.length
      try{
        const result=syntaxResult(repo.name,entry.path,raw.toString('utf8'))
        if(result)report.items.push(result)
        checked++
      }catch{skipped++}
    }
    report.checks.syntax=check(partial||skipped?'partial':checked?'ok':'skip',
      checked+' of '+eligible.length+' eligible JavaScript or JSON files parsed.'+(partial||skipped?' The review was limited.':''))
  }catch{report.checks.syntax=check('error','Source syntax check incomplete. Verify Contents read permission.')}
}
