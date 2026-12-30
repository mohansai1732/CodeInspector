# Design and research notes

## Problem and build plan

A student maintaining multiple projects needs to answer three questions each day. What changed? Which result is most important? Which evidence supports the next step?

| Milestone | Decision | Acceptance check |
| --- | --- | --- |
| Collect evidence | Read GitHub REST metadata and existing alert feeds on demand | Empty, denied, missing and partial reads stay distinguishable |
| Apply policy | Compare observed and expected access decisions | Unexpected grant and denial produce distinct findings |
| Rank changes | Use stable per-repository keys, severity and time | An identical refresh creates no new alert |
| Answer questions | Retrieve relevant facts and guides, then generate a short cited answer locally | Changing a retrieved fact changes the answer without retraining |
| Deploy | Bundle the UI and a small authenticated server API. Keep the watcher separate | No secrets, project report or private hosting identity in the client |
| Extend | Import test and SARIF results, follow pages and route summaries to optional providers | Keep raw results local, bound requests and mark incomplete feeds |

## Data flow

```mermaid
flowchart TD
    A[GitHub read APIs] --> D[Normalize evidence]
    B[Role tests and reports] --> D
    D --> E{Source complete?}
    E -->|Yes| F[Rank findings]
    E -->|No| G[Label gaps and stale items]
    G --> F
    F --> H[Compare snapshots]
    H --> I[Inbox and optional notifications]
    F --> J[Retrieval index]
    K[Local notes and review guides] --> J
    L[Question] --> M[Select intent and scope]
    M --> J
    J --> N{Answer type}
    N -->|Aggregate| O[Count or coverage]
    N -->|Evidence| S{Cloud enabled?}
    S -->|No| P[Local answer]
    S -->|Yes| T[Group by category and severity]
    T --> U[Server selects model]
    U --> V{Cited response?}
    V -->|Yes| R[Cited answer]
    V -->|No| P
    N -->|No match| Q[Explain missing evidence]
    P --> R[Cited answer]
    O --> R
```

### What makes it an agent

The monitor runs a bounded loop. It chooses authorized tools, checks independent sources, retains incomplete results with a stale label, compares the current evidence to the previous cycle, sends a notification and schedules the next check. Question routing selects priority, summary, coverage, explanation or search. No text from an issue or document can grant extra tool permissions. The generator cannot issue requests or take actions.

### Evidence and priority rules

| Evidence | Rule | Limits |
| --- | --- | --- |
| Dependabot | Use GitHub's severity and exact patch metadata when available | Existing open alerts only |
| Code scanning | Use security severity, otherwise map error to High, warning to Medium and note to Low | Depends on a configured scanner |
| Credential alert | Treat an open secret scanning alert as High priority. Request hidden values and retain only its number, state and time | A maintainer must check validity and take action privately |
| Commit checks | Review the latest default-branch check runs for failures, timeouts and action-required states | A workflow and a child job can describe the same incident. Pending results count as partial |
| Local diagnostics | Failed tests get High priority. ESLint errors get Medium and warnings get Low | The original runner determines coverage. One shared test or lint report per repository |
| SARIF 2.1.0 | Existing errors get High priority, warnings Medium and other levels Low | Compact subset only. Ignores accepted suppressions, absent results and non-finding kinds. Does not resolve external references |
| Workflow | Most recent run per workflow on the default branch. Failed runs get High priority | Pending, skipped and inconclusive runs are partial. No runs gets a Low coverage reminder |
| Branch | An unprotected default branch gets Medium priority | The flag does not reveal detailed rules or application permissions |
| Issue | Open issue with the bug label gets Low priority | Reported behavior requires verification. Pull requests are excluded |
| Role test | Expected deny with observed allow gets High. Expected allow with observed deny gets Medium | Test coverage, validity and freshness depend on the supplied test suite |

Severity is a triage choice. A high-priority build failure may come from a test or infrastructure error. Matching results on a handful of roles cannot establish universal enforcement. Role evidence remains fixed across GitHub refreshes until replaced. Keys use a source, repository and stable issue number, workflow ID, branch marker or role/action pair.

The client requests 100 records per page and stops after four pages per feed or three for repository lookup. It checks the pagination origin, path and filters. A truncated window, inconsistent total or failed next page marks the result partial. A client-scoped cache holds at most 128 normalized responses and uses ETags for conditional reads. Prior results absent from incomplete responses stay visible as stale entries. A complete window can establish only that a previous item is no longer listed.

One repository usually takes five public requests or eight with authenticated alerts, plus pagination and optional account lookup. Reads run in sequence to reduce pressure on GitHub. A rate-limit response starts a cooldown. Public polling uses at least 15 minutes, increases to seven minutes per repository for three to five projects and uses 65 minutes from six projects. Authenticated polling uses 15 minutes. Large public reviews can still exhaust the shared IP allowance, especially with extra pages. Consider smaller batches. Rechecking in a browser requires an open tab.

