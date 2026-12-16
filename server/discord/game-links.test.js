const assert = require("node:assert/strict");
const { EventEmitter } = require("node:events");
const { mkdtempSync, rmSync, rmdirSync } = require("node:fs");
const { tmpdir } = require("node:os");
const { join } = require("node:path");
const { mock, test } = require("node:test");
const { ChannelType, PermissionFlagsBits } = require("discord.js");
const { createGameLinks } = require("./game-links");
const { linkGame } = require("./link-bot");

const localOrigin = "http://localhost:8080";
const destination = {
  guildId: "discord-server-1",
  guildName: "Test Server",
  townSquareId: "main-voice",
  townSquareName: "Town Square",
};

let nextChannel = 0;

function socket(playerId = "host", identity = {}) {
  const ws = new EventEmitter();
  return Object.assign(
    ws,
    {
      playerId,
      channel: "game-" + nextChannel++,
      hostId: "storyteller",
      readyState: 1,
      OPEN: 1,
      state: null,
      send(data) {
        const [command, state] = JSON.parse(data);
        assert.equal(command, "discord:link-state");
        this.state = state;
      },
    },
    identity,
  );
}

test("issues private codes only to local Storytellers and consumes the code on link", () => {
  const links = createGameLinks();
  const guest = socket("guest");
  const remoteHost = socket();
  const host = socket();
  const otherHost = socket();
  links.announce(guest, localOrigin);
  links.announce(remoteHost, "http://localhost.example.com:8080");
  links.announce(host, localOrigin);
  links.announce(otherHost, localOrigin);
  links.renew(guest);

  assert.equal(guest.state, null);
  assert.equal(remoteHost.state, null);
  const code = host.state.code;
  assert.match(code, /^[a-f0-9]{16}$/);
  assert.notEqual(code, otherHost.state.code);

  links.setBotStatus({ inviteUrl: "https://discord.com/oauth2/authorize" });
  assert.match(host.state.inviteUrl, /^https:\/\/discord\.com/);
  assert.equal(host.state.code, code);
  assert.match(links.link(code, destination), /Game linked/);
  assert.equal(host.state.code, null);
  assert.equal(host.state.guildName, destination.guildName);
  assert.equal(host.state.townSquareName, destination.townSquareName);
  assert.equal(otherHost.state.guildName, undefined);
  assert.match(links.link(code, destination), /already used/);
});

test("the link code only expires when replaced, used, or the game ends", (context) => {
  context.mock.timers.enable({ apis: ["Date"] });
  const links = createGameLinks();
  const host = socket();
  links.announce(host, localOrigin);
  const firstCode = host.state.code;
  links.renew(host);
  const secondCode = host.state.code;
  assert.notEqual(firstCode, secondCode);
  assert.match(links.link(firstCode, destination), /invalid/);
  context.mock.timers.tick(60 * 60 * 1000);
  assert.match(links.link(secondCode, destination), /Game linked/);
  assert.equal(links.end(host), true);
  const newGame = socket();
  links.announce(newGame, localOrigin);
  const endCode = newGame.state.code;
  assert.equal(links.end(newGame), true);
  assert.match(links.link(endCode, destination), /invalid/);
});

test("a Discord server has one active game until the Storyteller ends it", () => {
  const links = createGameLinks();
  const firstHost = socket();
  const secondHost = socket();
  const thirdHost = socket();
  links.announce(firstHost, localOrigin);
  links.announce(secondHost, localOrigin);
  links.announce(thirdHost, localOrigin);
  assert.match(links.link(firstHost.state.code, destination), /Game linked/);
  assert.match(
    links.link(thirdHost.state.code, {
      ...destination,
      guildId: "discord-server-2",
    }),
    /Game linked/,
  );

  const spareCode = secondHost.state.code;
  assert.match(links.link(spareCode, destination), /already linked/);
  firstHost.readyState = 3;
  firstHost.emit("close");
  assert.match(links.link(spareCode, destination), /already linked/);
  const returningHost = socket("host", {
    channel: firstHost.channel,
    hostId: firstHost.hostId,
  });
  links.announce(returningHost, localOrigin);
  assert.equal(returningHost.state.guildName, destination.guildName);
  assert.equal(links.end(returningHost), true);
  assert.match(links.link(spareCode, destination), /Game linked/);
});

test("the same Storyteller can resume a pending code and a link after server restart", (context) => {
  const directory = mkdtempSync(join(tmpdir(), "townsquare-game-links-"));
  const storageFile = join(directory, "games.json");
  context.after(() => {
    rmSync(storageFile, { force: true });
    rmSync(storageFile + ".tmp", { force: true });
    rmdirSync(directory);
  });
  const links = createGameLinks({ storageFile });
  const host = socket();
  links.announce(host, localOrigin);
  const { code } = host.state;
  const identity = { channel: host.channel, hostId: host.hostId };

  const restored = createGameLinks({ storageFile });
  const wrongHost = socket("host", { channel: host.channel, hostId: "other" });
  assert.equal(restored.announce(wrongHost, localOrigin), false);
  assert.equal(wrongHost.state, null);
  assert.equal(restored.end(wrongHost), false);
  const returningHost = socket("host", identity);
  restored.announce(returningHost, localOrigin);
  assert.equal(returningHost.state.code, code);
  assert.match(restored.link(code, destination), /Game linked/);

  const linked = createGameLinks({ storageFile });
  const linkedHost = socket("host", identity);
  linked.announce(linkedHost, localOrigin);
  assert.equal(linkedHost.state.guildName, destination.guildName);
  assert.equal(linked.end(linkedHost), true);
  const next = createGameLinks({ storageFile });
  const nextHost = socket("host", identity);
  next.announce(nextHost, localOrigin);
  assert.equal(nextHost.state.guildName, undefined);
  assert.notEqual(nextHost.state.code, code);
});

