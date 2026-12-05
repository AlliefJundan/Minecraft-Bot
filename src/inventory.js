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

  const isSlot = /^\d+$/.test(String(itemName));

  // Cari berdasarkan slot atau nama
  const item = isSlot
    ? bot.inventory.slots[Number(itemName)]
    : bot.inventory.items().find((item) => {
        const internalName = item.name.toLowerCase();
        const displayName = getItemName(item).toLowerCase();
        const searchName = String(itemName).toLowerCase();

        return (
          internalName === searchName ||
          displayName === searchName ||
          displayName.includes(searchName)
        );
      });

  if (!item) {
    console.log(
      `[${username}] ${isSlot ? "Slot" : "Item"} "${itemName}" tidak ditemukan.`,
    );
    return;
  }

  const dropAmount = amount === undefined ? item.count : Number(amount);

  if (!Number.isInteger(dropAmount) || dropAmount < 1) {
    console.log("Jumlah item tidak valid.");
    return;
  }

  if (dropAmount > item.count) {
    console.log(
      `[${username}] Jumlah melebihi stack yang tersedia (${item.count}).`,
    );
    return;
  }

  try {
    console.log(
      `[${username}] Membuang ${dropAmount}x ${getItemName(item)} dari slot ${item.slot}...`,
    );

    await bot.toss(item.type, item.metadata, dropAmount);

    console.log(`[${username}] Berhasil membuang item.`);
  } catch (err) {
    console.log(`[${username}] Gagal membuang item: ${err.message}`);
  }
}


module.exports = { showInventory, dropItem };