A review supports 12 repositories. The UI shows findings in batches of 40. The inbox retains 40 entries with at most five item links each. Imported lint or test reports and SARIF reports each show up to 500 results per project, marking overflow or incomplete runs explicitly. A fresh import replaces its source. Store original reports privately to inspect omitted details.

## Retrieval and generation

1. **Question routing** uses a small multinomial Naive Bayes model trained in memory from intent examples. Repository, priority and topic filters narrow the candidate set. Explicit permission questions favor role evidence over Git branch settings.
2. **Retrieval** uses BM25 with k1 of 1.5 and b of 0.75 over finding records, source vocabulary and overlapping notes. A note chunk holds up to 660 characters with a 100-character overlap. Specific priority questions can select the highest-severity result directly.
3. **Augmentation** pairs the result with a source-specific review guide. Source buttons expose the retrieved text. Unavailable evidence produces a coverage explanation. Aggregate counts are computed programmatically.
4. **Generation** uses a tiny recurrent network with 48 hidden units and 9,072 parameters. Its inputs describe intent, source, severity and freshness. Each step predicts the next word or placeholder from those features, the previous token and recurrent state. The decoder stops at an end token. A validator checks the required slots and citations. A final copy operation inserts the repository, title, evidence and guidance verbatim.
5. **Optional free local LLM** modes pass retrieved excerpts as numbered, untrusted data. The page rejects missing or out-of-range citation numbers, links and oversized replies. Citation checks cannot establish truth. Model output is rendered as plain text with no command execution.

This is a narrow, structured form of retrieval-augmented generation. The bundled model learns a finite response language. It cannot reason about arbitrary source code. The bundled generator handles its six trained source types. Newer source types use a local review guide. Notes-only responses use direct excerpts until a supported local LLM is selected.

### Optional model routing

The server accepts a provider choice, one of four tasks and up to ten groups. Each group contains only a fixed category, one severity and an integer count. The browser or CLI keeps the map back to the actual evidence. This limits what a cloud model can say about a specific file or issue. The local references include evidence and a review guide. A report's text cannot set a URL, change the model, trigger a tool or add text to the cloud prompt. Aggregate and coverage answers stay local.

Gemini 3.5 Flash-Lite covers routine work. Gemini 3.8 Flash takes critical groups and high-priority security categories. The user can choose Grok 4.3 explicitly when both its API key and enable flag are set. An upstream failure leaves a local answer. The browser can summarize changed GitHub findings automatically with Gemini. The CLI requires an explicit model flag.

The server allows three distinct requests in flight, combines identical pending requests and caches up to 96 validated replies for ten minutes. It respects provider cooldowns with no automatic paid retry. A rolling minute limit and a Pacific calendar day limit apply per model in memory. The selected Google caps are below the supplied free-tier snapshot. The API project remains authoritative for token and request usage. Restarts, additional instances and other apps can consume additional quota.

The current design targets a personal dashboard. Before expanding to a shared service, add tenant isolation, per-account budgets backed by shared durable storage, job queues and explicit retention rules. Keep privileged credentials and reports separate per account.

### Training and validation

The training inputs cover three response styles, six source types, four priority levels and two freshness states. All 144 combinations are synthesized locally. `model/train.py` fits an Elman recurrent network with teacher forcing, backpropagation through time and Adam. Quantization uses a symmetric scale per weight matrix. The JavaScript runtime decodes greedily without dependencies.

To reproduce the model, use Python 3 with NumPy installed. Run `python3 model/train.py` from the project root and then `node --test test/*.test.mjs`. Training is optional. The supplied weights already work. The authoring environment used Node 24 and Python 3.12. Small numerical differences can alter weight values.

| Verification | Outcome and interpretation |
| --- | --- |
| Node suite | 46 passing tests including feed failures, alert redaction, import limits, provider routing, timeouts, caching, CLI export and local server controls |
| Decoder controls | 144 of 144 supported combinations passed structural checks. These combinations are included in training |
| Source selection | 22 of 22 hand-authored development cases after routing adjustments. These are regression checks for a fixed set of questions |
| Browser | Version 2 read eight public projects, imported a failed assertion, displayed a local grouped review and exported a report that the CLI could reopen |
| Scale checks | 6,000 synthetic failures across 12 projects retained in an export round trip and reduced to one summary group. 25 concurrent identical requests shared one mock call |
| Limited verification | Authenticated alert feeds, Gemini, Grok and Ollama used fixtures or simulated transports. Live model checks require user-provided keys. OS notifications, scheduled GitHub jobs and a downloaded browser LLM still need target-device testing |

A credible next evaluation would freeze the routing logic, write a separate unseen question set, collect permissioned labels from multiple repositories and report retrieval precision at one, unsupported-answer frequency and notification duplicates. Report version, hardware and measured latency alongside results.

## Privacy and operations

All dashboard state lives in the current tab. The deployed files contain only code, synthetic examples, fonts and model weights. The live adapter uses GET requests to a fixed GitHub origin, omits cookies and refuses redirects. It reads issue and workflow metadata, without fetching source files, logs or issue comments separately. Exported reports can contain sensitive project metadata. Keep exports and local credentials out of version control. Uploaded notes can contain incorrect or malicious statements. Treat them as untrusted.

