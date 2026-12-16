# Discord bot setup

Link a locally hosted Townsquare game to a Discord server by entering a private
game code in Discord. The Storyteller chooses the voice channel to use as
Town Square. Linking the game enables one-click recall for the Storyteller.

You'll need Node.js **24.17 or newer**, this repository on your computer, and a
Discord server where you have the **Manage Server** permission. Create a
**voice channel** named `Town Square` if you do not already have one.

## 1. Create the bot

1. Open the [Discord Developer Portal](https://discord.com/developers/applications)
   and choose **New Application**. Name it something like `Townsquare Bot`.
2. On the **Bot** page, get the token and copy it directly into your local
   config in step 2. Use **Reset Token** when setting up a new bot or replacing
   an old token. Treat it like a password.
3. Under **Installation**, enable **Guild Install** and select
   **Discord Provided Link**. In **Default Install Settings → Guild Install**,
   add the `bot` and `applications.commands` scopes. Select **View Channels**,
   **Connect**, and **Move Members**. Save your settings. See
   [Discord's installation walkthrough](https://docs.discord.com/developers/quick-start/getting-started#installing-your-app)
   if you need help finding these settings.

## 2. Configure the bot locally

Copy [`.env.example`](.env.example) to `.env.discord.local` beside it. The full
path from the repository root is **`server/discord/.env.discord.local`**.
That exact file is ignored by Git. Edit the copy and keep the template blank.
In Windows editors, check that the filename does not end in `.txt`.

Fill in **`DISCORD_BOT_TOKEN`**. This is the only setting needed to link a game.
Set **`DISCORD_SOURCE_CHANNEL_IDS`** to the breakout voice channels in the
Discord server you plan to link. Separate multiple IDs with commas. The
remaining IDs are only needed for [terminal commands](#terminal-commands).

## 3. Start Townsquare

From the repository root, install the app and optional Discord dependencies:

```sh
npm ci
npm --prefix server/discord ci
```

Start the two services in separate terminals:

| Terminal            | Command                                         |
| ------------------- | ----------------------------------------------- |
| Live session server | `npm run serve:session`                         |
| Web app             | `npm run serve -- --host localhost --port 8080` |

In Windows PowerShell, `npm.cmd` works if `npm` is blocked. If a session server
was already running, stop it with **Ctrl+C** before starting it again. Restart
the session server each time you edit the config. Look for
**Discord game linking ready.** in the server terminal.

## 4. Link a hosted game

1. Open [http://localhost:8080](http://localhost:8080) and press **H** to host.
2. Open the **gear menu → Live Session** (broadcast tower icon). Choose
   **Add Bot to Discord**, select your test server, and authorize the bot. You
   can skip this if the bot is already in the server.
3. In the same menu, select **Copy code**. Join the voice channel you want to
   use as Town Square. In the Discord server, run `/townsquare link` and paste
   the code into **code**. The bot uses the voice channel you are in. If you
   run the command outside voice, join the channel and retry with the same code.
4. Discord confirms the link privately. The app shows the linked server and
   voice channel.

The code stays valid until you use it, choose **New code**, or end the game.
Each Discord server can be linked to one game at a time. The same Storyteller
browser can resume the link after a refresh or local session server restart.
When the game is over, choose **End Game** in **Live Session** to release the
Discord server for the next game.

## 5. Recall players to Town Square

Once the game is linked, choose **Recall to Town Square** in the Storyteller’s
**Live Session** menu. The link already authorizes the button. The bot moves
people from the configured breakout channels to the voice channel you were in
when you ran `/townsquare link`.

In Discord, enable **User Settings → Advanced → Developer Mode**. Right-click
each breakout voice channel and choose **Copy Channel ID** to fill in
`DISCORD_SOURCE_CHANNEL_IDS`. For a quick test, connect to one of those rooms
yourself and click recall. You should land in Town Square and see
`Moved 1; skipped 0; failed 0.` if you were the only person in a breakout room.
See [Discord's ID guide](https://support.discord.com/hc/en-us/articles/206346498-Where-can-I-find-my-User-Server-Message-ID).

## Troubleshooting

| What you see                                | What to check                                                                                                                                                                               |
| ------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| No link code or install button              | Host from `http://localhost:8080` and check that the token is set in the local config. Restart the session server after editing it.                                                         |
| No Discord slash command                    | Check that the bot is installed in that server and the session server says **Discord game linking ready.** Your Discord account needs **Manage Server**.                                    |
| No Recall button                            | Link the game and look for the server and channel name in the Storyteller's Live Session menu.                                                                                              |
| The bot cannot access the server or channel | Verify the IDs, the bot's server membership, and the channel permission overrides. It needs **View Channel** and **Move Members** in the configured rooms, plus **Connect** in Town Square. |
| `Moved 0`                                   | Check that a person is already connected to one of the configured breakout voice channels.                                                                                                  |

## Terminal commands

For terminal recall, also set `DISCORD_GUILD_ID` to the server ID and
`DISCORD_TOWN_SQUARE_CHANNEL_ID` to the destination voice channel ID. In
Discord's Developer Mode, use **Copy Server ID** and **Copy Channel ID**.

Run `npm --prefix server/discord run preview` to see who would move, or
`npm --prefix server/discord run recall` to move them from your terminal.
Run the offline tests with `npm --prefix server/discord test`.
