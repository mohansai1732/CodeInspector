import {Annotation, StateGraph, START, END} from '@langchain/langgraph'
import {RunnableLambda} from '@langchain/core/runnables'

// No raw report, model text, prompt, or credentials in graph state.
const State=Annotation.Root({pending:Annotation(),done:Annotation()})
const guidance={
  dependency_patch_available:'Confirm the fixed version against the lockfile and rerun tests.',
  dependency_alert:'Check the installed version and advisory before choosing an upgrade.',
  credential_alert:'Review privately and rotate any confirmed exposure. Never display credential values.',
  unprotected_branch:'Verify applicable repository rules before changing branch settings.',
  missing_workflow:'Missing workflow evidence leaves build status unknown.',
  scanner_alert:'Confirm the original scanner evidence at the reviewed commit.',
  workflow_failure:'Check the first failed job and earliest error for this commit.',
  failed_check:'Inspect the check conclusion and annotations for this commit.',
  test_failure:'Compare the failed assertion with expected behavior.',
  lint_failure:'Verify the rule and location in the lint report.',
  compile_failure:'Confirm the first compiler diagnostic for this revision.',
  test_or_lint_failure:'Inspect the test or lint report for the original diagnostic.',
  bug_report:'Confirm the reported behavior and add a regression test.'
}
const severity=['Critical','High','Medium','Low']
const tools={
  prioritize:rows=>[...rows].sort((a,b)=>severity.indexOf(a.severity)-severity.indexOf(b.severity)||b.count-a.count)
    .slice(0,3).map(r=>r.ref+' '+r.severity+' group, '+r.count+' reported.'),
  guidance:rows=>rows.slice(0,3).map(r=>r.ref+' '+guidance[r.category]),
  coverage:rows=>rows.filter(r=>r.category==='missing_workflow').map(r=>r.ref+' No workflow evidence.'),
  delivery:rows=>rows.filter(r=>/failure|failed_check/.test(r.category)).slice(0,3).map(r=>r.ref+' '+guidance[r.category])
}
export async function evidenceAgent(task,choose,write){
  const rows=task.groups.map((g,i)=>({...g,ref:'['+(i+1)+']'}))
  const available=Object.keys(tools).filter(name=>tools[name](rows).length)
  const facts=new Set()
  let text
  const graph=new StateGraph(State)
    .addNode('plan',async()=>{
      const plan=await choose(available)
      if(!Array.isArray(plan)||!plan.length||plan.length>2||plan.some(n=>!available.includes(n)))
        throw Error('Invalid evidence plan')
      return {pending:[...new Set(plan)]}
    })
    .addEdge(START,'plan')
    .addNode('inspect',RunnableLambda.from(({pending,done})=>{
      const [name,...rest]=pending
      for(const fact of tools[name](rows))facts.add(fact)
      return {pending:rest,done:[...done,name]}
    }))
    .addEdge('plan','inspect')
    .addConditionalEdges('inspect',({pending,done})=>{
      if(pending.length&&done.length<2)return 'inspect'
      return 'compose'
    })
    .addNode('compose',async()=>{
      if(!facts.size)throw Error('No supporting evidence')
      text=await write([...facts])
      return {}
    })
    .addEdge('compose',END)
  await graph.compile().invoke({done:[],pending:[]},{recursionLimit:6})
  return text
}
