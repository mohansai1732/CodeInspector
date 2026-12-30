import {build} from 'vite'
import {writeFile,copyFile} from 'node:fs/promises'
const [bundle]=await build({
  configFile:false,envFile:false,publicDir:false,
  define:{'process.env.NODE_ENV':'"production"'},
  build:{write:false,target:'es2022',lib:{entry:'frontend/portal.jsx',formats:['es']},minify:'esbuild'}
})
await writeFile('web/portal.js',bundle.output[0].code)
await copyFile('node_modules/@fontsource-variable/plus-jakarta-sans/files/plus-jakarta-sans-latin-wght-normal.woff2','web/jakarta.woff2')
