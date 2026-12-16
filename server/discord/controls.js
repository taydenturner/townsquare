const { existsSync } = require("fs");
const { join } = require("path");

function isDiscordControl(command) {
  return (
    typeof command === "string" && command.toLowerCase().startsWith("discord:")
  );
}

function isLocalHost(ws, origin) {
  return ws.playerId === "host" && /^http:\/\/localhost(?::\d+)?$/.test(origin);
}

function sendDiscordControl(ws, command, message) {
  if (ws.readyState === ws.OPEN) ws.send(JSON.stringify([command, message]));
}

function redactDiscordError(error) {
  const message = error instanceof Error ? error.message : String(error);
  const token = process.env.DISCORD_BOT_TOKEN?.trim();
  return token ? message.replaceAll(token, "[redacted]") : message;
}

function loadLocalDiscordConfig() {
  const envFile = join(__dirname, ".env.discord.local");
  if (existsSync(envFile)) {
    if (typeof process.loadEnvFile !== "function") {
      console.warn("Discord integration requires Node.js 24.17 or newer.");
      return;
    }
    try {
      process.loadEnvFile(envFile);
    } catch {
      console.warn("Could not read server/discord/.env.discord.local.");
      return;
    }
  }
  return process.env.DISCORD_BOT_TOKEN?.trim();
}

module.exports = {
  isDiscordControl,
  isLocalHost,
  loadLocalDiscordConfig,
  redactDiscordError,
  sendDiscordControl,
};
