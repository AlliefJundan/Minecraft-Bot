// ==========================================
// INFO DETAIL ITEM (lore, custom data, dll)
// Perintah:
//   info <bot> <slot>            -> slot dari perintah "inventory"
//   info <bot> <nama item>       -> cari berdasarkan nama
//   info <bot> menu <slot>       -> slot di menu GUI yang terbuka
//   tambahkan "raw" di akhir     -> tampilkan data mentah
// ==========================================

const NBT_TYPES = new Set([
  "end", "byte", "short", "int", "long", "float", "double", "string",
  "byteArray", "shortArray", "intArray", "longArray", "list", "compound",
]);

// Ubah format NBT {type, value} menjadi object biasa
function simplify(data) {
  if (Array.isArray(data)) return data.map(simplify);
  if (!data || typeof data !== "object") return data;

  if (NBT_TYPES.has(data.type) && "value" in data) {
    return simplify(data.value);
  }

  return Object.fromEntries(
    Object.entries(data).map(([key, value]) => [key, simplify(value)]),
  );
}

// Ubah text component (nama / lore) menjadi teks polos
function toText(component) {
  if (component === null || component === undefined) return "";

  if (typeof component === "string") {
    // Sebagian versi mengirim text component sebagai string JSON
    if (/^\s*[{["]/.test(component)) {
      try {
        return toText(JSON.parse(component));
      } catch {
        // bukan JSON, pakai apa adanya
      }
    }

    return component.replace(/§./g, "");
  }

  if (Array.isArray(component)) return component.map(toText).join("");
  if (typeof component !== "object") return String(component);

  let result = toText(component.text ?? component[""] ?? component.translate);

  if (component.with) result += ` ${[].concat(component.with).map(toText).join(" ")}`;
  if (component.extra) result += toText(component.extra);

  return result;
}

// Ambil semua data tambahan item
function readItemData(item) {
  let lore = [];
  const extra = {};

  // Minecraft 1.20.5 ke atas: components
  const components = item.componentMap
    ? [...item.componentMap.values()]
    : item.components || [];

  for (const component of components) {
    const data = simplify(component.data);

    if (component.type === "lore") {
      lore = [].concat(data ?? []).map(toText);
    } else if (component.type !== "custom_name") {
      extra[component.type] = data;
    }
  }

  // Minecraft 1.20.4 ke bawah: nbt
  if (item.nbt) {
    const { display, ...rest } = simplify(item.nbt) || {};

    if (display?.Lore) lore = [].concat(display.Lore).map(toText);

    Object.assign(extra, rest);
  }

  return { lore, extra };
}

function stringify(value) {
  return JSON.stringify(
    value,
    (key, v) => (typeof v === "bigint" ? v.toString() : v),
    2,
  );
}

function printItem(username, item, slotLabel, getItemName, raw) {
  console.log("");
  console.log("========================================");
  console.log(`[${username}] INFO ITEM - Slot ${slotLabel}`);
  console.log("========================================");
  console.log(`Nama   : ${getItemName(item)}`);
  console.log(`ID     : ${item.name}`);
  console.log(`Jumlah : ${item.count}`);

  if (raw) {
    console.log("\nDATA MENTAH:");
    console.log(
      stringify({
        components: item.components,
        removedComponents: item.removedComponents,
        nbt: item.nbt,
      }),
    );
  } else {
    const { lore, extra } = readItemData(item);

    console.log("\nDESKRIPSI (LORE):");
    console.log(lore.length ? lore.map((line) => `  ${line}`).join("\n") : "  (tidak ada)");
  }

  console.log("========================================");
}

function handleItemInfo(args, { bots, openWindows, getUsername, getItemName }) {
  const usage = "Gunakan: info botName1 36 / info botName1 menu 14 / info botName1 grass_block [raw]";
  const username = getUsername(args[1]);

  if (!username) {
    console.log(`Nama bot tidak ditemukan. ${usage}`);
    return;
  }

  const bot = bots[username];

  if (!bot || !bot.player) {
    console.log(`[${username}] Bot belum online.`);
    return;
  }

  let rest = args.slice(2);
  const raw = rest.at(-1)?.toLowerCase() === "raw";
  if (raw) rest = rest.slice(0, -1);

  const fromMenu = rest[0]?.toLowerCase() === "menu";
  if (fromMenu) rest = rest.slice(1);

  const query = rest.join(" ").replace(/^"|"$/g, "").toLowerCase();

  if (!query) {
    console.log(usage);
    return;
  }

  const window = openWindows[username];

  if (fromMenu && !window) {
    console.log(`[${username}] Tidak ada menu yang terbuka.`);
    return;
  }

  // Menu: nomor slot mulai dari 1 (sama seperti perintah click).
  // Inventory: nomor slot sama seperti yang tampil di perintah inventory.
  const entries = fromMenu
    ? window.slots.map((item, i) => ({ item, slot: i + 1 }))
    : bot.inventory.items().map((item) => ({ item, slot: item.slot }));

  const isNumber = /^\d+$/.test(query);

  const matches = entries.filter(({ item, slot }) => {
    if (!item) return false;
    if (isNumber) return slot === Number(query);

    return (
      item.name.toLowerCase() === query ||
      getItemName(item).toLowerCase().includes(query)
    );
  });

  if (!matches.length) {
    console.log(`[${username}] Item tidak ditemukan.`);
    return;
  }

  for (const { item, slot } of matches) {
    printItem(username, item, slot, getItemName, raw);
  }
}

module.exports = { handleItemInfo, readItemData, toText, simplify, stringify };
