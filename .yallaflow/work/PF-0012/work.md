# PF-0012 — استوديو الشخصية: صوت فهيم، طريقة كلامه، اسم المستخدم، والممنوعات

## Raw Request

عايز صفحة إعدادات جديدة في فهيم اسمها «استوديو الشخصية»، فيها:
- أختار صوت فهيم من أصوات Gemini Live، وأسمع عينة قصيرة من الصوت قبل ما أحفظ.
- أختار طريقة كلامه: هادي / مرح / رسمي.
- الاسم اللي فهيم يناديني بيه.
- حاجات فهيم عمره ما يعملها، أكتبها بإيدي.

الإعدادات تتحفظ محلي في SQLite، والـ persona prompt (server/live/persona.ts) يتبني منها، وتتطبق من المحادثة اللي بعدها. الصفحة لازم تمشي مع تصميم «شريط اليوم» الغامق اللي في web/src. ومع تستات.

عينة الصوت: تتولد مرة واحدة بس لكل صوت (أول مرة حد يطلب يسمعه) وتتخزن على الديسك، عشان المعاينة ما تكلفش جلسات كل مرة.

قيود مهمة: مفتاح Gemini ممكن يتحاسب عليه. ما تفتحش أي جلسة Gemini Live ولا أي نداء حقيقي لـ Gemini وإنت شغال؛ اتحقق بالـ unit tests والـ typecheck والـ build ووضع FAHEEM_FAKE_GOOGLE (وfake لتوليد العينة كمان). أنا هجرب صوتين بس بنفسي في الآخر.
التغيير ده بيلمس الـ prompt بتاع كل جلسة وقاعدة البيانات وبيصرف من Gemini، فعايز أراجع الخطة وأوافق عليها قبل التنفيذ.

## Routing

**Status:** pending

The coding agent must classify this request using the YallaFlow routing contract.

## Routing Decision

**Status:** routed
**Work type:** feature
**Scope:** architectural
**Confidence:** high
**Reason:** New user-facing settings page (Persona Studio) with a new SQLite-persisted settings model that rebuilds the system prompt of every Live session, plus a paid Gemini call for voice samples cached on disk; the developer explicitly requires plan review before implementation.
**Timestamp:** 2026-12-10T14:07:43.018Z
**Workflow:** feature
**Required capabilities:** discover, clarify, brainstorm, specify, plan, implement, verify, converge, review
**Behavior contract:** registry v10
**Skills:** context-discovery, requirement-clarification, design-exploration, specification, implementation-planning, implementation, verification, delivery-convergence, code-review
**Read-only:** no

## Intake

## Known Facts

## Open Questions

Structured material questions are authoritative in `questions.yaml`.

## Confirmed Decisions

