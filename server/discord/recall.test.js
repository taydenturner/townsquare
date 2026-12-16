const assert = require("node:assert/strict");
const { mock, test } = require("node:test");
const { ChannelType, PermissionsBitField } = require("discord.js");
const { recallToTownSquare } = require("./recall");

const townSquareId = "town-square";
const sourceIds = ["breakout-a", "breakout-b"];

function voiceState(
  id,
  channelId,
  { bot = false, move = async () => {} } = {},
) {
  return {
    id,
    channelId,
    member: { user: { bot } },
    setChannel: mock.fn(move),
  };
}

function testGuild(...states) {
  const channels = [townSquareId, ...sourceIds, "unrelated"].map((id) => [
    id,
    {
      name: id,
      type: ChannelType.GuildVoice,
      permissionsFor: () =>
        new PermissionsBitField(["ViewChannel", "MoveMembers", "Connect"]),
    },
  ]);
  return {
    name: "Test guild",
    members: { me: {} },
    channels: { cache: new Map(channels) },
    voiceStates: { cache: new Map(states.map((state) => [state.id, state])) },
  };
}

test("recalls only people connected to the configured breakout channels", async () => {
  const alice = voiceState("alice", sourceIds[0]);
  const bob = voiceState("bob", sourceIds[1]);
  const waiting = voiceState("waiting", townSquareId);
  const unrelated = voiceState("other-user", "unrelated");
  const disconnected = voiceState("offline", null);
  const bot = voiceState("bot", sourceIds[0], { bot: true });
  const guild = testGuild(alice, bob, waiting, unrelated, disconnected, bot);

  const result = await recallToTownSquare(guild, { townSquareId, sourceIds });

  assert.deepEqual(result, {
    planned: [],
    moved: ["alice", "bob"],
    skipped: ["bot"],
    failed: [],
  });
  for (const player of [alice, bob]) {
    assert.deepEqual(player.setChannel.mock.calls[0].arguments, [
      townSquareId,
      "Townsquare recall",
    ]);
    assert.equal(player.setChannel.mock.callCount(), 1);
  }
  for (const untouched of [waiting, unrelated, disconnected, bot]) {
    assert.equal(untouched.setChannel.mock.callCount(), 0);
  }
});

test("previews the selected members without moving them", async () => {
  const alice = voiceState("alice", sourceIds[0]);
  const result = await recallToTownSquare(testGuild(alice), {
    townSquareId,
    sourceIds,
    dryRun: true,
  });

  assert.deepEqual(result.planned, ["alice"]);
  assert.equal(alice.setChannel.mock.callCount(), 0);
});

test("rechecks whether a player is still in the game channels and continues after a failed move", async () => {
  const departed = voiceState("departed", sourceIds[0]);
  const denied = voiceState("denied", sourceIds[0], {
    async move() {
      departed.channelId = "unrelated";
      throw new Error("Missing Access");
    },
  });
  const succeeds = voiceState("succeeds", sourceIds[1]);
  const guild = testGuild(denied, departed, succeeds);

  const result = await recallToTownSquare(guild, { townSquareId, sourceIds });

  assert.deepEqual(result.moved, ["succeeds"]);
  assert.deepEqual(result.skipped, ["departed"]);
  assert.deepEqual(result.failed, [{ id: "denied", reason: "Missing Access" }]);
  assert.equal(departed.setChannel.mock.callCount(), 0);
});

test("fails before moving anyone if the bot cannot connect to Town Square", async () => {
  const alice = voiceState("alice", sourceIds[0]);
  const guild = testGuild(alice);
  guild.channels.cache.get(townSquareId).permissionsFor = () =>
    new PermissionsBitField(["ViewChannel", "MoveMembers"]);

  await assert.rejects(
    recallToTownSquare(guild, { townSquareId, sourceIds }),
    /missing Connect/,
  );
  assert.equal(alice.setChannel.mock.callCount(), 0);
});

test("rejects a source channel that does not belong to the configured server", async () => {
  const alice = voiceState("alice", sourceIds[0]);
  const guild = testGuild(alice);

  await assert.rejects(
    recallToTownSquare(guild, {
      townSquareId,
      sourceIds: [sourceIds[0], "different-server"],
    }),
    /different-server is not a voice channel in Test guild/,
  );
  assert.equal(alice.setChannel.mock.callCount(), 0);
});
