// ==========================================
// AUTO RECONNECT
//
// - Bot yang terputus tanpa diperintah (exit) akan disambungkan lagi dan login ulang.
// - Jeda antar-percobaan naik bertahap (5, 10, 20, 40, 60 detik, lalu tetap 60).
// - Berhenti otomatis bila belum berhasil masuk dalam RECONNECT_GIVE_UP_MINUTES
//   (default 10 menit; 0 = tanpa batas).
// - Langsung berhenti bila alasannya tidak akan membaik dengan mencoba lagi
//   (banned, whitelist, login ganda, gagal autentikasi).
// - Dianggap pulih setelah bot bertahan RECONNECT_STABLE_SECONDS; bila terputus lagi
//   sebelum itu, hitungan waktu tidak diulang (mencegah loop terputus-masuk-terputus).
// ==========================================

const {
  AUTO_RECONNECT,
  RECONNECT_GIVE_UP_MINUTES,
  RECONNECT_BASE_DELAY_MS,
  RECONNECT_MAX_DELAY_MS,
  RECONNECT_STABLE_MS,
  usernames,
} = require("./config");
const { bots, botStatus } = require("./state");

const records = {};

function rec(username) {
  if (!records[username]) {
    records[username] = {
      wanted: false,      // pengguna menginginkan bot ini online
      outageStart: 0,     // awal gangguan saat ini
      attempt: 0,
      timer: null,
      nextAt: 0,
      attempting: false,
      stableTimer: null,
      kick: "",
      error: "",
      stopped: "",        // alasan reconnect dihentikan (untuk ditampilkan)
    };
  }

  return records[username];
}

const FATAL_KICK = /banned|\bban\b|blacklist|whitelist|logged in from another location|already (logged|online|connected)|duplicate|failed to verify|invalid session|unsupported|outdated/i;
const FATAL_ERROR = /invalid_grant|authorization_declined|expired_token|expired|xsts|xbox|not entitled|does not own/i;
const THROTTLE = /throttl|too fast|wait before|rate limit/i;

function giveUpMs() {
  return RECONNECT_GIVE_UP_MINUTES * 60000;
}

function deadline(r) {
  return RECONNECT_GIVE_UP_MINUTES > 0 && r.outageStart ? r.outageStart + giveUpMs() : 0;
}

function cancelTimer(r) {
  if (r.timer) clearTimeout(r.timer);

  r.timer = null;
  r.nextAt = 0;
}

function resetOutage(r) {
  cancelTimer(r);

  if (r.stableTimer) clearTimeout(r.stableTimer);

  r.stableTimer = null;
  r.outageStart = 0;
  r.attempt = 0;
}

function textOf(value) {
  if (typeof value === "string") return value;

  try {
    return JSON.stringify(value) ?? "";
  } catch {
    return String(value);
  }
}

// ------------------------------------------
// Dipanggil dari bot.js / login.js
// ------------------------------------------

function markWanted(username) {
  const r = rec(username);

  r.wanted = true;
  r.stopped = "";

  cancelTimer(r);
}

function noteKick(username, reason) {
  rec(username).kick = textOf(reason);
}

function noteError(username, err) {
  rec(username).error = String(err?.message ?? err);
}

// Pengguna menghentikan bot (exit) atau membatalkan reconnect
function stop(username, reason = "") {
  const r = rec(username);

  r.wanted = false;
  r.stopped = reason;

  resetOutage(r);
}

function giveUp(username, reason) {
  console.log(`[${username}] Auto reconnect dihentikan: ${reason}. Jalankan "login ${username}" untuk mencoba lagi manual.`);

  stop(username, reason);
}

// Login berhasil (dari loginBot)
function markStable(username) {
  const r = rec(username);

  r.wanted = true;
  r.stopped = "";

  cancelTimer(r);

  if (!r.outageStart) return;

  if (r.attempt > 0) {
    console.log(`[${username}] Berhasil tersambung kembali (percobaan #${r.attempt}).`);
  }

  if (r.stableTimer) clearTimeout(r.stableTimer);

  r.stableTimer = setTimeout(() => {
    r.outageStart = 0;
    r.attempt = 0;
    r.stableTimer = null;
  }, RECONNECT_STABLE_MS);
}

