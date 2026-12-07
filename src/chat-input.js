const { bots } = require("./state");
const { pauseChat, resumeChat } = require("./output");
const { getUsername } = require("./utils");
const { sendChat } = require("./bot");

let chatInputStage = null;

// ==========================================
// INPUT CHAT MODE
// ==========================================

function startChatInput() {
  pauseChat();

  chatInputStage = {
    step: "username",
    username: null,
  };

  console.log("\n========== CHAT MODE ==========");
  console.log("Masukkan nama bot:");
}

async function handleChatInput(input) {
  if (!chatInputStage) return false;

  // Memasukkan nama bot
  if (chatInputStage.step === "username") {
    const username = getUsername(input.trim());

    if (!username) {
      console.log("Nama bot tidak ditemukan.");
      console.log("Masukkan nama bot yang benar:");

      return true;
    }

    const bot = bots[username];

    if (!bot || !bot.player) {
      console.log(`[${username}] Bot belum online.`);
      chatInputStage = null;
      resumeChat();

      return true;
    }

    chatInputStage.username = username;
    chatInputStage.step = "message";

    console.log(`Bot dipilih: ${username}`);
    console.log("Masukkan isi chat:");

    return true;
  }

  // Memasukkan isi chat
  if (chatInputStage.step === "message") {
    const username = chatInputStage.username;
    const bot = bots[username];

    if (bot && bot.player) {
      await sendChat(username, input);
    }

    chatInputStage = null;

    console.log("========== CHAT SELESAI ==========\n");

    resumeChat();

    return true;
  }

  return false;
}

// Dipakai command handler untuk cek apakah sedang mode chat
function isChatInputActive() {
  return chatInputStage !== null;
}

function getChatStage() {
  return chatInputStage ? { ...chatInputStage } : null;
}

// Membatalkan mode chat (dipakai antarmuka web agar tidak terjebak)
function cancelChatInput() {
  if (!chatInputStage) return false;

  chatInputStage = null;

  console.log("========== CHAT DIBATALKAN ==========\n");

  resumeChat();

  return true;
}

module.exports = {
  startChatInput,
  handleChatInput,
  isChatInputActive,
  getChatStage,
  cancelChatInput,
};
