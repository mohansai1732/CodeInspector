import {RunnableLambda} from '@langchain/core/runnables'

export function runChain(search,compose){
  return RunnableLambda.from(search).pipe(RunnableLambda.from(compose)).invoke('question')
}
