# Customize Faheem

## Personality Studio («استوديو الشخصية»)

Open the ⚙ button (الإعدادات) and press «استوديو الشخصية». The Studio holds four settings:

![Personality Studio](screenshots/studio.png)

- «صوت فهيم» (voice): one of the Gemini Live prebuilt voices listed in `VOICES` in `server/config.ts`: Puck, Charon, Fenrir, Orus, Kore, Aoede, Leda, Zephyr. Each voice has an «اسمع» button that plays a short sample sentence in that voice.
- «طريقة كلامه» (speaking style): «هادي» (calm, the original Faheem: short, warm replies), «مرح» (playful: the same with light humour, never about money, important appointments or problems) or «رسمي» (formal: polite Egyptian Arabic with «حضرتك», never Modern Standard Arabic).
- «يناديك بإيه» (what he calls you): up to 40 characters. Empty means he falls back to `FAHEEM_USER_NAME`, and if that is empty too, he uses no name and is told not to invent one.
- «حاجات فهيم عمره ما يعملها» (things Faheem must never do): one rule per line, up to 20 rules of up to 200 characters each. They are added to the system prompt as extra restrictions. They can only narrow what Faheem does: the approval gate for emails and events stays as it is.

![The Studio after saving](screenshots/studio-saved.png)

Press «احفظ». The settings are stored on the server, in the local SQLite database (settings table, key `persona`), and an audit entry records the voice, the style and the number of rules. They apply from the next conversation; if a conversation is running, the page says so. The server validates every field (`server/personaSettings.ts`) and refuses an unknown voice or style, a name that is too long, or too many or too long rules.

### Voice samples and their cost

A sample is generated only when you press «اسمع» for a voice, the first time. The server (`server/voiceSamples.ts`, route `GET /api/voices/<voice>/sample`) opens one short Gemini Live session with the conversation model and that voice, asks it to say one fixed sentence, and closes the session when the sentence ends. That is one short Live session per voice, on your Gemini quota. The result is saved as a WAV file in the data folder (`~/.local/share/faheem/voice-samples/<voice>.wav`, following `FAHEEM_DATA_DIR`), outside the repository. Later plays of that voice come from the file and cost nothing. Delete a file to generate that sample again.

In test mode (`FAHEEM_FAKE_GOOGLE=1`) samples are short generated tones stored in `voice-samples-test/`, and Gemini is never called.

### Defaults

- `FAHEEM_VOICE` sets the voice used until you save one in the Studio. A voice name the server does not know falls back to the first voice in the list.
- `FAHEEM_USER_NAME` is the name used while the Studio's name field is empty.

Settings shows the voice in use («الصوت») next to the Studio button.

## Persona and behavior

The system prompt is built in `server/live/persona.ts`:

- `systemPrompt()` holds the speaking style (short, warm Egyptian Arabic, English for work terms like meeting and deadline), the rules for tools, and the approval wording.
- `servicesLine()` tells the model which services are not connected, so it says so instead of guessing.
- `STYLE_LINE` and `neverSection()` add the Studio's speaking style and never-rules; `userRefs()` uses the Studio's name.
- Memory facts and the current date and time are appended to each session's prompt.

Edit the text, restart the server, and start a new conversation. `server/persona.test.ts` checks the parts other code depends on; run `npm test` after changes.

Keep the approval rules in the prompt: they tell the model to propose first and wait for your yes. The server enforces the gate either way (`server/approvals.ts`), but a prompt without those rules makes the model try actions that the server then refuses.

## Other settings

- `FAHEEM_TZ` sets the time zone for the day view, reminders and spoken times.
- `FAHEEM_AUTO_BRIEFING=0` stops the first session of the day from opening with the briefing.
- The labels shown while Faheem works ("بشوف الـ calendar"…) are in `STEP_LABEL` in `server/live/session.ts`.
