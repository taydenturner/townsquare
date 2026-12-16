# Discord bot setup

**Recall to Town Square** moves people who are already connected to your
configured Discord breakout rooms. Discord handles voice. The Storyteller
triggers the move from the locally hosted Townsquare app.

You'll need Node.js **24.17 or newer**, this repository on your computer, and a
Discord server you can manage. For the first test, create two **voice channels**
on a private server: `Town Square` and `Breakout 1`.

## 1. Create and invite the bot

1. Open the [Discord Developer Portal](https://discord.com/developers/applications)
   and choose **New Application**. Name it something like `Townsquare Bot`.
2. On the **Bot** page, choose **Reset Token** and copy the new token directly
   into your local config in step 2 below. Treat it like a password.
3. Under **Installation**, enable **Guild Install** and select
   **Discord Provided Link**. In **Default Install Settings → Guild Install**,
   add the `bot` scope. Select **View Channels**, **Connect**, and **Move Members**.
4. Save, open the install link, and choose **Add to server**. Select your test
   server and authorize the bot. See [Discord's installation walkthrough](https://docs.discord.com/developers/quick-start/getting-started#installing-your-app)
   if you need help finding these settings.

## 2. Configure the bot locally

Copy [`.env.example`](.env.example) to `.env.discord.local` beside it. The full
path from the repository root is **`server/discord/.env.discord.local`**.
That exact file is ignored by Git. Edit the copy and keep the template blank.
In Windows editors, check that the filename does not end in `.txt`.

In Discord, enable **User Settings → Advanced → Developer Mode**. Right-click
the server icon for **Copy Server ID** and each voice channel for
**Copy Channel ID**. Fill in the local config with those IDs. See
[Discord's ID guide](https://support.discord.com/hc/en-us/articles/206346498-Where-can-I-find-my-User-Server-Message-ID)
if you need help finding them.

```dotenv
DISCORD_BOT_TOKEN=paste_your_bot_token_here
DISCORD_GUILD_ID=paste_your_server_id_here
DISCORD_TOWN_SQUARE_CHANNEL_ID=paste_your_town_square_channel_id_here
DISCORD_SOURCE_CHANNEL_IDS=paste_your_breakout_channel_id_here
DISCORD_RECALL_KEY=paste_your_generated_key_here
```

Separate multiple breakout channel IDs with commas. For `DISCORD_RECALL_KEY`,
generate a separate key in your terminal and paste the output into the file:

```sh
node -p "require('crypto').randomBytes(32).toString('hex')"
```

You’ll paste that same recall key into the Storyteller menu when you run a
recall. The bot token stays in the config file.

## 3. Start Townsquare

From the repository root, install the app and optional Discord dependencies:

```sh
npm ci
npm --prefix server/discord ci
```

Start the two services in separate terminals:

| Terminal | Command |
| --- | --- |
| Live session server | `npm run serve:session` |
| Web app | `npm run serve -- --host localhost --port 8080` |

In Windows PowerShell, `npm.cmd` works if `npm` is blocked. If a session server
was already running, stop it with **Ctrl+C** in its terminal before running
`npm run serve:session`. Restart the session server each time you edit the config.
Look for **Discord recall enabled.** in the server terminal.

## 4. Recall someone to Town Square

1. Join `Breakout 1` in Discord.
2. Open [http://localhost:8080](http://localhost:8080) and press **H** to host.
3. Open the **gear menu → Live Session** (broadcast tower icon). Select
   **Recall to Town Square** below **Copy Player Link**.
4. Enter your recall key and press **Recall**. You should land in Town Square
   and see `Moved 1; skipped 0; failed 0.` if you were the only person in a
   configured breakout room.

## Troubleshooting

| What you see | What to check |
| --- | --- |
| No Recall button | Open `http://localhost:8080`, host a live session, and check the session server says **Discord recall enabled.** Refresh after restarting the server. |
| Discord recall is disabled | Check the exact config filename, that the token is filled in, and that `DISCORD_RECALL_KEY` is 64 hexadecimal characters. |
| The bot cannot access the server or channel | Verify the IDs, the bot's server membership, and the channel permission overrides. It needs **View Channel** and **Move Members** in the configured rooms, plus **Connect** in Town Square. |
| `Moved 0` | Check that a person is already connected to one of the configured breakout voice channels. |
| The recall key is incorrect | Paste `DISCORD_RECALL_KEY` from the config and restart the session server if you changed it. |

To check who would move without moving anyone, run
`npm --prefix server/discord run preview` from the repository root. The command
`npm --prefix server/discord run recall` performs a live move from your terminal.
Run the offline tests with `npm --prefix server/discord test`.
