"""Train a small domain-specific semantic encoder. No repository data needed."""
import json, re
from pathlib import Path
import numpy as np

examples = {
 'dependency':'package upgrade|library update|npm install outdated|advisory patch|dependency dependencies dependabot|third party libraries|obsolete module version|vulnerable packages|dependency alert',
 'build':'ci pipeline failed|github actions job|workflow failure|red pipeline|build broken|continuous integration|runner failure|build server',
 'branch':'branch rules|main protection|protected branch|merge policy|pull request approval|require reviewers|unprotected main',
 'secret':'secret exposed|leaked credential|token leak|private key exposure|credential alert|secret scanning',
 'bug':'bug report|issue tracker|open ticket|reported defect|user complaint|regression report',
 'syntax':'syntax error|parser diagnostic|invalid json|unexpected token|malformed typescript|parse failure|compiler error',
 'runtime':'startup crash|deployment failed|render logs|blank screen|runtime exception|app stopped|launch failure|white page',
 'diagnostic':'test failure|assertion mismatch|lint error|eslint jest|unit test|failed spec|vitest failure|test diagnostics',
 'code':'scanner warning|static analysis|codeql alert|code scanning|source scan|sarif findings'
}
def terms(s):
    return re.findall('[a-z]+',s)
vocab=sorted(set(terms(' '.join(examples.values()))))
pairs=[(set(terms(s)),i) for i,row in enumerate(examples.values()) for s in row.split('|')]
X=np.array([[float(w in words) for w in vocab] for words,_ in pairs])
Y=np.eye(len(examples))[[i for _,i in pairs]]
rng=np.random.default_rng(1732)
A=rng.normal(0,.1,(len(vocab),16))
B=rng.normal(0,.1,(16,len(examples)))
for step in range(600):
    H=np.tanh(X@A)
    P=np.exp(H@B)
    D=(P/P.sum(1,keepdims=True)-Y)/len(X)
    A-=1.2*(X.T@((D@B.T)*(1-H*H))+.0003*A)
    B-=1.2*(H.T@D+.0003*B)
weights=dict(vocab=vocab,hidden=A.round(5).tolist(),output=B.round(5).tolist(),topics=list(examples))
Path(__file__).resolve().parents[1].joinpath('web/topics.js').write_text('export default '+json.dumps(weights,separators=(',',':'))+'\n')
