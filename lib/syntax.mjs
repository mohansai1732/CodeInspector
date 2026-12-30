import {parse} from 'acorn'
import {createHash} from 'node:crypto'
import {check,clean,finding} from '../web/core.js'

const grammars={py:()=>import('@lezer/python'),java:()=>import('@lezer/java'),cpp:()=>import('@lezer/cpp')}
const extensions=/\.(?:[cm]?js|jsx|tsx?|[cm]ts|json|py|java|cpp|cc|cxx)$/
export const eligiblePath=path=>extensions.test(path)&&!/(^|\/)(node_modules|vendor|build|dist|coverage|\.git|\.next|\.venv)(\/|$)|\.min\.js$|lock\.json$/.test(path)
const ext=path=>path.split('.').at(-1)
const label=(path,line)=>clean(path,160)+(line?' line '+line:'')
function problem(path,line,rule,title,detail,level='Medium'){
  return {key:rule+'-'+line,title:title+' · '+clean(path.split('/').pop(),68),evidence:label(path,line)+'. '+detail,level}
}
function syntaxIssue(path,line,lang,info=''){
  return problem(path,line,'parse',lang+' syntax error',info+' Check this location with the project’s own parser. Dialects and generated files can differ.')
}
function make(repo,path,p){
  return finding(repo,'syntax',createHash('sha256').update(path+'\n'+p.key).digest('hex'),p.level,p.title,p.evidence)
}
function basic(path,text){
  const json=ext(path)==='json'
  try{
    if(json)JSON.parse(text.replace(/^\uFEFF/,''))
    else parse(text,{ecmaVersion:'latest',sourceType:path.endsWith('.cjs')?'script':'module',allowHashBang:true})
  }catch(e){
    if(!(e instanceof SyntaxError))throw e
    const line=e.loc?.line||Number(e.message.match(/line (\d+)/)?.[1])||1
    return syntaxIssue(path,line,json?'JSON':'JavaScript',e.loc?'Column '+(e.loc.column+1)+'.':'')
  }
}
export function syntaxResult(repo,path,text){
  const p=basic(path,text)
  return p?make(repo,path,p):null
}
// Use parser nodes rather than matching comments, strings or formatting. Never import target modules.
async function inspect(path,text){
  const type=ext(path),grammar=grammars[/^(cc|cxx)$/.test(type)?'cpp':type]
  if(grammar){
    const {parser}=await grammar()
    const cursor=parser.parse(text).cursor()
    do{
      if(cursor.type.isError)return [syntaxIssue(path,text.slice(0,cursor.from).split('\n').length,
        ({py:'Python',java:'Java'})[type]||'C++','Possible parse error.')]
    }while(cursor.next())
    return []
  }
  if(type==='json'||type.endsWith('js')){
    const p=basic(path,text)
    if(p||type==='json')return p?[p]:[]
  }
  const {default:t}=await import('typescript')
  const source=t.createSourceFile(path,text,t.ScriptTarget.Latest,true)
  const line=n=>source.getLineAndCharacterOfPosition(n).line+1
  const err=source.parseDiagnostics[0]
  if(err)return [syntaxIssue(path,line(err.start||0),type.toUpperCase(),'Parser diagnostic TS'+err.code+'.')]
  const issues=new Map(),env=new Map()
  const add=(node,rule,title,detail,level)=>{
    const p=problem(path,line(node.getStart(source)),rule,title,detail,level)
    issues.set(p.key,p)
  }
  // Track direct Vite configuration reads through top-level bindings.
  const envName=expr=>{
    if(!expr)return
    if(t.isIdentifier(expr))return env.get(expr.text)
    if(t.isPropertyAccessExpression(expr)&&expr.expression.getText(source)==='import.meta.env'&&/^VITE_[A-Z0-9_]{1,60}$/.test(expr.name.text))return expr.name.text
  }
  for(const s of source.statements){
    if(t.isVariableStatement(s))for(const v of s.declarationList.declarations){
      if(t.isIdentifier(v.name)&&v.initializer)env.set(v.name.text,envName(v.initializer))
    }
    if(t.isIfStatement(s)&&t.isPrefixUnaryExpression(s.expression)&&s.expression.operator===t.SyntaxKind.ExclamationToken){
      const name=envName(s.expression.operand)
      const first=t.isBlock(s.thenStatement)?s.thenStatement.statements[0]:s.thenStatement
      if(name&&first&&t.isThrowStatement(first))add(s,'env','Startup depends on '+name,
        'This module throws before startup if '+name+' is missing or empty at build time. Check the frontend service and rebuild. The deployed value is unknown.','High')
    }
  }
  function visit(node){
    if(issues.size>=12)return
    if(t.isJsxAttributes(node)){
      const seen=new Set()
      for(const attr of node.properties)if(t.isJsxAttribute(attr)){
        const key=attr.name.getText(source)
        if(seen.has(key))add(attr,'jsx','Duplicate JSX property','A later property overrides an earlier value. Keep one explicit assignment.')
        seen.add(key)
      }
    }
    if(t.isBlock(node)){
      const stmts=node.statements
      for(let j=1;j<stmts.length;j++){
        const last=stmts[j-1]
        if((t.isReturnStatement(last)||t.isThrowStatement(last)||t.isBreakStatement(last)||t.isContinueStatement(last))&&
          (t.isExpressionStatement(stmts[j])||t.isReturnStatement(stmts[j])))add(stmts[j],'dead','Unreachable statement','The previous statement exits this block. Move or remove the unreachable code.')
      }
    }
    if(t.isBinaryExpression(node)&&[t.SyntaxKind.SlashToken,t.SyntaxKind.PercentToken].includes(node.operatorToken.kind)&&
       t.isNumericLiteral(node.right)&&Number(node.right.text)===0)add(node,'zero','Zero divisor','Division or remainder by zero can produce Infinity or NaN. Check the intended denominator.')
    if(t.isVariableDeclaration(node)&&node.type&&node.initializer){
      const expected=new Map([[t.SyntaxKind.NumberKeyword,'number'],[t.SyntaxKind.StringKeyword,'string'],[t.SyntaxKind.BooleanKeyword,'boolean']]).get(node.type.kind)
      const a=node.initializer,actual=t.isStringLiteral(a)?'string':t.isNumericLiteral(a)?'number':[t.SyntaxKind.TrueKeyword,t.SyntaxKind.FalseKeyword].includes(a.kind)?'boolean':null
      if(expected&&actual&&expected!==actual)add(node,'type','Type mismatch','A '+actual+' literal is assigned to a '+expected+' variable. Confirm with the TypeScript compiler.','High')
    }
    t.forEachChild(node,visit)
  }
  visit(source)
  return [...issues.values()]
}
export async function analyzeFile(repo,path,text){
  return (await inspect(path,text)).map(p=>make(repo,path,p))
}
// Only normalized results are retained. The cache is bounded, short-lived and installation scoped.
const cache=new Map()
export async function syntaxReview(client,grant,report,scope=''){
  const {repo,branch,token}=grant
  let checked=0,skipped=0,reused=0,bytes=0,partial=false
  const root='/repos/'+repo.name
  const finish=(state,note)=>{report.checks.syntax=check(state,note)}
  try{
    const data=await client.api(root+'/git/trees/'+encodeURIComponent(branch)+'?recursive=1',token)
    partial=!!data.truncated
    const eligible=data.tree.filter(x=>x.type==='blob'&&x.mode!=='120000'&&eligiblePath(x.path))
    const deadline=Date.now()+39000,queue=[]
    const append=rows=>{
      checked++
      const room=Math.max(0,4000-report.items.length)
      if(rows.length>room)partial=true
      report.items.push(...rows.slice(0,room))
    }
    for(const entry of eligible){
      if(!Number.isSafeInteger(entry.size)||entry.size>240000||entry.size<0||entry.path.length>230||!/^[0-9a-f]{40,64}$/.test(entry.sha)){skipped++;continue}
      const key=JSON.stringify([scope,repo.id,repo.name,entry.path,entry.sha])
      const prior=scope&&cache.get(key)
      if(prior&&prior.until>Date.now()){append(prior.rows);reused++;continue}
      if(queue.length>=180||bytes+entry.size>4000000){skipped++;continue}
      queue.push({key,entry})
      bytes+=entry.size
    }
    async function read({key,entry}){
      try{
        const blob=await client.api(root+'/git/blobs/'+entry.sha,token)
        if(blob.encoding!=='base64'||typeof blob.content!=='string'||blob.content.length>350000)throw Error()
        const raw=Buffer.from(blob.content,'base64')
        if(raw.length!==entry.size||raw.includes(0))throw Error()
        const rows=await analyzeFile(repo.name,entry.path,raw.toString('utf8'))
        if(scope){
          if(cache.size>=1800)cache.delete(cache.keys().next().value)
          cache.set(key,{rows,until:Date.now()+1800000})
        }
        return rows
      }catch{return null}
    }
    for(let i=0;i<queue.length;i+=3){
      if(Date.now()>deadline){partial=true;break}
      for(const rows of await Promise.all(queue.slice(i,i+3).map(read))){
        if(rows)append(rows);else skipped++
      }
    }
    partial||=skipped>0
    finish(partial?'partial':checked?'ok':'skip',checked+' of '+eligible.length+' eligible source files checked · '+reused+' unchanged · '+(eligible.length-checked)+' skipped.'+
      (data.truncated?' GitHub truncated the tree.':'')+(partial?' Limited review. Re-run to resume cached batches.':'')+(!eligible.length?' No supported files.':''))
  }catch{finish('error','Source review incomplete. Verify Contents read access and GitHub availability.')}
}
