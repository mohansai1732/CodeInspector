import {Annotation, StateGraph, START, END} from '@langchain/langgraph'

// Keep tokens, GitHub responses and file contents outside graph state and traces.
const State=Annotation.Root({source:Annotation(), completed:Annotation()})
export async function runReview(api, name, inspectSource){
  let plan, report
  const graph=new StateGraph(State)
    .addNode('metadata',async()=>{
      plan=await api.prepareScan(name)
      return {completed:'metadata'}
    })
    .addEdge(START,'metadata')
  let previous='metadata'
  for(const stage of ['delivery','issues','alerts']){
    graph.addNode(stage,async()=>{
      await plan[stage]()
      return {completed:stage}
    }).addEdge(previous,stage)
    previous=stage
  }
  graph.addConditionalEdges('alerts',state=>state.source?'syntax':'finalize')
    .addNode('syntax',async()=>{
      await inspectSource(plan.report)
      return {completed:'syntax'}
    })
    .addEdge('syntax','finalize')
    .addNode('finalize',()=>{
      report=plan.finish()
      return {completed:'finalize'}
    })
    .addEdge('finalize',END)
  await graph.compile().invoke({source:!!inspectSource})
  return report
}
