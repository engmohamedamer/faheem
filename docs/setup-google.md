# Google: Gmail and Calendar

Faheem has no shared Google app. You create your own OAuth client in your own Google Cloud project and connect your own account to it.

The steps below use the Google Cloud console at https://console.cloud.google.com, with the menu names it showed in December 2026. Google renames menus from time to time; the settings stay the same.

## 1. Create a project

Open the project picker at the top of the console, press **New project** and create a project (for example "Faheem"). Make sure it is the selected project before the next steps.

## 2. Enable the APIs

Open **APIs & Services**. The left menu has "Enabled APIs & services", "Library", "Credentials" and "OAuth consent screen". In **Library**, search for and enable:

- Gmail API
- Google Calendar API

Both then show in "Enabled APIs & services".

![APIs & Services, Enabled APIs & services](screenshots/google-enabled-apis.png)

![Gmail API with API Enabled](screenshots/google-gmail-api.png)

## 3. Configure the consent screen (Google Auth Platform)

In APIs & Services, press **OAuth consent screen**. It opens **Google Auth Platform**, with its own left menu: Overview, Branding, Audience, Clients, Data Access, Verification Center, Settings. If the project has no configuration yet, the Overview page offers **Get started** and asks for the same information as below.

![Google Auth Platform overview](screenshots/google-auth-overview.png)

**Branding**, section "App information":

- App name: anything you like (for example "Faheem").
- User support email: your address. Only you see it while the app is in Testing.
- "Developer contact information" at the bottom of the page: your address again.

![Branding: App information](screenshots/google-branding.png)

**Audience**:

- "User type": **External**.
- "Publishing status": leave it in **Testing**. Do not press "Publish app".
- "Test users": press **+ Add users** and add the Google account Faheem will read (for example `you@example.com`). Only test users can sign in while the app is in Testing.

![Audience: Testing, External, test users](screenshots/google-audience.png)

You do not need to add scopes under Data Access. Faheem asks for them when you connect:

| Scope | Used for |
| --- | --- |
| `openid`, `email` | Showing which account is connected |
| `calendar.readonly` | Reading your day |
| `calendar.events` | Creating, moving and cancelling events (after approval) |
| `gmail.readonly` | Searching and reading mail |
| `gmail.compose` | Drafts and sending (after approval) |

## 4. Create the OAuth client

In **Clients**, press **+ Create client**:

- Application type: **Desktop app**.
- Name: anything (for example "Faheem desktop").

The new client shows in the table "OAuth 2.0 Client IDs" with type Desktop. (The same clients are also listed under APIs & Services > Credentials.)

![Clients: OAuth 2.0 Client IDs](screenshots/google-clients.png)

A Desktop client accepts the loopback redirect Faheem uses, `http://127.0.0.1:4700/auth/google/callback` (the port follows `FAHEEM_PORT`), without registering it.

Google shows the Client secret when the client is created; you can also open the client from the table to see it.

Copy the Client ID and Client secret into `.env` (or `~/.config/faheem/secrets.env`):

```
GOOGLE_CLIENT_ID=1234567890-abc.apps.googleusercontent.com
GOOGLE_CLIENT_SECRET=your-client-secret
```

Restart the server.

## 5. Connect from Faheem

1. Open the page, press the ⚙ button (الإعدادات), and press «اربط Google».
2. Sign in with the test user account.
3. Google shows **"Google hasn't verified this app"**. This is expected for your own app in Testing. Press Continue (on some screens: Advanced, then "Go to Faheem (unsafe)").
4. Allow the requested permissions.
5. Google returns to `http://127.0.0.1:4700`. With `npm start` you land back in the app. With `npm run dev` and no `dist/` build, port 4700 shows a short text page instead; the connection is already saved, so go back to the :4701 tab and reload.

Settings now shows the connected address.

The refresh token is saved in `~/.config/faheem/google-token.json` with mode 600 (the folder follows `FAHEEM_CONFIG_DIR`).

## Things to know

- While the app is in Testing, Google expires the refresh token after 7 days. When that happens Faheem says Google needs reconnecting; press «اربط Google» again.
- «افصل» in Settings deletes the local token. To remove Faheem's access on Google's side too, see [SECURITY.md](../SECURITY.md).
- `FAHEEM_SAFE_RECIPIENTS=a@example.com,b@example.com` limits sending to those addresses. Useful while trying things out.