test("only the linked Storyteller can recall to the verified destination", async () => {
  const links = createGameLinks();
  const host = socket();
  const guest = socket("guest");
  const otherHost = socket();
  const runRecall = mock.fn(async () => ({
    moved: ["player-1"],
    skipped: [],
    failed: [],
  }));
  links.announce(host, localOrigin);
  links.announce(guest, localOrigin);
  links.announce(otherHost, localOrigin);
  await links.recall(host, runRecall);
  assert.equal(runRecall.mock.callCount(), 0);

  links.link(host.state.code, destination);
  await links.recall(guest, runRecall);
  await links.recall(otherHost, runRecall);
  assert.equal(runRecall.mock.callCount(), 0);

  const result = links.recall(host, runRecall);
  assert.equal(host.state.recalling, true);
  await links.recall(host, runRecall);
  await result;
  assert.equal(runRecall.mock.callCount(), 1);
  assert.deepEqual(runRecall.mock.calls[0].arguments, [destination]);
  assert.equal(host.state.recalling, false);
  assert.equal(host.state.recallResult, "Moved 1; skipped 0; failed 0.");
  assert.equal(otherHost.state.recallResult, undefined);
});

test("holds the Discord server until an in-flight recall finishes after End Game", async () => {
  const links = createGameLinks();
  const host = socket();
  const nextHost = socket();
  links.announce(host, localOrigin);
  links.announce(nextHost, localOrigin);
  links.link(host.state.code, destination);

  let complete;
  const pending = links.recall(
    host,
    () =>
      new Promise((resolve) => {
        complete = resolve;
      }),
  );
  assert.equal(links.end(host), true);
  host.readyState = 3;
  host.emit("close");
  assert.match(links.link(nextHost.state.code, destination), /already linked/);
  complete({ moved: [], failed: [], skipped: [] });
  await pending;
  assert.match(links.link(nextHost.state.code, destination), /Game linked/);
});

test("recall reports sanitized errors and allows a retry", async (context) => {
  const previousToken = process.env.DISCORD_BOT_TOKEN;
  const token = "fixture-token";
  process.env.DISCORD_BOT_TOKEN = token;
  context.after(() => {
    if (previousToken === undefined) delete process.env.DISCORD_BOT_TOKEN;
    else process.env.DISCORD_BOT_TOKEN = previousToken;
  });
  const links = createGameLinks();
  const host = socket();
  links.announce(host, localOrigin);
  links.link(host.state.code, destination);
  const runRecall = mock.fn(async () => {
    throw new Error(`The linked voice channel is unavailable. ${token}`);
  });
  await links.recall(host, runRecall);
  assert.equal(host.state.recalling, false);
  assert.match(host.state.recallResult, /linked voice channel is unavailable/);
  assert.doesNotMatch(host.state.recallResult, /fixture-token/);
  await links.recall(host, runRecall);
  assert.equal(runRecall.mock.callCount(), 2);
});

test("the slash command links the caller's voice channel after validating access", () => {
  const voice = {
    type: ChannelType.GuildVoice,
    guildId: destination.guildId,
    id: destination.townSquareId,
    name: destination.townSquareName,
    permissionsFor: () => ({ has: () => true }),
  };
  const interaction = {
    inCachedGuild: () => true,
    member: { voice: { channel: null } },
    memberPermissions: { has: () => false },
    guildId: destination.guildId,
    guild: { name: destination.guildName, members: { me: {} } },
    options: {
      getString: () => "test-code",
    },
  };
  const link = mock.fn(() => "Game linked");
  assert.match(linkGame(interaction, { link }), /Manage Server/);
  interaction.memberPermissions.has = (permission) =>
    permission === PermissionFlagsBits.ManageGuild;
  assert.match(linkGame(interaction, { link }), /Join the voice channel/);
  interaction.member.voice.channel = voice;
  voice.guildId = "different-server";
  assert.match(linkGame(interaction, { link }), /Join the voice channel/);
  voice.guildId = destination.guildId;
  voice.type = ChannelType.GuildStageVoice;
  assert.match(linkGame(interaction, { link }), /Join the voice channel/);
  voice.type = ChannelType.GuildVoice;
  voice.permissionsFor = () => ({ has: () => false });
  assert.match(linkGame(interaction, { link }), /Move Members/);
  assert.equal(link.mock.callCount(), 0);

  voice.permissionsFor = () => ({ has: () => true });
  assert.equal(linkGame(interaction, { link }), "Game linked");
  assert.deepEqual(link.mock.calls[0].arguments, ["test-code", destination]);
});
