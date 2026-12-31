import {RunnableLambda} from '@langchain/core/runnables'

export function runChain(search,compose,verify=value=>value){
  return RunnableLambda.from(search).withConfig({runName:'RetrieveEvidence'})
    .pipe(RunnableLambda.from(compose).withConfig({runName:'ComposeAnswer'}))
    .pipe(RunnableLambda.from(verify).withConfig({runName:'CheckReferences'}))
    .invoke('question')
}
