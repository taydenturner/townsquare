const { ChannelType } = require("discord.js");

function checkVoiceChannel(guild, channelId, botMember, permissions) {
  const channel = guild.channels.cache.get(channelId);
  if (channel?.type !== ChannelType.GuildVoice) {
    throw new Error(`${channelId} is not a voice channel in ${guild.name}.`);
  }

  const missing =
    channel.permissionsFor(botMember)?.missing(permissions) ?? permissions;
  if (missing.length) {
    throw new Error(
      `The bot is missing ${missing.join(", ")} in ${channel.name}.`,
    );
  }
}

async function recallToTownSquare(
  guild,
  { townSquareId, sourceIds, dryRun = false },
) {
  const sources = new Set(sourceIds);
  if (!sources.size || sources.has(townSquareId)) {
    throw new Error(
      "Configure at least one source channel distinct from Town Square.",
    );
  }

  const bot = guild.members.me ?? (await guild.members.fetchMe());
  const movePermissions = ["ViewChannel", "MoveMembers"];
  checkVoiceChannel(guild, townSquareId, bot, [...movePermissions, "Connect"]);
  for (const sourceId of sources) {
    checkVoiceChannel(guild, sourceId, bot, movePermissions);
  }

  const voiceStates = guild.voiceStates.cache;
  const candidates = Array.from(voiceStates.values())
    .filter(({ channelId }) => sources.has(channelId))
    .map(({ id }) => id);
  const result = { planned: [], moved: [], skipped: [], failed: [] };

  for (const id of candidates) {
    const initial = voiceStates.get(id);
    if (!sources.has(initial?.channelId)) {
      result.skipped.push(id);
      continue;
    }

    try {
      const member = initial.member ?? (await guild.members.fetch(id));
      const current = voiceStates.get(id);
      if (member.user.bot || !sources.has(current?.channelId)) {
        result.skipped.push(id);
        continue;
      }

      if (dryRun) {
        result.planned.push(id);
      } else {
        await current.setChannel(townSquareId, "Townsquare recall");
        result.moved.push(id);
      }
    } catch (error) {
      result.failed.push({ id, reason: error.message });
    }
  }

  return result;
}

module.exports = { recallToTownSquare };
