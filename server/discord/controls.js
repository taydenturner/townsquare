const { timingSafeEqual } = require("crypto");
const { existsSync } = require("fs");
const { join } = require("path");

const recallKeyPattern = /^[a-f\d]{64}$/i;

function isDiscordControl(command) {
  return (
    typeof command === "string" && command.toLowerCase().startsWith("discord:")
  );
}

function createRecallControls({ key, runRecall, describeError }) {
  const expectedKey = Buffer.from(key, "hex");
  let busy = false;

  function isLocalHost(ws, origin) {
    return (
      ws.playerId === "host" && /^http:\/\/localhost(?::\d+)?$/.test(origin)
    );
  }

  function send(ws, command, message) {
    if (ws.readyState === ws.OPEN) ws.send(JSON.stringify([command, message]));
  }

  return {
    announce(ws, origin) {
      if (isLocalHost(ws, origin)) send(ws, "discord:available", true);
    },
    async recall(ws, origin, accessKey) {
      const reply = (message) => send(ws, "discord:result", message);
      if (!isLocalHost(ws, origin)) {
        reply("Discord recall is available to the local Storyteller only.");
        return;
      }
      if (
        typeof accessKey !== "string" ||
        !recallKeyPattern.test(accessKey) ||
        !timingSafeEqual(expectedKey, Buffer.from(accessKey, "hex"))
      ) {
        reply("The Discord recall access key is incorrect.");
        return;
      }
      if (busy) {
        reply("A Discord recall is already running.");
        return;
      }

      busy = true;
      try {
        const { moved, skipped, failed } = await runRecall();
        reply(
          `Moved ${moved.length}; skipped ${skipped.length}; failed ${failed.length}.`,
        );
      } catch (error) {
        reply(`Discord recall failed: ${describeError(error)}`);
      } finally {
        busy = false;
      }
    },
  };
}

function loadLocalRecallControls() {
  const envFile = join(__dirname, ".env.discord.local");
  const hasConfig = existsSync(envFile);
  if (hasConfig) {
    if (typeof process.loadEnvFile !== "function") {
      console.warn("Discord recall requires Node.js 24.17 or newer.");
      return;
    }
    try {
      process.loadEnvFile(envFile);
    } catch {
      console.warn("Could not read server/discord/.env.discord.local.");
      return;
    }
  }

  const key = process.env.DISCORD_RECALL_KEY?.trim();
  if (!process.env.DISCORD_BOT_TOKEN?.trim() || !recallKeyPattern.test(key)) {
    if (hasConfig || key || process.env.DISCORD_BOT_TOKEN) {
      console.warn(
        "Set the bot token and a 64-character recall key in server/discord/.env.discord.local.",
      );
    }
    return;
  }

  try {
    const { runRecall, redactDiscordError } = require("./client");
    return createRecallControls({
      key,
      runRecall,
      describeError: redactDiscordError,
    });
  } catch {
    console.warn(
      "Could not load the Discord client. Run npm --prefix server/discord ci with Node.js 24.17 or newer.",
    );
  }
}

module.exports = {
  createRecallControls,
  isDiscordControl,
  loadLocalRecallControls,
};
