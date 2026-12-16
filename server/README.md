# Live session server

The session server connects Storyteller and player browsers over WebSockets.

## Run locally

Install the project dependencies from the repository root:

```sh
npm ci
```

Start the session server:

```sh
npm run serve:session
```

In a second terminal, start the web app:

```sh
npm run serve -- --host localhost --port 8080
```

Open [http://localhost:8080](http://localhost:8080). The development app
connects to `ws://localhost:8001` automatically. Use **H** to host and **J** in
a private browser window to join with the same session code. In PowerShell,
use `npm.cmd` in place of `npm` if script execution is blocked.

To link a hosted game to a Discord server or use **Recall to Town Square**, follow the
[Discord bot setup guide](discord/README.md).

## Deploy the session server

The production server listens on port `8001` with TLS. The certificate paths
and allowed browser origins are set in [server/index.js](index.js). Update
them for your deployment before starting the server:

```sh
npm ci
node server/index.js
```

The repository also includes a [PM2 configuration](ecosystem.config.js) for
running the service under a process manager.
