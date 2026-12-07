const { bots } = require("./state");
const { getItemName } = require("./utils");

// ==========================================
// INVENTORY
// ==========================================

function showInventory(username) {
  const bot = bots[username];

  if (!bot || !bot.player) {
    console.log(`[${username}] Bot belum online.`);
    return;
  }

  const items = bot.inventory.items();

  console.log("");
  console.log("========================================");
  console.log(`[${username}] INVENTORY`);
  console.log("========================================");

  if (items.length === 0) {
    console.log("Inventory kosong.");
  } else {
    items.forEach((item) => {
      const displayName = getItemName(item);

      console.log(
        `Slot ${item.slot}: ${item.count}x ${displayName} || ${item.name}`,
      );
    });
  }

  console.log("========================================");
  console.log(`Total jenis item: ${items.length}`);
  console.log("========================================");
}

// ==========================================
// DROP ITEM
// ==========================================

async function dropItem(username, itemName, amount) {
  const bot = bots[username];

  if (!bot || !bot.player) {
    console.log(`[${username}] Bot belum online.`);
    return;
  }

  // Jangan sampai salah mengklik slot menu GUI
  if (bot.currentWindow) {
    console.log(`[${username}] Tutup menu GUI terlebih dahulu sebelum drop.`);
    return;
  }

  const isSlot = /^\d+$/.test(String(itemName));

  const item = isSlot
    ? bot.inventory.slots[Number(itemName)]
    : bot.inventory.items().find((item) => {
        const searchName = String(itemName).toLowerCase();

        return (
          item.name.toLowerCase() === searchName ||
          getItemName(item).toLowerCase().includes(searchName)
        );
      });

  if (!item) {
    console.log(`[${username}] Item atau slot "${itemName}" tidak ditemukan.`);
    return;
  }

  const dropAmount = amount === undefined || amount === null
    ? item.count
    : Number(amount);

  if (!Number.isInteger(dropAmount) || dropAmount < 1) {
    console.log("Jumlah item tidak valid.");
    return;
  }

  if (dropAmount > item.count) {
    console.log(
      `[${username}] Jumlah melebihi stack yang tersedia (${item.count}).`
    );
    return;
  }

  const slot = item.slot;
  const itemNameDisplay = getItemName(item);
  const initialCount = item.count;

  try {
    console.log(
      `[${username}] Membuang ${dropAmount}x ${itemNameDisplay} dari slot ${slot}...`
    );

    // Mode 4, tombol 0 = membuang satu item dari slot
    for (let i = 0; i < dropAmount; i++) {
      await bot.clickWindow(slot, 0, 4);
    }

    // Beri waktu untuk menerima pembaruan inventory
    await new Promise((resolve) => setTimeout(resolve, 500));

    const remainingItem = bot.inventory.slots[slot];
    const remainingCount = remainingItem?.count || 0;
    const actualDropped = initialCount - remainingCount;

    if (actualDropped > 0) {
      console.log(
        `[${username}] Terbuang ${actualDropped}x ${itemNameDisplay}.`
      );
    } else {
      console.log(
        `[${username}] Belum terkonfirmasi ada item yang terbuang.`
      );
    }
  } catch (err) {
    console.log(`[${username}] Gagal membuang item: ${err.message}`);
  }
}



module.exports = { showInventory, dropItem };
