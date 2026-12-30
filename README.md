# CodeInspector 2

A read-only GitHub review agent for developers who maintain several projects. It compares new and previous reports, flags permission test mismatches, and explains results with local retrieval and optional Gemini or Grok. The dashboard, command line and tests use Node.js and plain JavaScript. No runtime packages are required.

**What it can tell you** — Which recorded check failed, which alert deserves attention, which role test returned the wrong decision and which checks are missing.

**Limits** — CodeInspector reads existing reports. It does not clone or run projects, test live endpoints, change repository settings or establish that every bug has been found. A missing workflow is a coverage gap. A reported alert still needs verification.

## Start on your computer

1. Install [Node.js 22 or newer](https://nodejs.org/). Extract the entire ZIP and open the CodeInspector folder in your editor.
2. Open the hidden `.env` beside `package.json`. A blank copy ships in the ZIP. In a Git checkout, copy `.env.example` to `.env` first. Keep the file private.
3. For free use, leave all keys empty or enter a [Google AI Studio key](https://aistudio.google.com/apikey) for a free-tier project with billing disabled. A separate project makes usage easier to track. Leave `ENABLE_GROK=false`. Never paste credentials into chat or browser developer tools.
4. In that folder run the following two commands. The first checks which settings are present without printing their values or making network requests.

```sh
npm run doctor
npm start
```

5. Open [CodeInspector on this computer](http://127.0.0.1:8787/). Use **Settings → Answer engine** to confirm the selected engine. Restart the server and reload the page after changing keys. Settings report key presence. To verify both Gemini routes, run `npm run check:gemini` once in a second terminal. It requests two synthetic reviews from Google and consumes quota. It sends no real report.
6. Use **Connect GitHub** to choose projects. In demo mode, **Run check** refreshes the fictional examples. **Review all** opens a grouped review. Expand any numbered source to see the local evidence. **Check coverage** shows which results were available.

If a shell blocks the npm launcher on Windows, use `npm.cmd run doctor` and `npm.cmd start`. You can also start directly with `node server.mjs`.

## AI and cost controls

| Environment setting | How it works |
| --- | --- |
| `GOOGLE_API_KEY` | Enables automatic Gemini selection. `GEMINI_API_KEY` is also recognized. |
| `GROK_API_KEY` | Optional xAI Grok key. `XAI_API_KEY` is also recognized. A Groq key belongs to a different service. |
| `ENABLE_GROK` | Defaults to `false`. Grok 4.3 requires `true`, a key and explicit engine selection or `--ai grok`. It may incur charges. There is no automatic Grok fallback or Grok watch mode. |
| `GH_TOKEN` | Optional GitHub fine-grained read-only token used by the CLI. The browser has its own separate in-memory GitHub connection. |
| `PORT` | Defaults to 8787. Use an unused port between 1024 and 65535. |

| Mode | When it runs | Default local limit |
| --- | --- | --- |
| Gemini 3.5 Flash-Lite | Routine explanations, CI results, branch settings and issue summaries | 12 per minute, 440 per day |
| Gemini 3.8 Flash | Any critical group or high-priority credential, scanner, dependency or excess-permission finding | 4 per minute, 16 per day |
| Grok 4.3 | Explicit manual reviews only | 1 per minute, 3 per day |
| Built-in RNN, local guides and search | No key, manual local selection, unavailable provider, quota error or rejected output | No cloud request needed |

These settings are based on the provided AI Studio quota snapshot. Google's quotas apply to the whole project. Other apps using that project consume the same quota. Caps apply to one running process or warm server instance and reset on restart. They cannot prevent charges on a paid account. Check the provider's console before enabling cloud models.

**Data boundary** — The app retrieves supporting findings on your device. Cloud reviews use a fixed task and up to ten groups of category, severity and count. Repository names, titles, file paths, credentials, raw issue text, source code, questions and notes are excluded from the model prompt. Each provider receives its own API key as authentication. Even counts may be sensitive. For confidential work, leave cloud keys blank or select a local engine before connecting. An enabled Gemini connection can generate one review for new or changed results. Uncheck the option in the project picker to disable automatic reviews.

The local file affects the downloaded app only. Hosted copies require independent server-side secrets. Never place `.env` in a web directory, upload it in a report or include a filled copy in a ZIP.

## Review your GitHub projects

Enter a username, `owner/repo` or GitHub repository URL. The picker lists up to 300 recent accessible repositories, excluding archived projects. Select 1–12 projects per review.

| Source | Evidence |
| --- | --- |
| Public GitHub | Default branch protection flag, GitHub Actions runs, failed commit checks and open issues labeled `bug` |
| Authorized GitHub | Existing Dependabot, code scanning and secret scanning alerts where available. Requests hidden secret values. |
| Test or lint JSON | Failed Jest or Vitest assertions, failed suites, ESLint errors and warnings |
| SARIF 2.1.0 | Existing tool results with rule IDs and local file references when supplied |
| Role tests | Expected and observed allow or deny decisions for each role and action |
| Notes | Local text or Markdown passages used for retrieval, with expandable citations |

For private data or existing security alerts, use a short-lived [fine-grained token](https://github.com/settings/personal-access-tokens/new) restricted to the selected repositories. Grant only the read permissions needed for your checks, such as Actions, Contents, Issues, Checks where available, Dependabot alerts, Code scanning alerts and Secret scanning alerts. Feature and token support vary. Open **Include security alerts or private repositories** in a trusted copy of the dashboard. Enter the GitHub token there only. The tab sends it directly to GitHub. Reload or choose **Settings → Disconnect & clear** to drop the session. Revoke unused credentials in GitHub.

## Try the demo

1. In **Demo data**, ask “What should I fix first?” and “Can guests break any rules?” Expand the citations.
2. Add `examples/policy.md` through **Ask agent → Add notes**. Ask “What is the Marigold retention window?” This demonstrates local retrieval.
3. Use **Import data → ESLint, Jest, Vitest or SARIF** and open `examples/tests.json`. One sample failure should appear. Import `examples/review.sarif` for the same project to see a separate scanner result. In demo mode the first file starts a new local workspace.
4. To try the role comparison in demo mode, reload and open **Repositories → Role tests** for orbit-api. Import `examples/role-tests.json` or enter your own observed decisions. See `examples/role-runner.mjs` for a small local example.
5. Use **Export report** before reloading. The file can contain project names, issue titles and alert references. Keep it private. Notes, tokens, chat and local review flags stay out of the export.

Test and lint files replace earlier test and lint results for that project. SARIF and role imports each have separate slots. Import fresh results after changing the project. Use the underlying tools for full logs and suppressed results.

## Terminal and notifications

```sh
node cli.mjs --demo --ask "What should I fix first?"
node cli.mjs --diagnostics examples/tests.json --project local/shop --ai gemini
node cli.mjs --diagnostics examples/lint.json
node cli.mjs --diagnostics examples/review.sarif
node cli.mjs owner/repo --public --out review.private.json
node cli.mjs --input review.private.json --ask "Which checks were skipped?"
node cli.mjs owner/repo --watch --ai gemini
```

Replace `owner/repo` with a project you maintain. Separate multiple names with spaces. Use `--public` to ignore `GH_TOKEN`. Choose a new name for each export. Watch mode can refresh its own output file. The `--gate` option prints counts only and skips model calls.

- **In the browser**, the first review fills the inbox. Enable desktop alerts in Settings. Rechecks require an open, active tab. A suspended browser, open dialog or denied notification permission may delay alerts.
- **On your computer**, `--watch` runs until Ctrl+C. It attempts count-only desktop alerts on Windows, macOS or Linux with `notify-send`. The computer and process must remain on.
- **Scheduled runs** are optional. The sample in `examples/daily-review.yml` is inactive. See [scheduled checks](docs/DESIGN.md#scheduled-checks) for setup, permissions and billing considerations.

## Development

```sh
npm test
npm run evaluate
npm run build
```

`npm run dev` serves a credential-free preview of the built dashboard. Use `npm start` for real provider access. The optional local Ollama mode expects `qwen2.5:1.5b` on loopback port 11434. The optional browser model requires device support. Both modes may need a download.

See [design and research](docs/DESIGN.md) for the data flow, validation, scaling limits and source links. The cloud provider layer lives in `lib/ai.mjs`. The GitHub adapter, local retrieval, diagnostics and web app live in `web/`. The CLI shares those modules. `model/train.py` reproduces the bundled recurrent model with Python and NumPy.

## Résumé line

Built a read-only GitHub monitoring agent in Node.js with BM25 retrieval, severity-based Gemini routing, CI and security report imports, permission test comparisons, deduplicated notifications and a local fallback.

## Render public demo

Deploy the repository using `render.yaml` (free Node web service), or configure build `npm test`, start `npm start`, health check `/healthz`. Render provides `PORT` and `RENDER_EXTERNAL_URL`. Public demo mode intentionally disables shared cloud API keys and local Ollama access; local mode retains Gemini/Grok support. Do not add shared provider keys to a public demo without authentication and per-user quotas. For local use copy `.env.example` to `.env` and enter keys there. Older Branchwatch JSON reports remain importable.
