const { openWindows } = require("./state");

// ==========================================
// SISTEM PAUSE TERMINAL
// ==========================================

let chatInputActive = false;
let chatInputStage = null;

let pausedMessages = [];
const MAX_PAUSED_MESSAGES = 500;

function isOutputPaused() {
  const menuOpen = Object.values(openWindows).some(Boolean);

  return chatInputActive || menuOpen;
}

function flushPausedMessages() {
  if (isOutputPaused()) return;

  if (pausedMessages.length === 0) return;

  console.log("\n========== PESAN TERTAHAN ==========");

  pausedMessages.forEach((message) => {
    console.log(message);
  });

  console.log("====================================\n");

  pausedMessages = [];
}

function updatePauseState(wasPaused) {
  const nowPaused = isOutputPaused();

  if (!wasPaused && nowPaused) {
    console.log("\n[TERMINAL] Output Minecraft dijeda.");
  }

  if (wasPaused && !nowPaused) {
    console.log("\n[TERMINAL] Output Minecraft dilanjutkan.");

    flushPausedMessages();
  }
}

function pauseChat() {
  const wasPaused = isOutputPaused();

  chatInputActive = true;

  updatePauseState(wasPaused);
}

function resumeChat() {
  const wasPaused = isOutputPaused();

  chatInputActive = false;

  updatePauseState(wasPaused);
}

function displayMessage(message) {
  if (isOutputPaused()) {
    if (pausedMessages.length < MAX_PAUSED_MESSAGES) {
      pausedMessages.push(message);
    }

    return;
  }

  console.log(message);
}

function getPausedCount() {
  return pausedMessages.length;
}

function isChatPaused() {
  return chatInputActive;
}

module.exports = { MAX_PAUSED_MESSAGES, getPausedCount, isChatPaused, isOutputPaused, updatePauseState, pauseChat, resumeChat, displayMessage };