// Bot terputus (event "end" dari bot yang masih aktif)
function onBotEnded(username) {
  const r = rec(username);

  if (r.stableTimer) {
    clearTimeout(r.stableTimer);
    r.stableTimer = null;
  }

  const kick = r.kick;
  const error = r.error;

  r.kick = "";
  r.error = "";

  if (!AUTO_RECONNECT || !r.wanted) return;

  if (kick && FATAL_KICK.test(kick)) {
    giveUp(username, `server menolak bot (${kick.slice(0, 120)})`);
    return;
  }

  if (error && FATAL_ERROR.test(error)) {
    giveUp(username, `masalah autentikasi akun (${error.slice(0, 120)})`);
    return;
  }

  if (!r.outageStart) {
    r.outageStart = Date.now();
    r.attempt = 0;

    console.log(
      `[${username}] Terputus. Auto reconnect aktif: mencoba lagi dengan jeda bertahap, ${
        RECONNECT_GIVE_UP_MINUTES > 0
          ? `berhenti otomatis jika belum berhasil dalam ${RECONNECT_GIVE_UP_MINUTES} menit`
          : "tanpa batas waktu"
      }.`,
    );
  }

  schedule(username, kick);
}

// ------------------------------------------
// Penjadwalan
// ------------------------------------------

function schedule(username, kick = "") {
  const r = rec(username);

  if (r.timer || r.attempting || !r.wanted) return;

  const now = Date.now();
  const limit = deadline(r);

  if (limit && now >= limit) {
    giveUp(username, `tidak berhasil masuk dalam ${RECONNECT_GIVE_UP_MINUTES} menit`);
    return;
  }

  r.attempt += 1;

  let delay = Math.min(RECONNECT_BASE_DELAY_MS * 2 ** (r.attempt - 1), RECONNECT_MAX_DELAY_MS);

  if (THROTTLE.test(kick)) delay = Math.max(delay, 30000);

  delay *= 0.8 + Math.random() * 0.4;

  if (limit) delay = Math.min(delay, Math.max(0, limit - now));

  r.nextAt = now + delay;

  console.log(`[${username}] Percobaan reconnect #${r.attempt} dalam ${Math.round(delay / 1000)} detik...`);

  r.timer = setTimeout(() => attempt(username), delay);
}

async function attempt(username) {
  const r = rec(username);

  r.timer = null;
  r.nextAt = 0;

  if (!r.wanted) return;

  // Sudah ada koneksi baru (mis. pengguna login manual): tidak perlu mencoba lagi
  if (bots[username]) return;

  r.attempting = true;

  try {
    console.log(`[${username}] Menyambung ulang (percobaan #${r.attempt})...`);

    const { loginBot } = require("./login");
    const ok = await loginBot(username);
    const status = botStatus[username];

    // Gagal tetapi koneksinya menggantung: putuskan agar siklus berikutnya berjalan
    if (!ok && bots[username] && !status?.loggedIn && !status?.loggingIn) {
      try {
        bots[username].quit();
      } catch {
        // abaikan
      }
    }
  } catch (err) {
    console.log(`[${username}] Reconnect error: ${err.message}`);
  } finally {
    r.attempting = false;
  }

  // Jika koneksi gagal tanpa memicu event "end", jadwalkan percobaan berikutnya
  if (r.wanted && !bots[username] && !r.timer && r.outageStart) {
    schedule(username);
  }
}

// ------------------------------------------
// Informasi (web & perintah "reconnect")
// ------------------------------------------

function getInfo(username) {
  const r = records[username];

  if (!r) return null;

  if (r.outageStart && r.wanted && (r.timer || r.attempting)) {
    return {
      state: "retry",
      attempt: r.attempt,
      nextAt: r.nextAt || null,
      giveUpAt: deadline(r) || 0,
    };
  }

  if (r.stopped) return { state: "stopped", reason: r.stopped };

  return null;
}

function printStatus() {
  console.log("\n===== AUTO RECONNECT =====");
  console.log(
    AUTO_RECONNECT
      ? `Aktif. Berhenti otomatis: ${RECONNECT_GIVE_UP_MINUTES > 0 ? `${RECONNECT_GIVE_UP_MINUTES} menit` : "tanpa batas"}.`
      : "Nonaktif (AUTO_RECONNECT=0).",
  );

  for (const username of usernames) {
    const info = getInfo(username);
    const r = records[username];

    if (info?.state === "retry") {
      const wait = info.nextAt ? `, percobaan berikutnya ${Math.max(0, Math.round((info.nextAt - Date.now()) / 1000))} dtk lagi` : ", sedang menyambung";
      const left = info.giveUpAt ? `, berhenti dalam ${Math.max(0, Math.round((info.giveUpAt - Date.now()) / 1000))} dtk` : "";

      console.log(`${username}: menyambung ulang (percobaan #${info.attempt}${wait}${left})`);
    } else if (info?.state === "stopped") {
      console.log(`${username}: dihentikan (${info.reason || "oleh pengguna"})`);
    } else {
      console.log(`${username}: ${r?.wanted ? "siaga (akan menyambung ulang bila terputus)" : "tidak dipantau"}`);
    }
  }

  console.log("==========================\n");
}

module.exports = {
  markWanted,
  markStable,
  noteKick,
  noteError,
  onBotEnded,
  stop,
  getInfo,
  printStatus,
};
