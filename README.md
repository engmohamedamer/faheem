# Faheem (فهيم)

[العربية](README.ar.md)

Faheem is a personal assistant you talk to in Egyptian Arabic, out loud and in real time. He reads your Gmail and Google Calendar, drafts replies, books and moves meetings, keeps tasks and reminders (with delivery to Telegram), and remembers what you tell him about yourself. He runs on your own machine. Voice goes through Gemini Live native audio.

Anything with a consequence (sending an email, creating, moving or cancelling an event) is only proposed. It runs after you tap approve on screen or say yes yourself.

## Features

- Live voice conversation in Egyptian Arabic. You can interrupt him mid-sentence. You can also type.
- Gmail: search, read, summarize, save a draft, send a reply in the same thread (after approval).
- Google Calendar: read the day, find conflicts and free slots, create, move and cancel events (after approval).
- Internet search: a short spoken answer and a card with its sources, up to 50 Google searches a day.
- Opens tabs in your browser when you ask. Home pages, search sources and Google or YouTube searches open straight away; any other link waits for your approval.
- Tasks and reminders. A due reminder shows on the page and, once linked, on Telegram.
- Personal memory ("remember that I take my coffee black"), stored in a local SQLite database.
- Personality Studio («استوديو الشخصية»): pick his voice after hearing a sample, his speaking style (calm, playful or formal), the name he calls you, and your own list of things he must never do. See [docs/customize.md](docs/customize.md).
- Daily briefing: the first session of the day opens with what matters today. Alerts ten minutes before a meeting.
- A read-only `development_status` tool that reports the project's own YallaFlow progress.
- A test mode with fake Google data and its own database.

![Settings and the day track](docs/screenshots/settings.png)

## Quick start

You need Node 22.13 or newer (Faheem uses `node:sqlite`, which older 22.x releases keep behind a flag; developed on Node 22.23) and a Gemini API key.

```bash
git clone <this repository>
cd faheem
npm install
cp .env.example .env      # then set GEMINI_API_KEY in .env
npm run dev               # server on :4700, web on :4701
```

Open http://127.0.0.1:4701, allow the microphone, and press «كلّم فهيم».

Gmail, Calendar and Telegram are optional. Without them Faheem says they are not connected. To connect them:

- Google: [docs/setup-google.md](docs/setup-google.md)
- Telegram: [docs/setup-telegram.md](docs/setup-telegram.md)
- Gemini key: [docs/setup-gemini.md](docs/setup-gemini.md)

To try everything without a Google account, start in test mode:

```bash
FAHEEM_FAKE_GOOGLE=1 npm run dev
```

## Commands

| Command | What it does |
| --- | --- |
| `npm run dev` | Server (`tsx watch`, port 4700) and Vite web app (port 4701) together |
| `npm run server` | Server only, with reload |
| `npm run web` | Web app only |
| `npm run build` | Build the web app into `dist/` |
| `npm start` | Production: the server on port 4700 also serves `dist/` (run `npm run build` first) |
| `npm test` | Unit tests. They use fake Google and Telegram and never touch real accounts |
| `npm run typecheck` | TypeScript check |

## Configuration

Faheem reads settings from three places. The first one that sets a key wins:

1. environment variables
2. `.env` in the project root (git-ignored)
3. `~/.config/faheem/secrets.env`, outside the repository (keep it at mode 600)

A key with an empty value in a file counts as not set, so a copied `.env.example` does not hide values from the home file. `.env.example` lists every setting with a one-line comment.

| Setting | Default | What |
| --- | --- | --- |
| `GEMINI_API_KEY` | (required) | Gemini API key |
| `FAHEEM_LIVE_MODEL` | `gemini-4-live` | Gemini Live model |
| `FAHEEM_TEXT_MODEL` | `gemini-3.5-flash` | Text model name; read by the config, not used by any tool yet |
| `FAHEEM_SEARCH_MODEL` | `gemini-2.5-flash-native-audio-latest` | Gemini Live model that runs internet searches |
| `FAHEEM_VOICE` | `Puck` | Voice used until you save one in «استوديو الشخصية»: Puck, Charon, Fenrir, Orus, Kore, Aoede, Leda, Zephyr |
| `FAHEEM_USER_NAME` | (empty) | The name Faheem calls you while the Studio's name field is empty. Empty: he uses no name |
| `FAHEEM_TZ` | `Africa/Cairo` | Time zone for dates and reminders |
| `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET` | (empty) | OAuth client of type Desktop app |
| `TELEGRAM_BOT_TOKEN` | (empty) | Bot token from @BotFather |
| `TELEGRAM_CHAT_ID` | (empty) | Fixed chat id; otherwise link the chat from the page |
| `FAHEEM_SAFE_RECIPIENTS` | (empty) | Comma-separated allow list; if set, email can only go to these addresses |
| `FAHEEM_PORT` | `4700` | Server port. The dev web proxy expects 4700 |
| `FAHEEM_CONFIG_DIR` | `~/.config/faheem` | Google token and `secrets.env`. Environment or `.env` only |
| `FAHEEM_DATA_DIR` | `~/.local/share/faheem` | SQLite databases. Environment or `.env` only |
| `FAHEEM_YALLAFLOW_PROJECT` | this repository | Project the `development_status` tool reads |
| `FAHEEM_FAKE_GOOGLE` | (empty) | `1` = test mode with fake Google data and `faheem-test.sqlite` |
| `FAHEEM_AUTO_BRIEFING` | (on) | `0` = do not open the day with the briefing |
| `FAHEEM_DEBUG` | (empty) | Any value logs Live session events and tool calls |

## How it works

The browser captures the microphone, downsamples it to 16 kHz mono PCM and streams it to the local server over a WebSocket at `/live`. The server holds the Gemini Live session (API version `v1beta`), runs every tool, and streams Faheem's 24 kHz voice back. Keys and tokens stay on the server; the browser never sees them. Details: [docs/architecture.md](docs/architecture.md).

## The approval gate

Sending an email and creating, moving or cancelling an event go through `server/approvals.ts`:

1. The model calls a propose tool. The server stores the action as pending and the page shows an approval sheet.
2. The action runs only after one of these:
   - you tap approve on the sheet, or
   - the model calls `confirm_action` and the server finds a clear yes in your own transcribed speech after the proposal.
3. The model cannot approve on its own. An invented action id or a confirm without your yes is refused.
4. Each action is claimed before it runs, so a double tap or a repeated call cannot run it twice. Every step is written to an audit table.

## More

- [docs/architecture.md](docs/architecture.md)
- [docs/customize.md](docs/customize.md): Personality Studio, voice samples, persona prompt
- [docs/troubleshooting.md](docs/troubleshooting.md)
- [SECURITY.md](SECURITY.md)
- [LICENSE](LICENSE) (MIT)
