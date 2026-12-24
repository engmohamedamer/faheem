# Architecture

```
browser (React + Vite)                local server (Node 22, TypeScript)                 outside
-------------------------             -----------------------------------                ------------------
mic -> AudioWorklet 16 kHz PCM16 ---> WebSocket /live --> LiveBridge ------------------> Gemini Live
speaker <- 24 kHz PCM16 ------------- (server/main.ts)    (server/live/session.ts)         (v1beta, native audio)
approval sheet, day track, cards <--- JSON ui events          |  tool calls
                                                              v
                                       Registry of tools (server/tools/*)
                                                              |
                                        consequential? --> Approvals (server/approvals.ts)
                                                              |  after your yes
                                                              v
                                       Google APIs (Gmail, Calendar)  ----------------> googleapis.com
                                       Telegram Bot API                ----------------> api.telegram.org
                                       SQLite (node:sqlite)            ~/.local/share/faheem
                                       yallaflow snapshot (read-only)  local CLI
```

## Audio path

- `web/public/mic-worklet.js` downsamples the microphone to 16 kHz mono PCM16 and posts ~40 ms chunks. When you mute, the page keeps sending silence, because the Live session expects a continuous stream.
- `server/main.ts` accepts WebSocket connections on `/live` only from a `127.0.0.1` or `localhost` origin. Binary frames are audio; JSON frames are control messages (`start`, `stop`, `text`).
- `server/live/session.ts` (`LiveBridge`) opens one Gemini Live session per browser connection with `GoogleGenAI({ httpOptions: { apiVersion: 'v1beta' } })`, audio responses, the chosen voice, the system prompt, the tool declarations, and input and output transcription. It reconnects with a resumption handle when the session closes.
- Typed text and server notices that arrive before the session reports setup complete wait in a queue and are sent in order once it is ready.
- Faheem's voice comes back as 24 kHz PCM16 and plays through `web/public/player-worklet.js`. Transcripts, tool steps and UI events go to the page as JSON.

## Tools

The model can call these tools, all run on the server:

| Area | Tools |
| --- | --- |
| Calendar | `calendar_day`, `find_free_slots`, `propose_event`, `propose_move_event`, `propose_cancel_event` |
| Gmail | `email_search`, `email_read`, `save_draft`, `propose_email` |
| Approval | `propose_actions` (several proposals at once), `confirm_action`, `cancel_action`, `pending_actions` |
| Tasks and reminders | `add_task`, `list_tasks`, `complete_task`, `set_reminder`, `list_reminders`, `cancel_reminder` |
| Internet | `web_search`, `open_tab` |
| Memory | `remember`, `recall`, `forget` |
| Briefing | `briefing` |
| Project status | `development_status` |

Google calls use plain `fetch` against the Gmail and Calendar REST APIs (`server/google/oauth.ts`, `server/tools/gmail.ts`, `server/tools/calendar.ts`). OAuth is the installed-app flow with a loopback redirect and PKCE.

## Internet search and tabs

`web_search` (`server/tools/search.ts`) opens one short, separate Live session on `FAHEEM_SEARCH_MODEL` with Google Search, takes its text answer and sources, and closes it. It is separate because a free key can be refused Google Search on the conversation model (close code 1011, quota). With billing on, you can set another Live model. The server allows 50 Google queries per local day; a failed try counts too. The question goes to Google. A search takes several seconds.

`open_tab` (`server/tools/browser.ts`) asks the operating system to open a link in the default browser of the machine that runs the server. Only plain `http` and `https` links are accepted. Short public home pages, sources of the last search, and Google or YouTube searches open directly; any other link goes through the approval gate, because a link can carry private data out or come from a malicious email.

## Approval gate

`server/approvals.ts` stores every consequential action (send email, create, move or cancel an event) as pending and shows it on the page. It runs only after a tap on the approval sheet, or when `confirm_action` is called and your own transcribed words since the proposal contain a clear yes (and no clear no). The model's text is never treated as your approval. Actions are claimed in the database before they run, so each runs at most once, and every step goes to the `audit` table.

## Storage

- `~/.local/share/faheem/faheem.sqlite` (folder: `FAHEEM_DATA_DIR`): memory, tasks, reminders, actions, audit log, settings such as the linked Telegram chat id.
- Test mode (`FAHEEM_FAKE_GOOGLE=1`) uses `faheem-test.sqlite` in the same folder, so seeded test data never shows up in the real account's briefing.
- `~/.config/faheem/google-token.json` (folder: `FAHEEM_CONFIG_DIR`, mode 600): the Google refresh token.

Memory search folds Arabic spelling variants and needs no embeddings. The latest 40 facts go into each session's system prompt.

## Test mode

`FAHEEM_FAKE_GOOGLE=1 npm run dev` replaces Google with a fake (`server/testing/fakeGoogle.ts`) seeded with a sample day (`server/testing/seed.ts`): a conflict, an email that needs a reply, and so on. Nothing reaches a real Google account. `npm test` runs the unit tests against the same kind of fakes and clears `FAHEEM_FAKE_GOOGLE` and `FAHEEM_SAFE_RECIPIENTS` first.

## YallaFlow status tool

`development_status` (`server/tools/yallaflow.ts`) answers "how far along is your development?". It runs only `yallaflow snapshot --json` and `git log` through `execFile` (15 s timeout; on Windows the fixed `yallaflow` command goes through `cmd.exe`, which npm's `.cmd` launcher needs) in `FAHEEM_YALLAFLOW_PROJECT`, and writes nothing. It needs the `yallaflow` CLI on your PATH; without it the tool returns an error and everything else works.
