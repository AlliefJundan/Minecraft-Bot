const { bots, botStatus, openWindows } = require("./state");
const { sleep, getItemName } = require("./utils");
const { toText } = require("./item-info");

// Menu yang dibuka lewat perintah "market" (tetap terbuka setelah klik)
const keepOpenMenus = {};

function containerSize(window) {
  return Number.isInteger(window.inventoryStart)
    ? window.inventoryStart
    : window.slots.length;
}

function windowTitleText(window) {
  try {
    return toText(window.title);
  } catch {
    return String(window.title ?? "");
  }
}

function describeSlot(item) {
  return item ? `${item.count}x ${getItemName(item)} (${item.name})` : null;
}

// ==========================================
// CLOSE MENU
// ==========================================

async function closeMenu(username) {
  const bot = bots[username];

  if (!bot || !bot.player) {
    console.log(`[${username}] Bot belum online.`);
    return;
  }

  if (!bot.currentWindow) {
    console.log(`[${username}] Tidak ada menu yang sedang terbuka.`);
    return;
  }

  try {
    bot.closeWindow(bot.currentWindow);

    console.log(`[${username}] Menu berhasil ditutup.`);
  } catch (err) {
    console.log(`[${username}] Gagal menutup menu: ${err.message}`);
  }
}

// ==========================================
// FIX GENS
// ==========================================

async function fixGens(bot, username) {
  if (!bot || !bot.player) {
    console.log(`[${username}] Bot belum online.`);
    return;
  }

  if (!botStatus[username]?.loggedIn) {
    console.log(`[${username}] Belum masuk Island.`);
    return;
  }

  const windowPromise = new Promise((resolve) => {
    const timeout = setTimeout(() => {
      bot.removeListener("windowOpen", onWindow);
      resolve(null);
    }, 10000);

    function onWindow(window) {
      clearTimeout(timeout);
      resolve(window);
    }

    bot.once("windowOpen", onWindow);
  });

  bot.chat("/fixgens");

  console.log(`[${username}] Membuka menu FixGens...`);

  const window = await windowPromise;

  if (!window) {
    console.log(`[${username}] Menu tidak terbuka.`);
    return;
  }

  await sleep(1000);

  const slot = 13;

  if (!window.slots[slot]) {
    console.log(`[${username}] Slot 14 kosong.`);
    return;
  }

  try {
    await bot.clickWindow(slot, 0, 0);

    console.log(`[${username}] Memilih slot 14.`);
  } catch (err) {
    console.log(`[${username}] Gagal klik: ${err.message}`);
  }
}

// ==========================================
// MARKET (kotak misteri)
// Menu tidak ditutup otomatis: item asli baru muncul setelah slot diklik.
// ==========================================

async function openMarket(bot, username) {
  if (!bot || !bot.player) {
    console.log(`[${username}] Bot belum online.`);
    return;
  }

  const windowPromise = new Promise((resolve) => {
    const timeout = setTimeout(() => {
      bot.removeListener("windowOpen", onWindow);
      resolve(null);
    }, 10000);

    function onWindow(window) {
      clearTimeout(timeout);
      resolve(window);
    }

    bot.once("windowOpen", onWindow);
  });

  bot.chat("/market");

  console.log(`[${username}] Membuka /market...`);

  const window = await windowPromise;

  if (!window) {
    console.log(`[${username}] Menu /market tidak terbuka.`);
    return;
  }

  keepOpenMenus[username] = window;

  console.log(
    `[${username}] /market terbuka. Menu tidak ditutup otomatis setelah klik; gunakan: close ${username}`,
  );
}

// ==========================================
// KLIK MENU
//   mode: "auto"  -> menu market tetap terbuka, menu lain ditutup setelah klik
//         "keep"  -> selalu tetap terbuka
//         "close" -> selalu ditutup setelah klik
// ==========================================

async function clickMenu(username, slotNumber, mode = "auto") {
  const bot = bots[username];

  if (!bot || !bot.player) {
    console.log(`[${username}] Bot belum online.`);
    return;
  }

  const window = openWindows[username];

  if (!window) {
    console.log(`[${username}] Tidak ada menu yang terbuka.`);
    return;
  }

  const slot = slotNumber - 1;

  if (!Number.isInteger(slot) || slot < 0 || slot >= window.slots.length) {
    console.log(`[${username}] Nomor slot tidak valid.`);
    return;
  }

  if (!window.slots[slot]) {
    console.log(`[${username}] Slot ${slotNumber} kosong.`);
    return;
  }

  const keepOpen =
    mode === "keep" ||
    (mode === "auto" &&
      (keepOpenMenus[username] === window || /market/i.test(windowTitleText(window))));

  try {
    const item = window.slots[slot];
    const size = containerSize(window);
    const before = window.slots.slice(0, size).map(describeSlot);

    console.log(
      `[${username}] Mengeklik slot ${slotNumber}: ${getItemName(item)}`,
    );

    await bot.clickWindow(slot, 0, 0);

    console.log(`[${username}] Klik berhasil.`);

    if (keepOpen) {
      // Beri waktu server mengganti isi slot (kotak misteri -> item asli)
      await sleep(1000);

      if (openWindows[username] !== window) {
        console.log(`[${username}] Server mengganti/menutup menu.`);
        return;
      }

      const changes = [];

      for (let i = 0; i < size; i++) {
        const now = describeSlot(window.slots[i]);

        if (now !== before[i]) {
          changes.push(`Slot ${i + 1}: ${before[i] ?? "(kosong)"} -> ${now ?? "(kosong)"}`);
        }
      }

      if (changes.length) {
        console.log(`[${username}] Perubahan di menu:`);
        changes.forEach((line) => console.log(line));
      } else {
        console.log(`[${username}] Menu tetap terbuka (belum ada perubahan isi).`);
      }

      return;
    }

    await sleep(500);

    if (bot.currentWindow === window) {
      bot.closeWindow(window);
    }
  } catch (err) {
    console.log(`[${username}] Gagal klik: ${err.message}`);
  }
}

module.exports = { fixGens, clickMenu, closeMenu, openMarket };
