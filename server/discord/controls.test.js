const assert = require("node:assert/strict");
const { mock, test } = require("node:test");
const { createRecallControls } = require("./controls");

const key = "a".repeat(64);
const localOrigin = "http://localhost:8080";

function socket(playerId = "host") {
  const messages = [];
  return {
    playerId,
    readyState: 1,
    OPEN: 1,
    messages,
    send(data) {
      messages.push(JSON.parse(data));
    },
  };
}

test("advertises recall to the local host and rejects guest, remote, and invalid-key requests", async () => {
  const runRecall = mock.fn();
  const controls = createRecallControls({ key, runRecall });
  const guest = socket("player-1");
  const host = socket();
  controls.announce(guest, localOrigin);
  controls.announce(host, "http://localhost.example.com:8080");
  assert.deepEqual(guest.messages, []);
  assert.deepEqual(host.messages, []);
  controls.announce(host, localOrigin);
  assert.deepEqual(host.messages, [["discord:available", true]]);

  await controls.recall(guest, localOrigin, key);
  await controls.recall(host, "http://localhost.example.com:8080", key);
  await controls.recall(host, localOrigin, "b".repeat(64));

  assert.equal(runRecall.mock.callCount(), 0);
  assert.match(guest.messages[0][1], /local Storyteller only/);
  assert.match(host.messages[1][1], /local Storyteller only/);
  assert.match(host.messages[2][1], /key is incorrect/);
});

test("allows one recall at a time and reports the result to the requesting host", async () => {
  let complete;
  const runRecall = mock.fn(
    () => new Promise((resolve) => (complete = resolve)),
  );
  const controls = createRecallControls({ key, runRecall });
  const firstHost = socket();
  const secondHost = socket();

  const pending = controls.recall(firstHost, localOrigin, key);
  await controls.recall(secondHost, localOrigin, key);
  complete({ moved: ["alice"], skipped: [], failed: [{ id: "bob" }] });
  await pending;

  assert.equal(runRecall.mock.callCount(), 1);
  assert.deepEqual(secondHost.messages, [
    ["discord:result", "A Discord recall is already running."],
  ]);
  assert.deepEqual(firstHost.messages, [
    ["discord:result", "Moved 1; skipped 0; failed 1."],
  ]);
});

test("reports a redacted backend error and releases the recall for a retry", async () => {
  const runRecall = mock.fn(async () => {
    throw new Error("private Discord error");
  });
  const describeError = mock.fn(() => "The bot could not connect.");
  const controls = createRecallControls({ key, runRecall, describeError });
  const host = socket();

  await controls.recall(host, localOrigin, key);
  await controls.recall(host, localOrigin, key);

  assert.equal(runRecall.mock.callCount(), 2);
  assert.equal(describeError.mock.callCount(), 2);
  assert.deepEqual(host.messages[0], [
    "discord:result",
    "Discord recall failed: The bot could not connect.",
  ]);
});