- Q-001: the Studio name overrides FAHEEM_USER_NAME; the env value is only the default.
- Q-002: one short Live session per voice with the conversation model, only when «اسمع» is pressed, cached on disk, never regenerated; fake in tests.
- Q-003: هادي (today's behaviour, default) / مرح / رسمي as proposed.
- Q-004: the voice is stored in SQLite and replaces the drawer select and localStorage; never-rules are 20 x 200 chars, extra restrictions only; the existing 8 voices.

## Discovery

## Architecture / Technical Decisions

Classify only relevant decisions as confirmed, proposed, unresolved, or not applicable.

## Design

Decisions (agent-owned, following repository conventions; Q-002 approved by the developer):
- **Storage:** reuse the existing SQLite `settings` key/value table (server/db.ts getSetting/setSetting) with one JSON value under key `persona`. No new table and no migration. Fake mode already uses its own database file (faheem-test.sqlite).
- **Settings module:** a new `server/personaSettings.ts` owns defaults, validation and load/save. Missing or corrupt stored JSON falls back to the defaults.
- **Prompt:** `systemPrompt()` in server/live/persona.ts takes the persona settings. It is already rebuilt at every `LiveBridge.start()` through the `prompt()` callback, so a saved change applies from the next conversation without restarting the server.
- **Voice of a session:** main.ts takes the voice from the saved persona when a session starts, and ignores the voice sent by the browser. `/api/status` reports the saved voice.
- **Voice samples:** a new `server/voiceSamples.ts`. A `VoiceSamples` cache holds one WAV per voice in a directory: `<dataDir>/voice-samples` in real mode, and `<dataDir>/voice-samples-test` under FAHEEM_FAKE_GOOGLE=1, so fake samples never stand in for real ones.
  - The generator is injected: `liveSampleGenerator` (one short Gemini Live session with the conversation model and the chosen voice; it sends the fixed sentence, collects the 24 kHz PCM until turnComplete, closes, and times out after 20 s) or `fakeSampleGenerator` (a short synthetic tone, no network).
  - Concurrent requests for the same voice share one in-flight generation.
  - The file is written to a temporary path and then renamed, so a failed generation leaves no partial sample.
  - Only names in VOICES are accepted, which keeps request input out of file paths.
- **HTTP:** routes are added in extensions.ts like the other capabilities:
  - `GET /api/persona`
  - `PUT /api/persona`: validates, returns 400 with Arabic errors
  - `GET /api/voices/<voice>/sample`: audio/wav; 404 for an unknown voice; 503 when there is no Gemini key and no cached sample
- **UI:** a new `web/src/components/PersonaStudio.tsx`, a full-viewport page over the app in the concept-B palette and Readex Pro, reusing `.field`, `.ghost` and `.mic` and adding a small `.studio` block in style.css. The settings drawer loses the voice select and gains a «استوديو الشخصية» button. The localStorage voice is removed.
- **Rejected:** a separate Gemini TTS model (Q-002: the developer wants the exact Live voice); pre-generating all 8 samples (Q-002: only on «اسمع»); a new persona table (the key/value table already covers it).

## Specification

Scope: one «استوديو الشخصية» page to choose Faheem's voice (with a preview), speaking style, the name Faheem calls the user, and free-text "never do" rules, all saved locally and applied from the next conversation. Out of scope: new voices beyond the existing 8, per-style voice samples, changing the approval gate.

Requirements
- REQ-001 Voice choice with preview. The user picks one of the 8 Gemini Live voices (VOICES) and can hear a short sample before saving.
  - AC-001 The Studio lists the 8 voices; each has «اسمع», which plays that voice's sample; the selection is saved only with «احفظ».
  - AC-002 A voice's sample is generated only when «اسمع» is pressed for that voice. Generation is one short Live session with the conversation model and that voice, saying the fixed sentence «أهلًا، أنا فهيم. ده صوتي، لو عجبك احفظه.» The sample is stored on disk and never generated again; concurrent requests for the same voice cause one generation.
  - AC-003 An unknown voice name is refused (404) without generating anything. Without a Gemini key and without a cached sample, the page shows a clear error instead of sound.
  - AC-004 The next conversation uses the saved voice. The browser no longer chooses it, and localStorage is no longer used for it.
- REQ-002 Speaking style.
  - AC-005 Three styles: هادي (default; the prompt is exactly today's behaviour), مرح (light humour without getting longer), رسمي (polite Egyptian with «حضرتك», no jokes, not Modern Standard Arabic). The chosen style changes the system prompt of the next session.
- REQ-003 The name Faheem calls the user.
  - AC-006 A name saved in the Studio overrides FAHEEM_USER_NAME. With an empty Studio name, FAHEEM_USER_NAME is used. With both empty, Faheem uses no name and is told not to invent one (today's behaviour).
- REQ-004 "Never do" rules.
  - AC-007 Rules are written by hand, one per line, up to 20 rules of up to 200 characters each; blank lines are dropped. Over the limits, saving is refused with a clear Arabic message.
  - AC-008 The rules appear in the system prompt as extra restrictions, after the work rules, stating that they never loosen the approval gate or any other rule.
- REQ-005 Persistence and application.
  - AC-009 Settings are saved in the local SQLite database (settings table) and survive a server restart. Invalid input (unknown voice or style) is refused and nothing is saved.
  - AC-010 A change applies from the next conversation. If a conversation is running while saving, the page says «هيتطبق من المحادثة الجاية».
- REQ-006 Design and tests.
  - AC-011 The page follows the dark «شريط اليوم» design (palette variables, Readex Pro, RTL) and fits the viewport down to 1366x768.
  - AC-012 Unit tests cover settings validation and persistence, prompt building per style/name/rules, the sample cache (one generation, shared in-flight, unknown voice refused, no partial file on failure) and the HTTP routes. Typecheck and build pass. No real Gemini call is made during development or tests.

Unresolved items: none (Q-001..Q-004 answered by the developer).

## Implementation Plan

1. `server/personaSettings.ts` (new): `PersonaSettings` type, `STYLES`, `DEFAULT_PERSONA` (voice = config.voice, style 'calm', userName '', never []), `validatePersona(input)` returning errors, `loadPersona(db)` and `savePersona(db, input)` (stored as JSON in settings key `persona`).
2. `server/live/persona.ts`: `systemPrompt({ memory, connected, persona })`.
   - `userRefs` takes the effective name (Studio name, else config.userName).
   - It adds a style line for مرح and رسمي; هادي adds nothing, so today's prompt stays byte-identical for the default.
   - It adds a "never do" section with the restriction wording.
3. `server/voiceSamples.ts` (new): `VoiceSamples` (dir, generator, `get(voice)`, `has(voice)`), `pcmToWav`, `liveSampleGenerator()` (@google/genai Live; single session, 20 s timeout, always closed), `fakeSampleGenerator`.
4. `server/extensions.ts`: persona and sample routes; expose `persona()` for main.ts. The sample generator is fake under FAHEEM_FAKE_GOOGLE=1, otherwise Live (it requires GEMINI_API_KEY).
5. `server/main.ts`: the session voice and prompt come from the saved persona; `/api/status` reports `voice` from it.
6. Web:
   - `web/src/components/PersonaStudio.tsx` (new): voices with «اسمع» (an `<audio>` from /api/voices/<v>/sample, with a loading state), style radio chips, name input, rules textarea, «احفظ», errors, and the next-conversation note when live.
   - `App.tsx`: drawer button opens the Studio; remove the voice select and localStorage; `f.start()` without voice.
   - `style.css`: a `.studio` block using the existing variables.
7. Tests:
   - `server/personaSettings.test.ts`: defaults, validation limits, round-trip, corrupt JSON.
   - `server/persona.test.ts`: styles, name precedence, rules section, default prompt unchanged.
   - `server/voiceSamples.test.ts`: generate once, cache hit, concurrent single generation, unknown voice, failure leaves no file, valid WAV header.
   - A route test through `extensions()` with FAHEEM_FAKE_GOOGLE and a temporary data dir.
8. Verification: `npm test`, `npm run typecheck`, `npm run build`, and a FAHEEM_FAKE_GOOGLE server smoke test with curl against /api/persona and /api/voices/Puck/sample (fake generator; no Gemini call). The developer tries two real voices afterwards.

Sample location (from the specification approval note): samples live under the data directory (config.dataDir, default ~/.local/share/faheem), outside the repository and outside Git. Nothing is written into the working tree.

Preserved behaviour: the approval gate, memory injection, the services line and the day-greeting are untouched; with default settings the system prompt is unchanged.

## Verification Evidence

## Decisions / Rulings

## Knowledge Updates

## Result
