import {existsSync} from 'node:fs'
import {writeFile,copyFile} from 'node:fs/promises'
// Render already built these assets in posttest. Keep cold starts lightweight.
if(process.env.RENDER==='true' && process.env.npm_lifecycle_event==='prestart' &&
   ['web/chain-runtime.js','web/portal.js','web/jakarta.woff2'].every(file=>existsSync(file))){
  console.log('Reusing frontend build.')
  process.exit(0)
}
const {build}=await import('vite')
const [bundle]=await build({
  configFile:false,envFile:false,publicDir:false,
  define:{'process.env.NODE_ENV':'"production"'},
  build:{write:false,target:'es2022',lib:{entry:'frontend/portal.jsx',formats:['es']},minify:'esbuild'}
})
await writeFile('web/portal.js',bundle.output[0].code)
await copyFile('node_modules/@fontsource-variable/plus-jakarta-sans/files/plus-jakarta-sans-latin-wght-normal.woff2','web/jakarta.woff2')
const [runtime]=await build({
  configFile:false,envFile:false,publicDir:false,
  define:{'process.env.NODE_ENV':'"production"'},
  build:{write:false,target:'es2022',lib:{entry:'frontend/chain-runtime.js',formats:['es']},
    minify:'esbuild',rollupOptions:{output:{inlineDynamicImports:true}}}
})
await writeFile('web/chain-runtime.js',runtime.output[0].code)
