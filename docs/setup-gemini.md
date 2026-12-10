# Gemini API key

Faheem talks through the Gemini Live API. It needs one API key.

1. Open Google AI Studio at https://aistudio.google.com and sign in.
2. Bottom left, press the key icon ("Get API key"). It opens the **API Keys** page.

   ![Google AI Studio, with the key icon bottom left](screenshots/gemini-aistudio.png)

3. Press **Create API key** (top right). AI Studio puts the key in a project; for a first key it is usually "Default Gemini Project". You can also pick or import another Google Cloud project.

   ![The API Keys page with Create API key](screenshots/gemini-api-keys.png)

4. Copy the key and put it in `.env` in the project root:

   ```
   GEMINI_API_KEY=your-key
   ```

   Or put it in `~/.config/faheem/secrets.env` (create the folder, then `chmod 600` the file) if you prefer to keep keys outside the project folder.
5. Restart `npm run dev`. The page stops showing «مفتاح Gemini مش موجود».

The default Live model is `gemini-4-live`. Set `FAHEEM_LIVE_MODEL` to use another Live model with native audio. The server always connects with API version `v1beta`; without it the Live models answer with HTTP 404 (see [troubleshooting](troubleshooting.md)).

Live audio sessions use your Gemini quota and may be billed. Check usage, rate limits and billing for your key in AI Studio before long sessions. The first time you hear a voice sample in «استوديو الشخصية», Faheem also opens one short Live session for that voice (see [customize.md](customize.md)).

The key never leaves the server. The browser talks only to the local server on 127.0.0.1.
