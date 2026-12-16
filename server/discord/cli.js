const { runRecall } = require("./client");
const { redactDiscordError } = require("./controls");

async function main() {
  const [, , mode, ...extra] = process.argv;
  if (extra.length || (mode !== undefined && mode !== "--dry-run")) {
    throw new Error("Usage: cli.js [--dry-run]");
  }
  const dryRun = mode === "--dry-run";
  const result = await runRecall({ dryRun });
  const completed = dryRun ? result.planned : result.moved;
  console.log(
    `${dryRun ? "Would move" : "Moved"} ${completed.length}; ` +
      `skipped ${result.skipped.length}; failed ${result.failed.length}.`,
  );
  if (completed.length) console.log(`Members: ${completed.join(", ")}`);
  for (const { id, reason } of result.failed) {
    console.error(`Member ${id}: ${redactDiscordError(reason)}`);
  }
  if (result.failed.length) process.exitCode = 1;
}

main().catch((error) => {
  console.error(redactDiscordError(error));
  process.exitCode = 1;
});
