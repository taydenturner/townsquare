const { randomBytes } = require("crypto");
const { readFileSync, renameSync, writeFileSync } = require("fs");
const {
  isLocalHost,
  redactDiscordError,
  sendDiscordControl,
} = require("./controls");

function readGames(storageFile) {
  if (!storageFile) return new Map();
  try {
    return new Map(JSON.parse(readFileSync(storageFile, "utf8")));
  } catch (error) {
    if (error.code === "ENOENT") return new Map();
    throw error;
  }
}

function createGameLinks({ storageFile } = {}) {
  let games = readGames(storageFile);
  const recallingGuilds = new Set();
  let botStatus = { message: "Connecting to Discord…" };

  function saveGame(channel, game) {
    const next = new Map(games);
    if (game) next.set(channel, game);
    else next.delete(channel);
    if (storageFile) {
      const records = Array.from(next, ([channel, { owner, code, link }]) => [
        channel,
        { owner, code, link },
      ]);
      try {
        const temporaryFile = storageFile + ".tmp";
        writeFileSync(temporaryFile, JSON.stringify(records), { mode: 0o600 });
        renameSync(temporaryFile, storageFile);
      } catch (error) {
        console.warn(
          `Could not save Discord games: ${redactDiscordError(error)}`,
        );
        return false;
      }
    }
    games = next;
    return true;
  }

  function hostGame(ws) {
    const game = games.get(ws.channel);
    if (game?.socket === ws && ws.readyState === ws.OPEN) return game;
  }

  function sendState(game, message) {
    if (!game.socket) return;
    sendDiscordControl(game.socket, "discord:link-state", {
      ...botStatus,
      message: message || botStatus.message,
      code: game.code,
      guildName: game.link?.guildName,
      townSquareName: game.link?.townSquareName,
      recalling: game.recalling,
      recallResult: game.recallResult,
    });
  }

  function newCode() {
    let code;
    do {
      code = randomBytes(8).toString("hex");
    } while ([...games.values()].some((game) => game.code === code));
    return code;
  }

  return {
    announce(ws, origin) {
      if (ws.playerId !== "host") return true;
      const localHost = isLocalHost(ws, origin);
      let game = games.get(ws.channel);
      if (game && (!localHost || game.owner !== ws.hostId)) return false;
      if (!localHost || !ws.hostId) return true;

      if (!game) {
        game = { owner: ws.hostId, code: newCode(), socket: ws };
        if (!saveGame(ws.channel, game)) {
          sendState(
            { socket: ws },
            "Could not save the Discord game. Check the session server logs.",
          );
          return true;
        }
      }
      game.socket = ws;
      ws.once("close", () => {
        const current = games.get(ws.channel);
        if (current?.socket === ws) delete current.socket;
      });
      sendState(game);
      return true;
    },
    renew(ws) {
      const game = hostGame(ws);
      if (!game || game.link) return;
      const renewed = { ...game, code: newCode() };
      if (saveGame(ws.channel, renewed)) sendState(renewed);
      else sendState(game, "Could not save the new code. Try again.");
    },
    end(ws) {
      const game = hostGame(ws);
      if (!game) return false;
      if (saveGame(ws.channel, null)) return true;
      sendState(game, "Could not end the Discord game. Try again.");
      return false;
    },
    setBotStatus(status) {
      botStatus = status;
      for (const game of games.values()) sendState(game);
    },
    link(code, destination) {
      const normalized = code.trim().toLowerCase();
      const pending = [...games.entries()].find(
        ([, game]) => game.code === normalized,
      );
      if (!pending) {
        return "This link code is invalid or already used. Ask the Storyteller for the current code.";
      }
      if (
        recallingGuilds.has(destination.guildId) ||
        [...games.values()].some(
          ({ link }) => link?.guildId === destination.guildId,
        )
      ) {
        return "This Discord server is already linked to an active game.";
      }
      const [channel, game] = pending;
      const linked = { ...game, code: null, link: destination };
      if (!saveGame(channel, linked)) {
        return "Could not save the Discord link. Check the session server logs and try again.";
      }
      sendState(linked);
      return `Game linked to the voice channel #${destination.townSquareName}.`;
    },
    async recall(ws, runRecall) {
      const game = hostGame(ws);
      if (!game?.link || game.recalling) return;

      const { guildId } = game.link;
      recallingGuilds.add(guildId);
      game.recalling = true;
      game.recallResult = null;
      sendState(game);
      try {
        const { moved, skipped, failed } = await runRecall(game.link);
        game.recallResult = `Moved ${moved.length}; skipped ${skipped.length}; failed ${failed.length}.`;
      } catch (error) {
        game.recallResult = `Discord recall failed: ${redactDiscordError(
          error,
        )}`;
      } finally {
        recallingGuilds.delete(guildId);
        game.recalling = false;
        if (games.get(ws.channel) === game) sendState(game);
      }
    },
  };
}

module.exports = { createGameLinks };
