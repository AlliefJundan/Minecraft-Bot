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

// Mengubah alasan kick/pesan chat (string, JSON, atau NBT ala 1.20.3+) menjadi teks biasa
function unwrapNbt(v) {
  if (Array.isArray(v)) return v.map(unwrapNbt);

  if (v && typeof v === "object") {
    if (typeof v.type === "string" && "value" in v && Object.keys(v).length <= 2) {
      const inner = v.value;

      if (v.type === "list" && inner && Array.isArray(inner.value)) return inner.value.map(unwrapNbt);
      if (v.type === "compound" && inner && typeof inner === "object") {
        return Object.fromEntries(Object.entries(inner).map(([k, x]) => [k, unwrapNbt(x)]));
      }

      return unwrapNbt(inner);
    }

    return Object.fromEntries(Object.entries(v).map(([k, x]) => [k, unwrapNbt(x)]));
  }

  return v;
}

function flattenChat(v, depth = 0) {
  if (v == null || depth > 20) return "";
  if (typeof v === "string") return v;
  if (typeof v === "number" || typeof v === "boolean") return String(v);
  if (Array.isArray(v)) return v.map((x) => flattenChat(x, depth + 1)).join("");

  let out = "";

  if (v.text !== undefined) out += flattenChat(v.text, depth + 1);
  else if (v.translate !== undefined) {
    out += String(v.translate);
    if (v.with) out += " " + flattenChat(v.with, depth + 1);
  }

  if (v.extra) out += flattenChat(v.extra, depth + 1);

  return out;
}

function chatToText(reason) {
  try {
    let v = reason;

    if (typeof v === "string") {
      const t = v.trim();

      if (t[0] !== "{" && t[0] !== "[") return t.replace(/§./g, "");

      v = JSON.parse(t);
    }

    const text = flattenChat(unwrapNbt(v)).replace(/§./g, "").trim();

    return text;
  } catch {
    return String(reason);
  }
}

module.exports = {
  chatToText, sleep, reserveStart, getUsername, getItemName };