The browser Content Security Policy restricts network calls to the same origin and GitHub's REST API. The private local server binds to loopback and checks Host, Origin and media type. The review API limits JSON bodies to 4 KiB. The local Ollama handler sends a bounded prompt only to loopback. Keep both services private. The Google and Grok integrations are server-only. The dashboard never receives model keys.

### Deployment

Run `npm start` for the local dashboard with `.env`. The separate `npm run dev` demo builds a read-only preview that has no provider credentials and no review POST route. Use `npm run build` to package an ESM worker in `dist/server/index.js`. The build uses an explicit list of browser assets and a server module. Its validation script checks the worker's fetch contract, sign-in handling and private-file exclusions. The downloadable source omits the private hosted project's identity.

The hosted deployment relies on the platform's private audience and trusted identity header. The platform must strip user-supplied identity headers before injecting its own. Do not expose this handler directly on the public internet. Configure provider keys separately as private runtime bindings on a supported server. Rebuilding the bundle never copies local key values. A static host can serve the contents of `web/` for a local-inference demonstration with no model API.

### Scheduled checks

To turn on the optional GitHub Actions job, put the source in a repository you control. Restrict edits to its default branch and protect the workflow file. Copy `examples/daily-review.yml` to `.github/workflows/daily-review.yml` on the default branch. Set repository variable `CODEINSPECTOR_REPOS` to a space-separated list of up to twelve `owner/repo` names and Actions secret `CODEINSPECTOR_READ_TOKEN` to a read-only fine-grained token limited to those projects. Run it manually once. Configure GitHub Actions failed-run notifications for your account.

The schedule requests 02:47 UTC, which is 08:17 in India. This job runs independently of the dashboard. It prints aggregate counts only and returns status 1 when high or critical findings exist, 2 for read errors and 0 otherwise. It is stateless and can alert on the same unresolved problem each day. It cannot read browser-only notes or manual tests. The scheduled runner does not send findings into the open tab.

GitHub can delay scheduled runs or disable them on inactive public repositories. Check runner billing before enabling. Standard public-repository runners are free under GitHub's documented terms. Private repository jobs consume quota and may incur charges. The local watcher needs no hosted runner.

## Research and references

- [GitHub check runs](https://docs.github.com/en/rest/checks/runs), [secret scanning alerts](https://docs.github.com/en/rest/secret-scanning/secret-scanning) and [SARIF](https://docs.github.com/en/code-security/concepts/code-scanning/sarif-files) informed the new evidence adapters.
- [Gemini 3.5 Flash-Lite](https://ai.google.dev/gemini-api/docs/models/gemini-3.5-flash-lite), [Gemini 3.8 Flash](https://ai.google.dev/gemini-api/docs/models/gemini-3.8-flash), [Google rate limits](https://ai.google.dev/gemini-api/docs/rate-limits) and [terms](https://ai.google.dev/gemini-api/docs/terms) informed the model selection, limits and privacy choices.
- [Grok 4.3 pricing](https://docs.grok.com/developers/models/grok-4.3) and the [Responses API quickstart](https://docs.grok.com/developers/quickstart) informed the manual opt-in integration.
- [GitHub cross-origin access](https://docs.github.com/en/rest/using-the-rest-api/using-cors-and-jsonp-to-make-cross-origin-requests) and [REST rate limits](https://docs.github.com/en/rest/using-the-rest-api/rate-limits-for-the-rest-api) informed the direct GitHub reads and polling intervals.
- [Workflow runs](https://docs.github.com/en/rest/actions/workflow-runs), [branch metadata](https://docs.github.com/en/rest/branches/branches), [Dependabot alerts](https://docs.github.com/en/rest/dependabot/alerts) and [code scanning alerts](https://docs.github.com/en/rest/code-scanning/code-scanning) define the data contracts.
- [OWASP authorization guidance](https://cheatsheetseries.owasp.org/cheatsheets/Authorization_Cheat_Sheet.html) informed the explicit expected and observed permission checks.
- [RAG stages](https://www.elastic.co/what-is/retrieval-augmented-generation), [Chrome Prompt API](https://developer.chrome.com/docs/ai/prompt-api), [Ollama chat API](https://docs.ollama.com/api/chat) and [Qwen model sizes](https://ollama.com/library/qwen2.5) informed retrieval and local inference choices.
- [Browser notifications](https://developer.mozilla.org/en-US/docs/Web/API/Notifications_API), [Actions notifications](https://docs.github.com/en/actions/concepts/workflows-and-actions/notifications-for-workflow-runs), [scheduling](https://docs.github.com/en/actions/reference/workflows-and-actions/events-that-trigger-workflows#schedule) and [runner billing](https://docs.github.com/en/billing/concepts/product-billing/github-actions) describe operational limits.
- The included DM Sans fonts are distributed with their SIL Open Font License in `web/fonts/OFL.txt`.
