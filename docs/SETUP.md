# Set up CodeInspector on Render

[Open CodeInspector](https://codeinspector-7za3.onrender.com) · [Render environment](https://dashboard.render.com/web/srv-dcqdg49ksfps738r9130/env) · [All environment options](../.env.example)

You can try the demo without an account or AI key. To enable private workspaces and critical email, complete steps 1–4 once as the service owner. Regular users only follow step 5. Keep all secrets in Render or your own ignored `.env`. Never paste a key into chat, an issue, a screenshot or the repository.

## 1. Set up Firebase login and storage

1. Open the [Firebase console](https://console.firebase.google.com/). Create a dedicated project on Spark. Analytics is optional. Leave billing disabled for this demo.
2. In **Project overview** add a **Web** app using the **</>** icon. Hosting is unnecessary. The config snippet has three values you need. Copy `projectId` to `FIREBASE_PROJECT_ID`, `apiKey` to `FIREBASE_API_KEY` and `authDomain` to `FIREBASE_AUTH_DOMAIN`. Use the default `.firebaseapp.com` domain. This web API key is separate from Gemini.
3. Open **Build → Authentication → Get started → Sign-in method**. Enable **Email/Password** and save. In **Settings → Authorized domains**, add `codeinspector-7za3.onrender.com` with no scheme or path. Firebase handles passwords, verification messages and password resets.
4. In **Firestore Database** create a Standard database, ID `(default)`, near your users and service. Choose **Production mode**. In **Rules**, check that direct client reads and writes are denied. The [rules file](../firestore.rules) is for a dedicated database only. Publish it in the console if necessary. A Git push does not publish Firebase rules. The backend uses the Admin SDK.
5. In **Project settings → Service accounts → Firebase Admin SDK**, choose **Generate new private key**. Keep the downloaded JSON private. Use it for the secret file `firebase-admin.json` in step 4. Use the same project as the web app.

Optional social sign-in can wait. For Google, enable Google in Firebase, set the support email and set `ENABLE_GOOGLE_LOGIN=true`. For GitHub **login**, register a [separate OAuth App](https://github.com/settings/applications/new) using the exact callback shown by the Firebase GitHub provider, usually `https://PROJECT_ID.firebaseapp.com/__/auth/handler`. Enter that OAuth App's ID and secret **in Firebase**, enable the provider and set `ENABLE_GITHUB_LOGIN=true`. Users need an email address. Verification is required only for mail delivery. The repository connection below is separate and works with email/password login.

## 2. Create the GitHub App for repository access

1. Open [New GitHub App](https://github.com/settings/apps/new). Choose a unique name such as `CodeInspector-MohanSai1732` if available.
2. Use these values for the existing Render deployment.

| GitHub field | Value |
| --- | --- |
| Homepage URL | `https://codeinspector-7za3.onrender.com` |
| Callback URL | `https://codeinspector-7za3.onrender.com/api/github/callback` |
| Request user authorization during installation | Off. The user authorizes through **Connect GitHub** after installation. |
| Setup URL and device flow | Leave blank or disabled |
| Webhook | Active, SSL verification enabled |
| Webhook URL | `https://codeinspector-7za3.onrender.com/api/github/webhook` |
| Webhook secret | Generate a random string privately. Save the identical string as `GITHUB_WEBHOOK_SECRET` on Render. |

Run this once in a private terminal to generate the webhook secret.

```sh
node -e "console.log(require('node:crypto').randomBytes(32).toString('hex'))"
```

3. Under **Repository permissions** select **Read-only** for Actions, Checks, Contents, Issues, Dependabot alerts, Code scanning alerts and Secret scanning alerts. Metadata is automatic. Leave write, administration, organization and account permissions off. For a smaller test, skip unavailable alert permissions. The dashboard reports gaps. Skip Contents if you disable syntax checks and accept that some branch and commit reads can be unavailable.
4. Subscribe to **Issues**, **Dependabot alert** and **Code scanning alert** where offered. For optional reviews after a push, subscribe to **Push**, save and accept any updated permissions on the installation. An initial ping may fail before Render has its secrets. Redeliver the ping from GitHub App settings after deployment.
5. Choose **Only on this account** for your own test. To accept installations by other personal accounts, choose **Any account** when ready. This release supports installations owned by the signed-in GitHub user. Organization installations are excluded.
6. Create the app. Copy the numeric **App ID** and the separate **Client ID**. **Generate a new client secret** and copy it immediately. Open the app's public page and copy just the part after `github.com/apps/` to `GITHUB_APP_SLUG`. Preserve its exact spelling.
7. Under **Private keys** generate a private key. Save its entire PEM as `github-app.pem` in Render, including the first and last lines. The PEM, client secret and webhook secret serve three different purposes.

Each user chooses repositories and authorizes GitHub in their own browser. CodeInspector checks installation ownership and obtains a short-lived repository grant when needed. Nobody needs to create a personal access token for this flow.

## 3. Choose a sender for critical email

1. Create a [Resend API key](https://resend.com/api-keys) with sending permission. Copy it to `RESEND_API_KEY`.
2. **Test with your own inbox** using `ALERT_FROM=onboarding@resend.dev`. Register in CodeInspector using the same email address as your Resend account. Resend restricts the test sender to that address.
3. **To send to other users**, add a domain you control in [Resend Domains](https://resend.com/domains), add its required DNS records and wait for verification. Use an address on that domain for `ALERT_FROM`, for example `alerts@yourdomain.example` with your real domain substituted. If you have no domain, stick to the single-inbox test. Domain registration can cost money.

## 4. Enter the values on Render

Open [CodeInspector → Environment](https://dashboard.render.com/web/srv-dcqdg49ksfps738r9130/env). Keep the existing service. Add two **Secret Files**. Use the short filenames in the left column and paste the complete original contents privately.

| Secret filename | Render path |
| --- | --- |
| `firebase-admin.json` | `/etc/secrets/firebase-admin.json` |
| `github-app.pem` | `/etc/secrets/github-app.pem` |

Under **Environment Variables** use **Add from .env** or add each pair individually. Replace every blank on the right before saving. Preserve existing settings such as `NODE_VERSION`. The test sender below works only for your own Resend email.

```dotenv
APP_URL=https://codeinspector-7za3.onrender.com
FIREBASE_PROJECT_ID=
FIREBASE_API_KEY=
FIREBASE_AUTH_DOMAIN=
FIREBASE_SERVICE_ACCOUNT_FILE=/etc/secrets/firebase-admin.json
ENABLE_GOOGLE_LOGIN=false
ENABLE_GITHUB_LOGIN=false
GITHUB_APP_ID=
GITHUB_APP_SLUG=
GITHUB_CLIENT_ID=
GITHUB_CLIENT_SECRET=
GITHUB_PRIVATE_KEY_FILE=/etc/secrets/github-app.pem
GITHUB_WEBHOOK_SECRET=
ENABLE_SYNTAX_CHECK=true
RESEND_API_KEY=
ALERT_FROM=onboarding@resend.dev
ENABLE_HOSTED_GEMINI=false
```

Select **Save, rebuild, and deploy**. The existing service uses `npm test` to install locked dependencies and run the suite on Render, `npm start` to serve the app and `/healthz` for health checks. Render supplies `PORT` and `RENDER_EXTERNAL_URL`. The latter determines the trusted origin. Leave `GH_TOKEN`, `GROK_API_KEY` and local `PORT` out of Render.

**Check configuration** after the service is live. [Health](https://codeinspector-7za3.onrender.com/healthz) should say `ok`. [Public configuration](https://codeinspector-7za3.onrender.com/api/config) should show the Firebase web identifiers, the install link, `email: true` and `webhooks: true`. These indicate settings are present. Complete step 5 to verify credentials and delivery.

**Optional Gemini** requires a separate [AI Studio API key](https://aistudio.google.com/apikey) in `GOOGLE_API_KEY` and `ENABLE_HOSTED_GEMINI=true`. Use a project with billing disabled and confirm free quota for the configured models. Hosted generation requires a signed-in account. The built-in retrieval and local explanations, GitHub reviews and mail work without this key. Local rate limits reset on restart and cannot enforce a provider's billing policy.

## 5. Sign in and test one alert

1. On [CodeInspector](https://codeinspector-7za3.onrender.com), choose **Create account** or **Sign in**. No verification step is required to use the dashboard.
2. Choose **Dashboard → Add repository** to open the dialog. If already connected, select a project in the dialog. For a missing project, choose **Add from GitHub**. Under **Repository access**, keep existing projects selected, add the missing one and click **Save**. Switch back to CodeInspector. The list refreshes automatically. Use **Refresh list** if GitHub takes a moment to update. Otherwise choose **Choose repositories on GitHub**. Pick your personal GitHub account, **Only select repositories**, and one small project that you own with Issues enabled. Return to the original CodeInspector tab.
3. For a new connection, choose **Continue after installation** and authorize the app. Return in the same browser within ten minutes. Select the project, optionally enable **Check source files** and **Review after a push**, then choose **Save & review**. To enable alerts, click your email or avatar and select **Critical email alerts**. Choose **Verify email for alerts**, open the link and then **I verified my email**. If already verified, choose **Save preferences**.
4. In your test repository create a harmless issue titled “CodeInspector mail test”. Apply both `bug` and `critical` labels. Create the second label if needed. No broken code is needed. Check your registered inbox and Resend's email log. A webhook receipt of 202 means queued in memory for processing. Check GitHub App **Advanced → Recent deliveries** if needed.
5. If the email has not arrived, choose **Review** next to the repository on the **Dashboard** while the issue is open. Repeat once to check duplicate suppression, then close the test issue. Accepted means Resend accepted the request. Check spam and delivery logs separately.
6. Review findings using **Check coverage** and **Summarize**. To stop alerts, clear the email checkbox and choose **Save preferences**. **Email or avatar → Account controls → Disconnect GitHub** removes settings, review history and mail records. To remove GitHub access entirely, [uninstall the app](https://github.com/settings/installations) too. **Delete account** requires a recent login and also deletes the Firebase login.

### Account recovery check

Use a test account with an inbox you control. Sign out and choose **Forgot password?**, enter its address, and click **Send reset link**. Open the newest Firebase email, set a new password on the hosted action page and sign in with it. Check the spam folder and the Authentication password reset template if delivery fails. The app gives the same response for an unknown address. Review alerts use a separate sender.

Click your email or avatar to change your password or email. Confirm your identity with the current password or the original sign-in provider. A new email takes effect when you follow its verification link. Sign out and back in, then opt in to critical alerts for that address.

## Limits and troubleshooting

- Only open issues labeled both `bug` and `critical`, or open critical GitHub Dependabot or code scanning findings, qualify. A label represents a report. It does not confirm the bug. Public previews, CLI runs, imports, examples and syntax errors cannot trigger critical email.
- Messages contain a link to the app, without code, issue text, credentials or project names. One review can group several findings per project. The service retains up to 3,000 recent finding identifiers and limits each account to 10 accepted messages per rolling day. Reopening a previously reported issue generally does not alert again.
- Delivery is best effort. A sleeping free service, a provider failure, overlapping events or an interrupted deploy can delay or miss a message. There is no durable job queue. Run **Save & review** to recheck still-open findings. No continuous background polling is required for signed GitHub events.
- If **Sign in** shows that account services are unavailable, check Firebase settings and secret filenames. If connecting restarts, check the callback, personal installation, App ID, client secret and current deployment. A restart clears in-flight authorizations. If reads fail, confirm the PEM and accepted repository permissions. Some alert feeds depend on GitHub features being available and enabled.
- For local development copy [the template](../.env.example) to `.env`. Leave `APP_URL=http://127.0.0.1:8787`. Use a separate development GitHub App with the local callback and add the local domain in Firebase. Use local file paths for secret files. Webhooks need a publicly reachable HTTPS service, so test event delivery on Render. Run `npm ci`, `npm run doctor` and `npm start`. The doctor only checks settings and file presence.

## Official references

[Firebase email sign-in](https://firebase.google.com/docs/auth/web/password-auth) · [Firebase Admin](https://firebase.google.com/docs/admin/setup) · [Firestore rules](https://firebase.google.com/docs/firestore/security/get-started) · [GitHub App registration](https://docs.github.com/en/apps/creating-github-apps/registering-a-github-app/registering-a-github-app) · [Webhook validation](https://docs.github.com/en/webhooks/using-webhooks/validating-webhook-deliveries) · [Resend test restrictions](https://resend.com/docs/knowledge-base/403-error-resend-dev-domain) · [Render secrets](https://render.com/docs/configure-environment-variables) · [Free service limits](https://render.com/docs/free)
