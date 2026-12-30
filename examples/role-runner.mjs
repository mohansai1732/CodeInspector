// Local demonstration of the JSON contract. Substitute calls to your own test fixtures.
const cases=[
  ['Viewer','read team settings','allow'],
  ['Viewer','change the workspace name','deny'],
  ['Owner','change the workspace name','allow']
]
function exampleDecision(role,action) {
  return role==='Owner'||action==='read team settings'?'allow':'deny'
}
const tests=cases.map(([role,action,expected])=>({role,action,expected,actual:exampleDecision(role,action)}))
console.log(JSON.stringify({repo:'sample/orbit-api',at:new Date().toISOString(),tests},null,2))
