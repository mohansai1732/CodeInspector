# CodeInspector

**An Agentic AI and RAG-powered software analysis platform.**

[Live dashboard](https://codeinspector-7za3.onrender.com) · [Firebase, GitHub App, email and Render setup](docs/SETUP.md) · [Environment template](.env.example) · [Design and evaluation](docs/DESIGN.md)

CodeInspector collects existing GitHub alerts and CI results, parses supported source files, and answers questions with links to evidence. Sign in to monitor selected personal repositories and receive email at your verified address. The demo, local retrieval and explanations work without a paid model.

## Try it

- **Demo** — Open the [sample dashboard](https://codeinspector-7za3.onrender.com/#demo). Ask “What should I fix first?” and expand the sources. **Check coverage** shows what could be read.
- **Public projects** — Choose [Review a public repository](https://codeinspector-7za3.onrender.com/#public) for a temporary review in the current tab. A GitHub username or repository URL is enough for public results.
- **Personal dashboard** — After [owner configuration](docs/SETUP.md), sign in and click **Add repository**. The picker opens over the dashboard. For the first connection, click **Choose repositories on GitHub**, grant access and return to **Continue after installation**. Select up to 12 repositories. Configure source checks and push reviews for the selection. **Save selection** updates the list. **Save & review** also displays findings below it. Find past summaries in **Review history** and click your email or avatar to enable critical email alerts. Only alerts require a verified email.
- **More repositories** — In **Add repository**, choose **Add from GitHub** to grant access. Keep existing selections, select additional projects and click **Save** on GitHub. Return to the picker and check the new projects you want to monitor. For a temporary check without changing access, choose **Review a public repository once**.

## Open an existing review

Choose **Review** on the dashboard to see one project. **Back to dashboard** restores the list. Reopening a project in this tab reuses the last scan for up to 30 minutes. **Review all** reuses available scans and checks the other projects. **Run again** and **Save & review** request fresh checks. Closing or reloading the tab clears detailed reports. Historical counts are summaries and cannot restore old findings.

Click your email or avatar for **Change password** and **Change email**. Confirm the new address using the link in its inbox, sign in again and enable alerts for that address if needed. Use **Forgot password?** on the sign-in screen to request a reset link.

## Improve review coverage

Open a connected project and choose **View setup**. In a combined review, select a repository in the dialog. Each link opens that repository’s GitHub settings in a new tab. GitHub Issues, Dependabot alerts, code scanning, secret scanning and Actions are optional. Check the instructions for any source that needs attention. Click **Run again** in the dialog after saving a change to refresh only the selected repository.

The checklist uses the last review. **Readable** means GitHub answered a request, even for an empty list. **Off** requires explicit evidence. **Check access** can indicate permissions or feature availability. **Partial** and **Try later** can indicate incomplete results or a temporary failure. Opening the checklist does not change settings or make extra GitHub requests.

## Test a deployment log

Open [Review a log](https://codeinspector-7za3.onrender.com/#logs) without signing in, or choose **Add logs** on an existing review. Paste the following example, select **Import** and ask “How many npm vulnerabilities were reported?”

```text
16 vulnerabilities (2 moderate, 12 high, 2 critical)
```

This creates one group with a breakdown of all 16 reported results. The line alone gives no package names, versions or proof of runtime impact. Import an existing npm audit v2 JSON report for the package details it contains. Each project keeps one current log, one diagnostic report (npm, ESLint or test results) and one SARIF report. Remove secrets before importing. Raw logs stay in the browser.

To inspect a local source folder and a recorded build together, run the following after installing dependencies. Import the JSON from **Import data → CodeInspector report** in the demo or another dashboard. The command reads files and never invokes the target project's scripts.

```sh
node scripts/inspect.mjs ./path/to/project --name owner/project --log ./build.log > review.private.json
```

## What counts as critical

An **open** GitHub issue with both `bug` and `critical` labels, or an open **Critical** Dependabot or code scanning alert, can trigger an opt-in email. CodeInspector checks live evidence again when it receives a signed event. Manual account reviews also check for missed alerts. Imported reports, demo findings and unauthenticated reviews cannot send email. The email omits project details and links back to the app. Free hosting can sleep, so delivery is best effort.

Opt-in source checks parse JS, JSX, TS, TSX, JSON, Python, Java and C++ without executing the repository. JavaScript and TypeScript checks include Vite startup guards, duplicate JSX props, unreachable statements and selected type and arithmetic mistakes. The dashboard uses existing CI outcomes, runtime logs, tests and GitHub alerts for additional evidence. A syntax pass, a missing workflow or an empty alert feed cannot establish that a project is secure or bug-free.

## Run locally

Install [Node.js 22.16+ or 24](https://nodejs.org/). In a new checkout run the following commands. Skip the copy if you already have a private `.env`.

```sh
npm ci
cp .env.example .env
npm run doctor
npm start
```

Open [the local dashboard](http://127.0.0.1:8787/). Windows PowerShell users can use `Copy-Item .env.example .env`. The doctor checks presence without printing secrets or contacting providers. Restart after changes. Keep credentials out of Git and web directories. Leave cloud keys blank for local explanations. Use the [Render-specific block](docs/SETUP.md#4-enter-the-values-on-render) for the hosted service.

## Technology

React and Vite provide the dashboard, sign-in form and repository dialog. The report dashboard uses JavaScript modules. Node.js serves the dashboard and APIs. Firebase Authentication verifies users and Firebase Admin stores account preferences and 25 recent review summaries in Firestore. GitHub App installation tokens authorize repository reads. Acorn, the TypeScript compiler API, JSON.parse and Lezer parse supported source files. Resend delivers mail over HTTPS. Local hybrid retrieval combines BM25 with cosine similarity over hand-defined topics to retrieve notes, findings and review guidance for the answer engine.

## AI and cost controls

| Environment setting | How it works |
| --- | --- |
| `GOOGLE_API_KEY` | Enables local Gemini selection. Render also requires ENABLE_HOSTED_GEMINI=true and a signed-in account. `GEMINI_API_KEY` is also recognized. |
| `GROK_API_KEY` | Optional local xAI Grok key. `XAI_API_KEY` is also recognized. A Groq key belongs to a different service. |
| `ENABLE_GROK` | Defaults to `false`. Grok 4.3 requires `true`, a key and `--ai grok` in the CLI. It may incur charges. There is no automatic Grok fallback or Grok watch mode. |
| `GH_TOKEN` | Optional GitHub fine-grained read-only token used by the CLI. The browser has its own separate in-memory GitHub connection. |
| `PORT` | Defaults to 8787. Use an unused port between 1024 and 65535. |

| Mode | When it runs | Default local limit |
| --- | --- | --- |
| Gemini 3.5 Flash-Lite | Routine explanations, CI results, branch settings and issue summaries | 12 per minute, 440 per day |
| Gemini 3.8 Flash | Any critical group or high-priority credential, scanner or dependency finding | 4 per minute, 16 per day |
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
| Notes | Local text or Markdown passages used for retrieval, with expandable citations |

For a temporary review on a trusted local copy, you can also use a short-lived [fine-grained token](https://github.com/settings/personal-access-tokens/new) restricted to the selected repositories. Grant only the read permissions needed for your checks, such as Actions, Contents, Issues, Checks where available, Dependabot alerts, Code scanning alerts and Secret scanning alerts. Feature and token support vary. Open **Include security alerts or private repositories** in a trusted copy of the dashboard. Enter the GitHub token there only. The tab sends it directly to GitHub. Reload or choose **Settings → Disconnect & clear** to drop the session. Revoke unused credentials in GitHub.

## Try the demo

1. In the sample dashboard, ask “What should I fix first?” and “Which job failed?” Expand the citations.
2. Add `examples/policy.md` through **Ask agent → Add notes**. Ask “What is the Marigold retention window?” This demonstrates local retrieval.
3. Use **Add logs** and open `examples/tests.json`. One sample failure should appear. Import `examples/review.sarif` for the same project to see a separate scanner result. In demo mode the first file starts a new local workspace.
4. Use **Export report** before reloading. The file can contain project names, issue titles and alert references. Keep it private. Notes, tokens, chat and local review flags stay out of the export.

Test and lint files replace earlier test and lint results for that project. SARIF has its own slot. Import fresh results after changing the project. Use the underlying tools for full logs and suppressed results.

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

`npm run dev` serves a credential-free preview of the built dashboard. Use `npm start` for real provider access. The hosted settings show review controls. Provider setup stays in the server configuration.

See [design and research](docs/DESIGN.md) for the data flow, validation, scaling limits and source links. The cloud provider layer lives in `lib/ai.mjs`. The GitHub adapter, local retrieval, diagnostics and web app live in `web/`. The CLI shares those modules. `model/train.py` reproduces the bundled recurrent model with Python and NumPy.

Run `npm run verify` to run the tests, retrieval evaluation and worker build together. The account tests simulate external providers and include a local HTTP integration test. The [live checklist](docs/SETUP.md#5-sign-in-and-test-one-alert) covers OAuth, provider permissions and real email delivery with your own credentials.

## Deployment

Render runs the Node service using [render.yaml](render.yaml). The separate worker preview is for the dashboard demo and has no personal account backend. The hosted Node service opens sign-in by default and goes straight to the dashboard for active sessions. Never use a shared personal GitHub token. Hosted Grok and Ollama are disabled. See [setup and troubleshooting](docs/SETUP.md).
