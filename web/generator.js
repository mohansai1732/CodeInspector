// Greedy next-token inference for the task-specific recurrent language model.
// We copy facts only AFTER generation. GitHub titles cannot change the decoding loop.
import net from './weights.js'
const {hidden:H,vocab,groups,maxTokens}=net
const [W,U,R,O]=net.weights.map(({data,scale})=>Float32Array.from(data,v=>v*scale))
export function decode(features){
  const condition=new Float32Array(H)
  let offset=0
  for(let i=0;i<groups.length;i++){
    const ix=groups[i].indexOf(features[i])
    if(ix<0) throw new Error('Unrecognized evidence feature')
    for(let j=0;j<H;j++)condition[j]+=U[(offset+ix)*H+j]
    offset+=groups[i].length
  }
  let state=new Float32Array(H), token=0
  const result=[]
  for(let t=0;t<maxTokens;t++){
    const next=new Float32Array(H)
    for(let j=0;j<H;j++){
      let x=condition[j]+W[token*H+j]
      for(let i=0;i<H;i++) x+=state[i]*R[i*H+j]
      next[j]=Math.tanh(x)
    }
    state=next
    let best=-Infinity
    for(let j=0;j<vocab.length;j++){
      let logit=0
      for(let i=0;i<H;i++) logit+=state[i]*O[i*vocab.length+j]
      if(logit>best){best=logit;token=j}
    }
    if(token===1) return result.join(' ').replace(' | ','\n\n')
    result.push(vocab[token])
  }
  throw new Error('No stop token')
}
export function grounded(result){
  const [record,guide]=result.refs
  if(!record?.item||guide?.type!=='guide') return {...result,engine:'Local search'}
  const i=record.item
  if(!groups[1].includes(i.kind))return {...result,engine:'Local guidance'}
  const style=['prioritize','explain'].includes(result.mode)?result.mode:'search'
  const text=decode([style,i.kind,i.level,i.stale?'stale':'current'])
  const slots={title:i.title,evidence:i.evidence,repo:i.repo,advice:guide.text}
  if(!Object.keys(slots).every(k=>text.split('{'+k+'}').length===2)||!text.includes('[1]')||!text.includes('[2]')||!text.includes('('+i.level.toLowerCase()+' priority)')) throw new Error('Missing evidence')
  return {...result,engine:'Local AI · CodeInspector RNN',text:text.replace(/\{(\w+)\}/g,(_,k)=>slots[k])}
}
