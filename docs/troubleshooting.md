# Troubleshooting

These are problems that came up while building Faheem, with what fixed them.

## The page says the Gemini key is missing

The server did not find `GEMINI_API_KEY`. Put it in `.env` in the project root or in `~/.config/faheem/secrets.env`, then restart. An empty `GEMINI_API_KEY=` line counts as not set. An environment variable with the same name wins over both files.

## The server prints "ExperimentalWarning: SQLite is an experimental feature"

Node 22 prints this once at start because Faheem uses the built-in `node:sqlite` module. It is harmless. `npm install` may also warn that `node-domexception` is deprecated; that comes from a dependency of the Gemini client and is harmless too.

## Gemini Live returns HTTP 404, or Live models are missing from the model list

The Live models are served on API version `v1beta`. A client that does not set it gets 404 on connect, and the model list does not show the Live models. Faheem sets it in `server/live/session.ts` (`httpOptions: { apiVersion: 'v1beta' }`). Keep it if you change the client code.

## The conversation stops after the first answer

Seen in the first prototype (Python SDK): `session.receive()` ends after each `turn_complete`, so a single loop over it stops after one turn. Call it again in an outer loop. The Node client in this repository uses event callbacks and does not have this problem.

## Faheem cuts off his own replies

The Live session expects a continuous audio stream, the way a real microphone sends it. When the client sends audio only while you talk, replies get cut. The page keeps streaming silence between sentences and while muted (`web/src/audio/engine.ts`). If you write your own client, do the same.

## The first typed message after pressing start gets no answer

Text sent before the Live session reports setup complete was dropped. The server now queues typed text and notices until the session is ready and sends them in order (`LiveBridge` in `server/live/session.ts`). If you still see it, set `FAHEEM_DEBUG=1` and look for `queued until setup` in the server log.

## Test data shows up when using a real account

Test mode and real mode used to share one database, so seeded tasks and memories from test mode reached the real briefing. Test mode now uses its own `faheem-test.sqlite` (`server/db.ts`). If you ran an older version in test mode, delete leftover test entries from the memory panel in the page, or delete `~/.local/share/faheem/faheem.sqlite` to start fresh (this also deletes your real memory, tasks and reminders).

## «اربط Google» reloads the page in dev mode

Fixed: the dev server now forwards `/auth` to the server on 4700. After Google signs you in, it returns to port 4700. Without a `dist/` build that port shows a short text page; the connection is saved, so go back to http://127.0.0.1:4701 and reload. See [setup-google.md](setup-google.md).

## Google: "Google hasn't verified this app", or the token stops working after a week

Both are normal for your own OAuth client in Testing mode. Continue past the warning with a test user account. Testing-mode refresh tokens expire after 7 days; connect again from the page. Details in [setup-google.md](setup-google.md).

## Telegram: `ETIMEDOUT` when sending a reminder

On some networks `api.telegram.org` is unreachable over IPv6, and IPv4 needs more than Node's default 250 ms per address attempt. The server raises the window to 2 seconds (`net.setDefaultAutoSelectFamilyAttemptTimeout(2000)` in `server/main.ts`) and retries a failed reminder send 3 times, 30 seconds apart. If it still fails, check that `curl https://api.telegram.org` works from the same machine.

## Telegram link says no /start was found

Open your bot in Telegram, press Start (or send `/start`), then press «اربط Telegram» again. If the bot has a webhook set, `getUpdates` fails with a Conflict error; remove the webhook first (`deleteWebhook`).

## YallaFlow console: the New project wizard stops at step 2 of 7

Applies to creating a project like this one in the YallaFlow console. Choosing «مشروع فارغ» (empty project) with the free-text stack field left blank sends an empty stack, and the wizard stops with "project origin stack must list technologies". Choose «شيء آخر» (other) and type the stack.

## `development_status` fails

It needs the `yallaflow` CLI on your PATH and a YallaFlow project at `FAHEEM_YALLAFLOW_PROJECT` (default: this repository). Everything else works without it.

## Logs

`FAHEEM_DEBUG=1 npm run dev` prints Live session events, tool calls and their results to the server console.
