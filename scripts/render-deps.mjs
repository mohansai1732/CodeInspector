// The original service's dashboard runs npm test as its build command.
import {execFileSync} from 'node:child_process'
if(process.env.RENDER==='true'){
  execFileSync('npm',['ci','--omit=dev','--ignore-scripts','--no-audit','--no-fund'],{stdio:'inherit'})
}
