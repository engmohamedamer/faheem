# Security

Faheem is a single-user assistant that runs on your own machine. This page says what stays local, where secrets live, and how to take access back.

## What stays local

- The server listens on `127.0.0.1` only (port 4700, dev web app on 4701). The `/live` WebSocket refuses connections whose origin is not `127.0.0.1` or `localhost`.
- API keys and tokens are read and used by the server only. The browser never receives them; `/api/status` reports only whether a Gemini key is loaded.
- Memory, tasks, reminders, pending actions and the audit log are in a local SQLite file (`~/.local/share/faheem/`).

What leaves your machine: your voice and typed text, the system prompt (including memory facts) and tool results go to Gemini Live. Gmail and Calendar requests go to Google. Reminder texts go to Telegram if you linked a bot. The read-only `development_status` tool runs local commands only.

## Where secrets are stored

| Secret | Where |
| --- | --- |
| `GEMINI_API_KEY`, `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`, `TELEGRAM_BOT_TOKEN` | Environment variables, the project's `.env`, or `~/.config/faheem/secrets.env` |
| Google refresh token | `~/.config/faheem/google-token.json`, written with mode 600 |
| Telegram chat id | `settings` table in the local database, or `TELEGRAM_CHAT_ID` |

`.env` and other `*.env` files are git-ignored; only `.env.example` (no values) is tracked. Never commit `.env`, and never paste keys into issues or logs. Keep `secrets.env` at mode 600 (`chmod 600 ~/.config/faheem/secrets.env`).

## Google access in Testing mode

Your OAuth client stays in Testing: only the test users you added can connect, Google shows an "unverified app" warning, and refresh tokens expire after 7 days. Faheem asks for `calendar.events`, `calendar.readonly`, `gmail.readonly`, `gmail.compose`, `openid` and `email`. It has no scope to delete mail.

## The approval gate

Sending email and creating, moving or cancelling events run only after you tap approve or say yes yourself after the proposal. The server checks your transcribed speech; the model cannot approve on its own. Each action runs at most once and is logged in the `audit` table. `FAHEEM_SAFE_RECIPIENTS` can limit sending to a fixed list of addresses. See `server/approvals.ts`.

Speech recognition can mishear. Read the approval sheet before you say yes.

## Revoking access

- Google: press «افصل» in the page's settings to delete the local token. Then remove the app from your Google account at https://myaccount.google.com/permissions (Third-party apps & services) so the refresh token stops working on Google's side. To shut the client down completely, delete the OAuth client in your Cloud project.
- Telegram: in @BotFather, send `/revoke` and pick the bot to replace its token (the old one stops working), or `/deletebot` to remove the bot. Update or remove `TELEGRAM_BOT_TOKEN`.
- Gemini: delete or rotate the key in Google AI Studio.

If a key was ever committed, rotate it; removing it from a later commit does not remove it from Git history.

## Reporting a problem

Please report security issues privately to the repository owner rather than in a public issue.
