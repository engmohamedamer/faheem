# Telegram reminders

Faheem can send due reminders and meeting alerts to you on Telegram through your own bot.

## 1. Create the bot

1. In Telegram, open a chat with **@BotFather**.
2. Send `/newbot`, then a display name, then a username ending in `bot`.
3. BotFather replies with a token like `123456789:AA...`. Treat it as a password.

## 2. Give Faheem the token

In `.env` (or `~/.config/faheem/secrets.env`):

```
TELEGRAM_BOT_TOKEN=your-bot-token
```

Restart the server.

## 3. Press Start on your bot first

Open your new bot in Telegram and press **Start** (it sends `/start`). A bot cannot message you before you do this.

## 4. Link it in Faheem

In the page, press the ⚙ button (الإعدادات) and press «اربط Telegram». Faheem reads the bot's recent updates, takes the chat of the latest `/start`, saves its id in the local database, and sends a short hello. If it finds no `/start`, it asks you to send one and press again.

To skip linking, set `TELEGRAM_CHAT_ID` to your chat id.

## Network note

Some networks cannot reach `api.telegram.org` over IPv6, and its IPv4 address can take longer than Node's default 250 ms per address to connect, which ends in `ETIMEDOUT`. The server sets a 2-second window per address (`server/main.ts`), and a reminder whose Telegram send fails is retried up to 3 times, 30 seconds apart. The page shows the reminder on time either way.
