const { once } = require("node:events");
const {
  ApplicationIntegrationType,
  ChannelType,
  Client,
  Events,
  GatewayIntentBits,
  InteractionContextType,
  MessageFlags,
  OAuth2Scopes,
  PermissionFlagsBits,
  SlashCommandBuilder,
} = require("discord.js");
const { readRecallSourceIds } = require("./client");
const { redactDiscordError } = require("./controls");
const { recallToTownSquare } = require("./recall");

const voicePermissions = [
  PermissionFlagsBits.ViewChannel,
  PermissionFlagsBits.Connect,
  PermissionFlagsBits.MoveMembers,
];

const linkCommand = new SlashCommandBuilder()
  .setName("townsquare")
  .setDescription("Connect a Townsquare game to Discord")
  .setContexts(InteractionContextType.Guild)
  .setIntegrationTypes(ApplicationIntegrationType.GuildInstall)
  .setDefaultMemberPermissions(PermissionFlagsBits.ManageGuild)
  .addSubcommand((subcommand) =>
    subcommand
      .setName("link")
      .setDescription("Link a hosted game to this Discord server")
      .addStringOption((option) =>
        option
          .setName("code")
          .setDescription("Private link code from the Storyteller menu")
          .setRequired(true),
      ),
  );

function linkGame(interaction, gameLinks) {
  if (
    !interaction.inCachedGuild() ||
    !interaction.memberPermissions?.has(PermissionFlagsBits.ManageGuild)
  ) {
    return "You need the Manage Server permission to link a game.";
  }
  const voice = interaction.member.voice.channel;
  if (
    voice?.type !== ChannelType.GuildVoice ||
    voice.guildId !== interaction.guildId
  ) {
    return "Join the voice channel you want to use as Town Square in this Discord server, then run /townsquare link again.";
  }
  const bot = interaction.guild.members.me;
  if (!bot || !voice.permissionsFor(bot)?.has(voicePermissions)) {
    return "Give the bot View Channel, Connect, and Move Members in your voice channel.";
  }
  return gameLinks.link(interaction.options.getString("code", true), {
    guildId: interaction.guildId,
    guildName: interaction.guild.name,
    townSquareId: voice.id,
    townSquareName: voice.name,
  });
}

function startLinkBot(token, gameLinks) {
  const client = new Client({
    intents: [GatewayIntentBits.Guilds, GatewayIntentBits.GuildVoiceStates],
  });
  const reportError = (error) =>
    console.warn(`Discord game linking: ${redactDiscordError(error)}`);
  client.on(Events.Error, reportError);
  client.on(Events.InteractionCreate, async (interaction) => {
    if (
      !interaction.isChatInputCommand() ||
      interaction.commandName !== "townsquare" ||
      interaction.options.getSubcommand(false) !== "link"
    ) {
      return;
    }
    let content;
    try {
      content = linkGame(interaction, gameLinks);
    } catch (error) {
      reportError(error);
      content = "Could not link the game. Check the Townsquare server logs.";
    }
    try {
      await interaction.reply({
        content,
        flags: MessageFlags.Ephemeral,
        allowedMentions: { parse: [] },
      });
    } catch (error) {
      reportError(error);
    }
  });

  async function connect() {
    let inviteUrl;
    try {
      await Promise.all([
        once(client, Events.ClientReady, {
          signal: AbortSignal.timeout(30 * 1000),
        }),
        client.login(token),
      ]);
      inviteUrl = client.generateInvite({
        scopes: [OAuth2Scopes.Bot, OAuth2Scopes.ApplicationsCommands],
        permissions: voicePermissions,
      });
      await client.application.commands.create(linkCommand);
      gameLinks.setBotStatus({ inviteUrl });
      console.log(
        "Discord game linking ready. Use /townsquare link in Discord.",
      );
    } catch (error) {
      reportError(error);
      gameLinks.setBotStatus({
        inviteUrl,
        message:
          "Discord game linking is unavailable. Check the session server logs.",
      });
      await client.destroy();
    }
  }
  void connect();
  return {
    async recall({ guildId, townSquareId }) {
      const guild = client.guilds.cache.get(guildId);
      if (!client.isReady() || !guild?.available) {
        throw new Error("The bot could not access the linked Discord server.");
      }
      return recallToTownSquare(guild, {
        townSquareId,
        sourceIds: readRecallSourceIds(),
      });
    },
    stop: () => client.destroy(),
  };
}

module.exports = { linkGame, startLinkBot };
