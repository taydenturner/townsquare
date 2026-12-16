const { once } = require("node:events");
const { Client, Events, GatewayIntentBits } = require("discord.js");
const { recallToTownSquare } = require("./recall");

function readId(value, variable) {
  const id = value?.trim();
  if (!/^[1-9]\d{16,19}$/.test(id ?? "")) {
    throw new Error(`Set ${variable} to a Discord ID.`);
  }
  return id;
}

function redactDiscordError(error) {
  let message = error instanceof Error ? error.message : String(error);
  for (const secret of [
    process.env.DISCORD_BOT_TOKEN,
    process.env.DISCORD_RECALL_KEY,
  ]) {
    if (secret?.trim())
      message = message.replaceAll(secret.trim(), "[redacted]");
  }
  return message;
}

async function runRecall({ dryRun = false } = {}) {
  const token = process.env.DISCORD_BOT_TOKEN?.trim();
  if (!token) throw new Error("Set DISCORD_BOT_TOKEN in .env.discord.local.");

  const guildId = readId(process.env.DISCORD_GUILD_ID, "DISCORD_GUILD_ID");
  const townSquareId = readId(
    process.env.DISCORD_TOWN_SQUARE_CHANNEL_ID,
    "DISCORD_TOWN_SQUARE_CHANNEL_ID",
  );
  const sourceIds = (process.env.DISCORD_SOURCE_CHANNEL_IDS ?? "")
    .split(",")
    .map((id) => readId(id, "DISCORD_SOURCE_CHANNEL_IDS"));

  const client = new Client({
    intents: [GatewayIntentBits.Guilds, GatewayIntentBits.GuildVoiceStates],
  });

  try {
    await Promise.all([
      once(client, Events.ClientReady, { signal: AbortSignal.timeout(30_000) }),
      client.login(token),
    ]);
    const guild = client.guilds.cache.get(guildId);
    if (!guild?.available) {
      throw new Error(
        "The bot could not access the server in DISCORD_GUILD_ID.",
      );
    }
    return await recallToTownSquare(guild, { townSquareId, sourceIds, dryRun });
  } finally {
    await client.destroy();
  }
}

module.exports = { runRecall, redactDiscordError };
