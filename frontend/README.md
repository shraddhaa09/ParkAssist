# ParkAssist frontend

The React and TypeScript app serves the facility sign-in page, staff consoles, admin dashboard and [public availability page](https://parkassist-ijah.netlify.app/find-parking). It supports English, Hindi and Marathi.

## Run locally

Start the [Spring Boot backend](../backend/README.md) on port 8080. From the repository root, use Node.js 22.12 or newer in the 22.x line.

```sh
cd frontend
npm ci
npm run dev
```

Open the URL printed by Vite, usually `http://localhost:5173`. Leave `VITE_API_URL` empty to use the local development proxy.

## Configure the public demo

For local testing, copy [`.env.example`](.env.example) to `.env.local` if you do not already have one. Use isolated test accounts. Keep the file out of Git. In Netlify, enter build values under **Manage → Keys and secrets** for the intended deployment context.

| Key | What to supply |
|---|---|
| `VITE_API_URL` | Deployed API origin without a trailing slash, or empty for the local proxy |
| `VITE_ENABLE_DEMO_LOGIN` | Exactly `true` to enable **Explore ParkAssist** |
| `VITE_DEMO_ADMIN_PASSWORD` | Password for `demo_admin` |
| `VITE_DEMO_ENTRY_PASSWORD` | Password for `demo_entry` |
| `VITE_DEMO_EXIT_PASSWORD` | Password for `demo_exit` |

Each role uses its own value. A missing or whitespace-only password hides that button. With no configured roles, the public section stays hidden. The local development presets are separate.

**Treat every password used for autofill as public.** Anyone who loads the enabled build can read it. Never use a platform owner, private operator or database password. Assigning a frontend value leaves the stored password unchanged.

Restart the dev server after changing local values. Rebuild and publish after changing Netlify values. To stop access on the server, follow the [deployment guide](../Docs/deployment-guide.md).

## Check the sign-in flow

1. Choose **Entry Staff**. Both fields should fill without a login request. Switch to **Exit Staff** and check that both fields change.
2. Edit the preset username. The form should clear its autofilled password. Try manual sign-in with a local test user.
3. Choose a role again and select **Sign In**. The normal login request handles any CAPTCHA or MFA challenge. The public buttons disappear during MFA.
4. Check each role in all three languages. Verify that a missing password hides only that role.

## Test and build

Run these commands from `frontend/`.

```sh
npm test
npm run lint
npm run build
```

[Preset tests](src/config/demoConfig.test.ts) cover configuration. [Login page tests](src/pages/auth/LoginPage.test.tsx) exercise form behaviour. Vite writes the production build to `dist/`.

Before publishing, use dummy values to check both enabled and disabled builds. Confirm that the disabled build omits the dummy passwords and that development presets are absent from the production UI.

## Server readiness and wake-up

On the login pages, `backendHealthService` (`src/services/backendHealthService.ts`) issues a demand-driven `GET /health` check on load (with no auth headers or credentials) and retries with bounded exponential backoff + jitter (10s per-request timeout, 5s initial delay up to 25s max, 14 attempts / 240s budget) while a sleeping backend starts.

- Retries pause automatically when the browser is offline or the tab is hidden, and stop immediately once `{ status: "UP" }` is received.
- Demo role selection and credential typing remain available during startup; **Sign In** is enabled as soon as the server is ready (or if `/health` is unavailable after budget exhaustion, so a health endpoint issue never permanently blocks login).

## Troubleshooting

| Symptom | Check |
|---|---|
| Buttons missing | Verify the flag, the role values, the deployment context and the last published build. |
| Manual login works but the preset is stale | Check the role’s **Live app (Production)** value. Rebuild on Netlify, confirm the new deploy is live and try in a private window. |
| Sign-in returns 401 | Confirm that the role's value matches its current account password. |
| `DEMO_LOGIN_DISABLED` | Check the server setting with the operator. |
| HTTP 429 | Wait for the interval in `Retry-After` before trying again. |
