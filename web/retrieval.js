import net from './topics.js'
const ids=new Map(net.vocab.map((word,i)=>[word,i]))
const tokens=text=>text.replace(/([a-z])([A-Z])/g,'$1 $2').toLowerCase().match(/[a-z0-9]+/g)||[]
const cache=new WeakMap()

// Domain-specific 16-dimensional embeddings. Unseen terms stay in the lexical channel.
export function encode(text){
  const vector=new Float32Array(net.output.length)
  let count=0
  for(const word of new Set(tokens(text))){
    const row=net.hidden[ids.get(word)]
    if(!row)continue
    count++
    for(let j=0;j<vector.length;j++)vector[j]+=row[j]
  }
  if(!count)return null
  const hidden=vector.map(Math.tanh)
  const length=Math.hypot(...hidden)||1
  return hidden.map(x=>x/length)
}
function embedded(doc){
  const key=doc.item||doc
  const prior=cache.get(key)
  if(prior?.text===doc.text)return prior.vector
  const vector=encode((doc.item?.kind||'')+' '+doc.text)
  cache.set(key,{text:doc.text,vector})
  return vector
}
function similarity(a,b){
  if(!a||!b)return 0
  return a.reduce((v,x,j)=>v+x*b[j],0)
}
export function rerank(query,docs,ranked){
  const q=encode(query)
  const terms=new Set(tokens(query).filter(t=>t.length>=3))
  const score=new Map(ranked.map((d,i)=>[d,1/(i+2)]))
  for(const d of docs){
    const sim=similarity(q,embedded(d))
    const title=new Set(tokens(d.item?.title||d.title||''))
    let exact=0
    for(const term of terms)if(title.has(term))exact++
    if(!score.has(d)&&sim<0.76&&!exact)continue
    const value=(score.get(d)||0)+Math.max(0,sim)*0.19+Math.min(3,exact)*0.11
    score.set(d,value*(d.item?.stale?0.45:1))
  }
  return [...score.keys()].sort((a,b)=>score.get(b)-score.get(a))
}
