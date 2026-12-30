import {demo} from '../web/demo.js'
import {answer,chunks} from '../web/agent.js'
// Hand-authored smoke cases. The suite is visible during development. This is a regression
// test for source selection on synthetic data, not a measure of open-world accuracy.
const checks=[
 ['What should I address first?','dependency'],
 ['Can guests break any rules?','access'],
 ['Which user can break rules?','access'],
 ['What permissions did a guest have?','access'],
 ['Any unintended access?','access'],
 ['Which role tests failed?','access'],
 ['What should I review on studio-web?','build'],
 ['Which job failed in CI?','build'],
 ['What is wrong with my build?','build'],
 ['Any changes needed in branch protection?','branch'],
 ['Is main protected?','branch'],
 ['Do we need to upgrade orbit-parser?','dependency'],
 ['Is there a patch for batch-utils?','dependency'],
 ['Which package needs attention?','dependency'],
 ['What did the scanner flag?','code'],
 ['What is wrong with the logs?','code'],
 ['Do we have any reported bugs?','bug'],
 ['Why is the profile lost on refresh?','bug'],
 ['What did the incident playbook say about retention?','note'],
 ['Who won the tennis match yesterday?','unknown'],
 ['How many high findings?','count'],
 ['Were any checks skipped?','coverage']
]
const notes=chunks('Incident notes','The incident playbook limits retention to seven days.')
let hits=0
for(const [q,expected] of checks){
  const r=await answer(q,demo(),{notes}),ref=r.refs[0]
  const actual=ref?.item?.kind||ref?.type||r.mode
  if(actual===expected) hits++
  else console.log('FAIL',q,'expected',expected,'got',actual)
}
console.log(`Source selection: ${hits}/${checks.length} smoke cases.`)
if(hits!==checks.length)process.exitCode=1
