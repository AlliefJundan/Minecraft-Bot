const { usernames } = require("./config");

// ==========================================
// HELPER
// ==========================================

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

// Memberi jarak antar-awal koneksi baru (login massal maupun reconnect),
// agar server tidak menolak koneksi beruntun dari IP yang sama.
let nextStartAt = 0;

async function reserveStart(spacingMs) {
  const now = Date.now();
  const slot = Math.max(now, nextStartAt);

  nextStartAt = slot + spacingMs;

  if (slot > now) await sleep(slot - now);
}

function getUsername(name) {
  return usernames.find(
    (username) => username.toLowerCase() === name?.toLowerCase(),
  );
}

function getItemName(item) {
  if (!item) return "Unknown Item";

  function readTextComponent(component) {
    if (!component) return "";

    const data = component.value || component;

    if (typeof data === "string") {
      return data;
    }

    if (Array.isArray(data)) {
      return data.map(readTextComponent).join("");
    }

    if (typeof data !== "object") {
      return "";
    }

    let result = "";

    // Ambil teks utama
    if (data.text) {
      result += data.text.value ?? "";
    }

    // Ambil teks tambahan (extra)
    if (data.extra) {
      const extra = data.extra.value;

      if (Array.isArray(extra)) {
        result += extra.map(readTextComponent).join("");
      } else if (extra?.value) {
        result += readTextComponent(extra);
      }
    }

    return result;
  }

  // Cari custom_name dari componentMap
  const customName = item.componentMap?.get("custom_name");

  if (customName) {
    const name = readTextComponent(customName.data).trim();

    if (name) {
      return name;
    }
  }

  // Fallback jika tidak ada custom name
  return item.displayName || item.name;
}

module.exports = { sleep, reserveStart, getUsername, getItemName };
