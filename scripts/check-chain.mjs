import {readFile} from 'node:fs/promises'
import {SourceTextModule,createContext} from 'node:vm'
import assert from 'node:assert/strict'
const context=createContext({URL,URLSearchParams,TextEncoder,TextDecoder,AbortSignal,
  AbortController,crypto,ReadableStream,TransformStream,Request,Response,Headers,
  setTimeout,clearTimeout,queueMicrotask,console,performance})
const mod=new SourceTextModule(await readFile('web/chain-runtime.js','utf8'),{context})
await mod.link(spec=>{throw Error('Unbundled import '+spec)})
await mod.evaluate()
assert.equal(await mod.namespace.runChain(()=> 'coverage',mode=>mode+' ready'),'coverage ready')
