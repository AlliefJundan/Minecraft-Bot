/* AFK Bot Control — logika antarmuka.
   Berbicara dengan src/web.js lewat /api/* dan menerima log lewat Server-Sent Events. */
(() => {
  "use strict";

  const $ = (s, r = document) => r.querySelector(s);
  const $$ = (s, r = document) => [...r.querySelectorAll(s)];
  const esc = (s) =>
    String(s ?? "").replace(
      /[&<>"']/g,
      (c) =>
        ({
          "&": "&amp;",
          "<": "&lt;",
          ">": "&gt;",
          '"': "&quot;",
          "'": "&#39;",
        })[c],
    );

  const PAGES = [
    "dash",
    "login",
    "chat",
    "fix",
    "menu",
    "inv",
    "term",
    "cfg",
    "help",
  ];
  const MAX_TERM_LINES = 800;

  let S = null; // state terakhir dari server
  let names = []; // username bot
  let page = "dash";
  const sig = {}; // tanda perubahan agar DOM tidak dirender ulang tanpa perlu

  // ---------------------------------------------------------------
  // Util
  // ---------------------------------------------------------------

  // Koneksi: kosong = server yang sama dengan halaman ini (mode lokal)
  const store = {
    get(k) {
      try {
        return localStorage.getItem(k) ?? sessionStorage.getItem(k);
      } catch {
        return null;
      }
    },
    set(k, v, persist) {
      try {
        (persist ? localStorage : sessionStorage).setItem(k, v);
        (persist ? sessionStorage : localStorage).removeItem(k);
      } catch {
        /* penyimpanan diblokir */
      }
    },
    clear(...keys) {
      try {
        keys.forEach((k) => {
          localStorage.removeItem(k);
          sessionStorage.removeItem(k);
        });
      } catch {
        /* abaikan */
      }
    },
  };

  const isLocalHost = ["localhost", "127.0.0.1", "[::1]"].includes(
    location.hostname,
  );
  let API_BASE = (store.get("afk.api") || "").replace(/\/+$/, "");
  let TOKEN = store.get("afk.token") || "";

  const authHeaders = () => (TOKEN ? { Authorization: `Bearer ${TOKEN}` } : {});

  async function api(path, { method = "GET", body } = {}) {
    const res = await fetch(API_BASE + path, {
      method,
      headers: {
        "ngrok-skip-browser-warning": "true",
        ...(body ? { "Content-Type": "application/json" } : {}),
        ...authHeaders(),
      },
      body: body ? JSON.stringify(body) : undefined,
    });

    let data = null;

    try {
      data = await res.json();
    } catch {
      /* bukan JSON */
    }

    if (res.status === 401) openConnect("Token salah atau diperlukan.");

    if (!res.ok || (data && data.ok === false)) {
      throw new Error((data && data.error) || `HTTP ${res.status}`);
    }

    return data;
  }

  function toast(msg, kind = "info", ms = 2600) {
    const el = document.createElement("div");

    el.className = `toast toast-${kind}`;
    el.textContent = msg;
    $("#toasts").append(el);

    setTimeout(() => el.classList.add("out"), ms);
    setTimeout(() => el.remove(), ms + 300);
  }

  function changed(key, value) {
    const s = JSON.stringify(value);

    if (sig[key] === s) return false;

    sig[key] = s;
    return true;
  }

  const val = (sel) => $(sel)?.value ?? "";
  const botQuery = (name) => (name ? ` ${name}` : "");

  function setPage(p) {
    if (!PAGES.includes(p)) return;

    $(`#r-${p}`).checked = true;
    onPage(p);
  }

  function later(fn, ...delays) {
    delays.forEach((d) => setTimeout(fn, d));
  }

  // Kirim perintah ke server (sama seperti mengetik di terminal)
  async function run(command, { chatInput = false, goto = "" } = {}) {
    try {
      await api("/api/command", {
        method: "POST",
        body: { command, chatInput },
      });
      if (goto) setPage(goto);
      later(refreshState, 250, 1200);
    } catch (err) {
      toast(err.message, "err", 4000);
    }
  }

  // ---------------------------------------------------------------
  // Tampilan item (slot, warna)
  // ---------------------------------------------------------------

  function hue(str) {
    let h = 0;

    for (const c of String(str)) h = (h * 31 + c.charCodeAt(0)) >>> 0;

    return h % 360;
  }

  const itemColor = (it) => `hsl(${hue(it.name)} 42% 62%)`;
  const abbr = (it) =>
    Array.from((it.displayName || it.name).replace(/[^\p{L}\p{N}]/gu, ""))
      .slice(0, 2)
      .join("") || "?";

  function slotHtml(n, it, selected) {
    const sel = selected ? " is-selected" : "";

    if (!it)
      return `<button class="slot is-empty${sel}" type="button" data-slot="${n}" aria-label="Slot ${n} kosong"><span class="slot-n">${n}</span></button>`;

    const cnt = it.count > 1 ? `<span class="slot-c">${it.count}</span>` : "";

    return `<button class="slot${sel}" type="button" data-slot="${n}" title="${esc(it.displayName)} · ${esc(it.name)}" style="--c:${itemColor(it)}"><span class="slot-n">${n}</span><span class="slot-i">${esc(abbr(it))}</span>${cnt}</button>`;
  }

  function renderItemInfo(target, data) {
    const out = data.items
      .map(
        (it) => `
      <div class="item-info">
        <div class="item-head">
          <span class="swatch swatch-lg" style="--c:${itemColor(it)}"></span>
          <div><strong>${esc(it.displayName)}</strong><small class="mono dim">${esc(it.name)}</small></div>
          <span class="mono count">x${it.count}</span>
        </div>
        <dl>
          <dt>Slot</dt><dd class="mono">${it.slot}</dd>
          <dt>ID</dt><dd class="mono">${esc(it.name)}</dd>
          <dt>Jumlah</dt><dd class="mono">${it.count}</dd>
        </dl>
        <div class="info-lore">
          <h3 class="sub">Deskripsi (lore)</h3>
          ${it.lore.length ? it.lore.map((l) => `<p class="lore">${esc(l) || "&nbsp;"}</p>`).join("") : '<p class="dim">(tidak ada)</p>'}
        </div>
        <div class="info-raw">
          <h3 class="sub">Data mentah</h3>
          <pre class="code">${esc(it.raw)}</pre>
        </div>
      </div>`,
      )
      .join("");

    target.innerHTML = out;
  }

  // ---------------------------------------------------------------
  // State & render umum
  // ---------------------------------------------------------------

  const PILL = {
    ready: "ready",
    logging: "logging",
    online: "wait",
    wait: "wait",
    none: "none",
  };

  function fillBotSelects() {
    if (!changed("names", names)) return;

    $$("select[data-bots]").forEach((sel) => {
      const prev = sel.value;
      const all = sel.hasAttribute("data-all")
        ? '<option value="">Semua bot</option>'
        : "";

      sel.innerHTML =
        all +
        names
          .map((n) => `<option value="${esc(n)}">${esc(n)}</option>`)
          .join("");

      if ([...sel.options].some((o) => o.value === prev)) sel.value = prev;
    });
  }

  // Pilihan awal Inventory / Menu: bot pertama yang sudah online
  function pickDefaultBots() {
    for (const id of ["#inv-bot", "#menu-bot", "#chat-bot", "#login-bot"]) {
      const sel = $(id);

      if (sel.dataset.touched) continue;

      const first = S.bots.find((b) => b.online) || S.bots[0];

      if (first && sel.value !== first.name) sel.value = first.name;
    }
  }

  function renderTop() {
    const online = S.bots.filter((b) => b.online).length;
    const chip = $("#chip-online");

    chip.querySelector("span").textContent =
      `${online} / ${S.bots.length} online`;
    chip.querySelector(".dot").className = `dot ${online ? "ok" : ""}`;

    $("#st-online").innerHTML = `${online}<small>/ ${S.bots.length}</small>`;
    $("#st-ready").textContent = S.bots.filter(
      (b) => b.kind === "ready",
    ).length;
    $("#st-logging").textContent = S.bots.filter(
      (b) => b.kind === "logging",
    ).length;

    const menus = S.bots.filter((b) => b.window).length;

    $("#st-menu").textContent = menus;

    const bm = $("#badge-menu");
    bm.hidden = !menus;
    bm.textContent = menus;

    const bt = $("#badge-term");
    bt.hidden = !S.pausedCount;
    bt.textContent = S.pausedCount;

    const pc = $("#chip-pause");
    const reasons = [];

    if (S.pause.chat) reasons.push("mode chat");
    if (S.pause.menus.length) reasons.push("menu terbuka");

    pc.hidden = !S.paused;
    pc.querySelector("span").textContent =
      `Output dijeda · ${reasons.join(", ")}`;

    $("#srv-host").textContent = S.server.host || "(MC_HOST kosong)";
    $("#srv-port").textContent = `port ${S.server.port} · offline auth`;
    $("#srv-dot").classList.toggle("off", !online);
    $("#conn-label").textContent = API_BASE
      ? `Terhubung: ${API_BASE.replace(/^https?:\/\//, "")}`
      : "Server lokal";
  }

  const safeUrl = (u) =>
    /^https:\/\/[^\s"'<>]+$/.test(u || "")
      ? u
      : "https://www.microsoft.com/link";

  function renderMsa() {
    const list = S.bots.filter((b) => b.msa);

    if (
      !changed(
        "msa",
        list.map((b) => [b.name, b.msa.code]),
      )
    )
      return;

    $("#msa-banners").innerHTML = list
      .map(
        (b) => `
      <div class="banner banner-info"><svg><use href="#i-info"/></svg>
        <div><strong>Login Microsoft untuk ${esc(b.name)}:</strong> buka <a href="${esc(safeUrl(b.msa.uri))}" target="_blank" rel="noopener noreferrer">${esc(safeUrl(b.msa.uri))}</a> lalu masukkan kode <code class="msa-code">${esc(b.msa.code)}</code>. Hanya perlu sekali; token tersimpan di folder <code>.auth</code>.</div>
      </div>`,
      )
      .join("");
  }

  function renderBots() {
    if (
      !changed(
        "cards",
        S.bots.map((b) => [
          b.name,
          b.auth,
          b.kind,
          b.label,
          b.spawned,
          b.loggedIn,
          b.loggingIn,
          b.exists,
          b.online,
          !!b.window,
        ]),
      )
    )
      return;

    $("#bot-grid").innerHTML = S.bots
      .map((b) => {
        const flag = (on, label) =>
          `<li class="flag ${on ? "on" : ""}"><i></i>${label}</li>`;
        const busy = b.loggedIn || b.loggingIn;

        return `
      <article class="bot-card bot-${b.kind}">
        <header>
          <div class="avatar" aria-hidden="true">${esc(b.name[0].toUpperCase())}</div>
          <div class="bot-id"><h3>${esc(b.name)} <span class="auth auth-${b.auth === "microsoft" ? "ms" : "off"}">${b.auth === "microsoft" ? "online" : "offline"}</span></h3><span class="pill pill-${PILL[b.kind]}"><i></i>${esc(b.label)}</span></div>
        </header>
        <ul class="flags">${flag(b.spawned, "spawned")}${flag(b.loggedIn, "loggedIn")}${flag(b.loggingIn, "loggingIn")}</ul>
        <div class="bot-actions" data-bot="${esc(b.name)}">
          <button class="btn btn-sm btn-primary" type="button" data-act="login" ${busy ? "disabled" : ""}>Login</button>
          <button class="btn btn-sm" type="button" data-act="chat" ${b.online ? "" : "disabled"}>Chat</button>
          <button class="btn btn-sm" type="button" data-act="inv" ${b.online ? "" : "disabled"}>Inventory</button>
          <button class="btn btn-sm" type="button" data-act="fix" ${b.loggedIn ? "" : "disabled"}>FixGens</button>
          <button class="btn btn-sm btn-danger-ghost" type="button" data-act="exit" ${b.exists ? "" : "disabled"}>Exit</button>
        </div>
      </article>`;
      })
      .join("");
  }

  // ---------------------------------------------------------------
  // Kemajuan login / fixgens (dibaca dari log)
  // ---------------------------------------------------------------

  const loginDone = {}; // jumlah langkah login yang selesai per bot
  const fixState = {}; // { done, fail, active }
  let fixLast = "";

  function trackProgress(line) {
    const m = line.match(/^\[([^\]]+)\]\s?(.*)$/);

    if (!m || !names.includes(m[1])) return;

    const [, bot, msg] = m;

    if (/Menghubungkan ke server/.test(msg)) loginDone[bot] = 0;
    else if (/Berhasil spawn/.test(msg))
      loginDone[bot] = Math.max(loginDone[bot] || 0, 1);
    else if (/Mengirim login/.test(msg)) loginDone[bot] = 1;
    else if (/Menuju Tycoon/.test(msg)) loginDone[bot] = 2;
    else if (/Membuka Island/.test(msg)) loginDone[bot] = 3;
    else if (/Selesai login dan masuk Island/.test(msg)) loginDone[bot] = 4;
    else if (/Login gagal|Terputus dari server/.test(msg)) loginDone[bot] = 0;

    if (/Membuka menu FixGens/.test(msg)) {
      fixState[bot] = { done: 1, fail: -1, active: true };
      fixLast = bot;
    } else if (fixState[bot]?.active) {
      const f = fixState[bot];

      fixLast = bot;

      if (/MENU TERBUKA/.test(msg) && f.done === 1) f.done = 2;
      else if (/Memilih slot 14/.test(msg)) {
        f.done = 4;
        f.active = false;
      } else if (/Menu tidak terbuka/.test(msg)) {
        f.fail = 1;
        f.active = false;
      } else if (/Slot 14 kosong|Gagal klik/.test(msg)) {
        f.fail = 3;
        f.active = false;
      }
    }

    if (
      /^Belum masuk Island|^Bot belum online/.test(msg) &&
      !fixState[bot]?.active
    ) {
      // hanya relevan jika fixgens baru dipanggil; tampilkan sebagai gagal di langkah 1
      if (fixLast === bot || !fixState[bot]) {
        fixState[bot] = { done: 0, fail: 0, active: false };
        fixLast = bot;
      }
    }

    renderLogin();
    renderFix();
  }

  function stepsHtml(base, doneCount, failIdx, running) {
    return base
      .map((s, i) => {
        let cls = "";

        if (failIdx === i) cls = "fail";
        else if (i < doneCount) cls = "done";
        else if (i === doneCount && running) cls = "run";

        return s.replace("<li>", `<li class="${cls}">`);
      })
      .join("");
  }

  const LOGIN_STEPS = $$("#login-steps li").map((li) => li.outerHTML);
  const FIX_STEPS = $$("#fix-steps li").map((li) => li.outerHTML);

  const LOGIN_LABEL = [
    "Menunggu spawn…",
    "Mengirim /login…",
    "Menuju Tycoon…",
    "Membuka Island…",
  ];

  function loginProgress(b) {
    if (b.kind === "ready") return 4;
    if (b.kind === "logging") return Math.min(loginDone[b.name] || 0, 3);
    if (b.kind === "online") return 1;

    return 0;
  }

  function renderLogin() {
    if (!S) return;

    $("#login-run").hidden = !S.loginAllRunning;

    const q = S.bots.map((b) => {
      const done = loginProgress(b);
      let cls = "q-wait";
      let label = b.label;

      if (b.kind === "ready") {
        cls = "q-done";
        label = "Selesai";
      } else if (b.kind === "logging") {
        cls = "q-run";
        label = LOGIN_LABEL[done];
      } else if (b.kind === "online") label = "Online, belum login";
      else if (b.kind === "wait") label = "Menghubungkan…";
      else label = S.loginAllRunning ? "Antre" : "Belum dibuat";

      return { name: b.name, cls, pct: (done / 4) * 100, label };
    });

    if (changed("queue", q)) {
      $("#queue").innerHTML = q
        .map(
          (r) => `
        <li class="q-row ${r.cls}"><span class="q-name">${esc(r.name)}</span><div class="bar"><div style="width:${r.pct}%"></div></div><span class="q-label">${esc(r.label)}</span></li>`,
        )
        .join("");
    }

    const sel = S.bots.find((b) => b.name === val("#login-bot")) || S.bots[0];

    if (sel) {
      const done = loginProgress(sel);
      const html = stepsHtml(LOGIN_STEPS, done, -1, sel.kind === "logging");

      if (changed("loginSteps", [sel.name, done, sel.kind])) {
        $("#login-steps").innerHTML = html;
        $("#login-steps-for").textContent = `· ${sel.name}`;
      }
    }
  }

  function renderFix() {
    if (!S) return;

    const target = val("#fix-bot") || fixLast;
    const f = fixState[target];

    $("#fix-steps-for").textContent = target ? `· ${target}` : "";

    const state = f || { done: 0, fail: -1, active: false };

    if (changed("fixSteps", [target, state])) {
      $("#fix-steps").innerHTML = stepsHtml(
        FIX_STEPS,
        state.done,
        state.fail,
        state.active,
      );
    }
  }

  // ---------------------------------------------------------------
  // Mode chat interaktif (wizard)
  // ---------------------------------------------------------------

  function renderWizard() {
    const st = S.chatStage;
    const w1 = $("#wz-1");
    const w2 = $("#wz-2");
    const form = $("#wz-form");

    w1.className = w2.className = "";
    w1.querySelector("em").textContent = w2.querySelector("em").textContent =
      "";

    if (st) {
      if (st.step === "username") {
        w1.className = "run";
        w1.querySelector("em").textContent = "menunggu nama bot…";
      } else {
        w1.className = "done";
        w1.querySelector("em").textContent = st.username;
        w2.className = "run";
        w2.querySelector("em").textContent = "menunggu isi pesan…";
      }

      const input = $("#wz-input");
      const ph = st.step === "username" ? "Nama bot" : "Isi pesan";

      if (input.placeholder !== ph) {
        input.placeholder = ph;
        input.focus();
      }
    }

    form.hidden = !st;
    $("#wz-start").hidden = Boolean(st);

    const prompt = $("#term-prompt");

    prompt.textContent = st ? "chat>" : ">";
    $("#term-input").placeholder = st
      ? st.step === "username"
        ? "Masukkan nama bot:"
        : "Masukkan isi chat:"
      : "ketik perintah, mis. click MainBot 14";
  }

  // ---------------------------------------------------------------
  // Pause terminal
  // ---------------------------------------------------------------

  function renderPause() {
    const chat = $("#pz-chat");
    const menu = $("#pz-menu");

    chat.className = `pause-row ${S.pause.chat ? "on warn" : ""}`;
    chat.querySelector("em").textContent = S.pause.chat
      ? "aktif"
      : "tidak aktif";

    menu.className = `pause-row ${S.pause.menus.length ? "on warn" : ""}`;
    menu.querySelector("em").textContent = S.pause.menus.length
      ? S.pause.menus.join(", ")
      : "tidak ada";

    $("#held-n").textContent = `${S.pausedCount} / ${S.maxPaused}`;
    $("#held-bar").style.width =
      `${Math.min(100, (S.pausedCount / S.maxPaused) * 100)}%`;
    $("#term-paused").hidden = !S.paused;
  }

  async function refreshState() {
    try {
      S = await api("/api/state");
      names = S.bots.map((b) => b.name);
      $("#chip-conn").hidden = true;
    } catch {
      $("#chip-conn").hidden = false;
      return;
    }

    fillBotSelects();
    pickDefaultBots();
    renderTop();
    renderBots();
    renderMsa();
    renderLogin();
    renderFix();
    renderWizard();
    renderPause();

    if (page === "menu") loadMenu();
  }

  // ---------------------------------------------------------------
  // Terminal / log
  // ---------------------------------------------------------------

  const termEl = $("#term");
  const dockLines = [];

  function colorize(text) {
    const t = esc(text);

    if (
      /gagal|error|kicked|tidak ditemukan|belum online|belum masuk|tidak valid|terputus|tidak terbuka|tidak ada menu|kosong|melebihi|dilarang/i.test(
        text,
      )
    )
      return `<span class="l-err">${t}</span>`;
    if (
      /berhasil|selesai|siap digunakan|terbuang|memilih slot|dibuka|dilanjutkan/i.test(
        text,
      )
    )
      return `<span class="l-ok">${t}</span>`;

    return t;
  }

  function lineHtml(line) {
    const trimmed = line.trim();

    if (
      /^[=\-]{5,}/.test(trimmed) ||
      /^={3,}\s.*\s={3,}$/.test(trimmed) ||
      /^-{2,}\s.*\s-{2,}$/.test(trimmed)
    )
      return `<span class="l-sys">${esc(line)}</span>`;

    const m = line.match(/^\[([^\]]+)\]\s?(.*)$/);

    if (m && names.includes(m[1]))
      return `<span class="l-bot">[${esc(m[1])}]</span> ${colorize(m[2])}`;
    if (m && (m[1] === "TERMINAL" || m[1] === "WEB"))
      return `<span class="l-warn">${esc(line)}</span>`;

    return colorize(line);
  }

  function addLog(entry) {
    const stick =
      termEl.scrollHeight - termEl.scrollTop - termEl.clientHeight < 40;

    for (const line of String(entry.text).split("\n")) {
      termEl.insertAdjacentHTML(
        "beforeend",
        `<div class="ln">${lineHtml(line) || "&nbsp;"}</div>`,
      );

      trackProgress(line);

      if (line.trim()) {
        dockLines.push(line);
        if (dockLines.length > 3) dockLines.shift();
      }
    }

    while (termEl.childElementCount > MAX_TERM_LINES)
      termEl.firstElementChild.remove();
    if (stick) termEl.scrollTop = termEl.scrollHeight;

    const dock = $("#dock");

    $("#dock-lines").innerHTML = dockLines
      .map((l) => `<div>${esc(l)}</div>`)
      .join("");
    dock.hidden = page === "term" || !dockLines.length;
  }

  // Log dibaca lewat fetch streaming (bukan EventSource) agar bisa mengirim header Authorization
  let sseAbort = null;
  let sseGen = 0;
  let lastLogId = 0;

  async function connectEvents() {
    const gen = ++sseGen;

    if (sseAbort) sseAbort.abort();

    sseAbort = new AbortController();

    try {
      const res = await fetch(`${API_BASE}/api/events`, {
        headers: {
          "ngrok-skip-browser-warning": "true",
          ...authHeaders(),
          ...(lastLogId ? { "Last-Event-ID": String(lastLogId) } : {}),
        },
        signal: sseAbort.signal,
      });

      if (res.status === 401) {
        openConnect("Token salah atau diperlukan.");
        return;
      }
      if (!res.ok) throw new Error(`HTTP ${res.status}`);

      $("#chip-conn").hidden = true;

      const reader = res.body.getReader();
      const dec = new TextDecoder();
      let buf = "";

      for (;;) {
        const { value, done } = await reader.read();

        if (done) break;

        buf += dec.decode(value, { stream: true });

        let i;

        while ((i = buf.indexOf("\n\n")) >= 0) {
          const block = buf.slice(0, i);

          buf = buf.slice(i + 2);

          const data = block
            .split("\n")
            .filter((l) => l.startsWith("data:"))
            .map((l) => l.slice(5).trim())
            .join("");

          if (!data) continue;

          try {
            const entry = JSON.parse(data);

            lastLogId = entry.id;
            addLog(entry);
          } catch {
            /* abaikan baris rusak */
          }
        }
      }
    } catch (err) {
      if (err.name === "AbortError") return;
    }

    if (gen !== sseGen) return;

    $("#chip-conn").hidden = false;
    setTimeout(connectEvents, 2000);
  }

  const cmdHistory = [];
  let histIdx = 0;

  $("#term-form").addEventListener("submit", (e) => {
    e.preventDefault();

    const input = $("#term-input");
    const v = input.value.trim();

    if (!v) return;

    cmdHistory.push(v);
    histIdx = cmdHistory.length;
    input.value = "";

    run(v, { chatInput: Boolean(S?.chatStage) });
  });

  $("#term-input").addEventListener("keydown", (e) => {
    if (e.key === "ArrowUp" && histIdx > 0) {
      e.preventDefault();
      e.target.value = cmdHistory[--histIdx];
    }
    if (e.key === "ArrowDown") {
      e.preventDefault();
      e.target.value = cmdHistory[++histIdx] ?? "";
      histIdx = Math.min(histIdx, cmdHistory.length);
    }
  });

  $("#btn-clear").addEventListener("click", () => {
    termEl.innerHTML = "";
  });

  // ---------------------------------------------------------------
  // Menu GUI
  // ---------------------------------------------------------------

  let menuSel = 0;
  let menuReq = 0;

  function autoPickMenuBot() {
    if (!S) return;

    const sel = $("#menu-bot");
    const cur = S.bots.find((b) => b.name === sel.value);

    if (!cur?.window) {
      const other = S.bots.find((b) => b.window);

      if (other) sel.value = other.name;
    }
  }

  async function loadMenu() {
    const bot = val("#menu-bot");
    const view = $("#menu-view");
    const my = ++menuReq;

    let data;

    try {
      data = bot
        ? await api(`/api/menu?bot=${encodeURIComponent(bot)}`)
        : { open: false };
    } catch (err) {
      data = { open: false, error: err.message };
    }

    if (my !== menuReq) return;
    if (!changed("menu", [bot, data, menuSel])) return;

    if (!data.open) {
      $("#menu-sub").textContent = bot ? `Bot ${bot}` : "Pilih bot";
      view.innerHTML = `<div class="empty"><strong>${esc(data.error || "Tidak ada menu yang terbuka.")}</strong><p class="muted">Menu muncul di sini saat bot membuka GUI, mis. lewat FixGens.</p><div class="btn-row"><button class="btn btn-sm btn-primary" type="button" data-cmd="market ${esc(bot)}">Buka /market untuk ${esc(bot || "bot")}</button><button class="btn btn-sm" type="button" data-cmd="fixgens ${esc(bot)}">Jalankan FixGens</button></div></div>`;
      $("#menu-list").innerHTML =
        '<li class="dim">Tidak ada menu terbuka.</li>';
      return;
    }

    $("#menu-sub").innerHTML =
      `Judul: <strong>${esc(data.title)}</strong> · bot <strong class="mono">${esc(bot)}</strong>`;

    view.innerHTML = `
      <div class="gui">
        <div class="gui-title">${esc(data.title)}</div>
        <div class="gui-grid" style="grid-template-columns:repeat(${data.cols}, var(--slot, 44px))">
          ${data.slots.map((it, i) => slotHtml(i + 1, it, menuSel === i + 1)).join("")}
        </div>
      </div>`;

    const items = data.slots.filter(Boolean);

    $("#menu-list").innerHTML = items.length
      ? items
          .map(
            (it) =>
              `<li><span class="mono dim">Slot ${it.slot}:</span> <span class="mono">${it.count}x</span> ${esc(it.displayName)}<span class="dim mono"> || ${esc(it.name)}</span></li>`,
          )
          .join("")
      : '<li class="dim">Menu kosong.</li>';
  }

  $("#menu-view").addEventListener("click", (e) => {
    const s = e.target.closest(".slot");

    if (!s) return;

    menuSel = Number(s.dataset.slot);
    $("#menu-slot").value = menuSel;
    sig.menu = null;
    loadMenu();
  });

  $("#btn-menu-click").addEventListener("click", () => {
    const n = Number($("#menu-slot").value);

    if (!Number.isInteger(n) || n < 1)
      return toast("Isi nomor slot (mulai dari 1).", "err");

    const after = val("#menu-after");

    run(
      `click ${val("#menu-bot")} ${n}${after === "keep" ? " keep" : after === "close" ? " close" : ""}`,
    );
    later(loadMenu, 900, 1800, 3000);
  });

  $("#btn-market").addEventListener("click", () => {
    run(`market ${val("#menu-bot")}`);
    later(loadMenu, 1500, 3000);
  });

  $("#btn-menu-close").addEventListener("click", () => {
    run(`close ${val("#menu-bot")}`);
    later(loadMenu, 500);
  });

  $("#btn-menu-info").addEventListener("click", async () => {
    const n = $("#menu-slot").value;

    if (!n) return toast("Isi nomor slot.", "err");

    try {
      renderItemInfo(
        $("#menu-info"),
        await api(
          `/api/item?bot=${encodeURIComponent(val("#menu-bot"))}&q=${encodeURIComponent(n)}&menu=1`,
        ),
      );
    } catch (err) {
      $("#menu-info").innerHTML = `<p class="err-text">${esc(err.message)}</p>`;
    }
  });

  // ---------------------------------------------------------------
  // Inventory
  // ---------------------------------------------------------------

  let invSel = 0;
  let invReq = 0;

  async function loadInventory() {
    const bot = val("#inv-bot");

    if (!bot) return;

    const my = ++invReq;
    let data;

    try {
      data = await api(`/api/inventory?bot=${encodeURIComponent(bot)}`);
    } catch (err) {
      data = { items: [], error: err.message };
    }

    if (my !== invReq) return;
    if (!changed("inv", [bot, data, invSel])) return;

    const bySlot = new Map(data.items.map((it) => [it.slot, it]));
    const grid = (from, to) =>
      Array.from({ length: to - from + 1 }, (_, i) =>
        slotHtml(from + i, bySlot.get(from + i), invSel === from + i),
      ).join("");

    $("#inv-main").innerHTML = grid(9, 35);
    $("#inv-hotbar").innerHTML = grid(36, 44);
    $("#inv-total").textContent = data.items.length;
    $("#inv-note").textContent = data.error
      ? `· ${data.error}`
      : data.hasWindow
        ? "· menu GUI terbuka, tutup dulu sebelum drop"
        : "";

    const rows = [...data.items].sort((a, b) => a.slot - b.slot);

    $("#inv-rows").innerHTML = rows.length
      ? rows
          .map(
            (it) => `
        <tr><td class="mono">${it.slot}</td><td class="mono">${it.count}x</td>
        <td><span class="swatch" style="--c:${itemColor(it)}"></span>${esc(it.displayName)}</td>
        <td class="mono dim">${esc(it.name)}</td>
        <td class="row-actions"><button class="btn btn-xs btn-ghost" type="button" data-info="${it.slot}">Info</button><button class="btn btn-xs btn-danger-ghost" type="button" data-drop="${it.slot}">Drop</button></td></tr>`,
          )
          .join("")
      : `<tr><td colspan="5" class="dim">${data.error ? esc(data.error) : "Inventory kosong."}</td></tr>`;
  }

  async function loadInfo() {
    const q = val("#info-q").trim();
    const out = $("#info-out");

    if (!q) return toast("Isi nomor slot atau nama item.", "err");

    const menu = $("#info-menu").checked ? 1 : 0;

    try {
      renderItemInfo(
        out,
        await api(
          `/api/item?bot=${encodeURIComponent(val("#inv-bot"))}&q=${encodeURIComponent(q)}&menu=${menu}`,
        ),
      );
    } catch (err) {
      out.innerHTML = `<p class="err-text">${esc(err.message)}</p>`;
    }
  }

  function showSlotInfo(slot) {
    invSel = Number(slot);
    $("#info-q").value = slot;
    $("#info-menu").checked = false;
    sig.inv = null;
    loadInventory();
    loadInfo();
  }

  $("#inv-main").addEventListener("click", (e) => {
    const s = e.target.closest(".slot");
    if (s) showSlotInfo(s.dataset.slot);
  });
  $("#inv-hotbar").addEventListener("click", (e) => {
    const s = e.target.closest(".slot");
    if (s) showSlotInfo(s.dataset.slot);
  });

  $("#inv-rows").addEventListener("click", (e) => {
    const info = e.target.closest("[data-info]");
    const drop = e.target.closest("[data-drop]");

    if (info) showSlotInfo(info.dataset.info);

    if (drop) {
      $("#drop-q").value = drop.dataset.drop;
      $("#drop-n").value = "";
      updateDropPreview();
      $("#drop-n").focus();
    }
  });

  $("#btn-info").addEventListener("click", loadInfo);
  $("#info-q").addEventListener("keydown", (e) => {
    if (e.key === "Enter") loadInfo();
  });
  $("#btn-inv-refresh").addEventListener("click", () => {
    sig.inv = null;
    loadInventory();
  });

  function dropCommand() {
    const bot = val("#inv-bot");
    const q = val("#drop-q").trim();
    const n = val("#drop-n").trim();
    const name = /\s/.test(q) && !/^\d+$/.test(q) ? `"${q}"` : q;

    return `drop ${bot} ${name}${n ? ` ${n}` : ""}`;
  }

  function updateDropPreview() {
    $("#drop-preview").textContent = val("#drop-q").trim()
      ? dropCommand()
      : "drop bot …";
  }

  ["#drop-q", "#drop-n", "#inv-bot"].forEach((s) =>
    $(s).addEventListener("input", updateDropPreview),
  );

  $("#btn-drop").addEventListener("click", () => {
    const q = val("#drop-q").trim();
    const n = val("#drop-n").trim();

    if (!q) return toast("Isi nama item atau nomor slot.", "err");
    if (n && !/^\d+$/.test(n)) return toast("Jumlah harus angka.", "err");
    if (!confirm(`Buang ${n || "seluruh stack"} ${q} dari ${val("#inv-bot")}?`))
      return;

    run(dropCommand());
    later(
      () => {
        sig.inv = null;
        loadInventory();
      },
      1500,
      4000,
    );
  });

  $("#inv-bot").addEventListener("change", () => {
    sig.inv = null;
    invSel = 0;
    loadInventory();
  });

  // ---------------------------------------------------------------
  // Aksi bot, login, chat, island, fixgens, exit
  // ---------------------------------------------------------------

  $("#bot-grid").addEventListener("click", (e) => {
    const btn = e.target.closest("[data-act]");

    if (!btn) return;

    const bot = btn.closest("[data-bot]").dataset.bot;

    switch (btn.dataset.act) {
      case "login":
        run(`login ${bot}`);
        break;
      case "fix":
        run(`fixgens ${bot}`);
        break;
      case "exit":
        run(`exit ${bot}`);
        break;
      case "chat":
        $("#chat-bot").value = bot;
        $("#chat-bot").dataset.touched = 1;
        setPage("chat");
        $("#chat-msg").focus();
        break;
      case "inv":
        $("#inv-bot").value = bot;
        $("#inv-bot").dataset.touched = 1;
        setPage("inv");
        break;
      default:
    }
  });

  $("#btn-login-one").addEventListener("click", () =>
    run(`login ${val("#login-bot")}`),
  );
  $("#login-bot").addEventListener("change", () => {
    sig.loginSteps = null;
    renderLogin();
  });
  $("#fix-bot").addEventListener("change", () => {
    sig.fixSteps = null;
    renderFix();
  });

  $("#btn-exit-one").addEventListener("click", () =>
    run(`exit ${val("#exit-bot")}`),
  );
  $("#btn-exit-all").addEventListener("click", () => {
    if (confirm("Putuskan koneksi semua bot?")) run("exit all");
  });

  $("#btn-isc").addEventListener("click", () =>
    run(`is-chat${botQuery(val("#isc-bot"))}`),
  );
  $("#btn-is").addEventListener("click", () =>
    run(`is${botQuery(val("#is-bot"))}`),
  );
  $("#btn-fix").addEventListener("click", () =>
    run(`fixgens${botQuery(val("#fix-bot"))}`),
  );

  function chatCommand() {
    return `chat ${val("#chat-bot")} "${
      val("#chat-msg")
        .replace(/\s*[\r\n]+\s*/g, " ")
        .trim() || "…"
    }"`;
  }

  $("#chat-msg").addEventListener("input", () => {
    $("#chat-preview").textContent = chatCommand();
  });
  $("#chat-bot").addEventListener("change", () => {
    $("#chat-preview").textContent = chatCommand();
  });

  function sendChat() {
    const msg = val("#chat-msg").trim();

    if (!msg) return toast("Isi pesan dulu.", "err");

    run(chatCommand());
    $("#chat-msg").value = "";
    $("#chat-preview").textContent = chatCommand();
  }

  $("#btn-chat-send").addEventListener("click", sendChat);
  $("#chat-msg").addEventListener("keydown", (e) => {
    if (e.key === "Enter" && (e.ctrlKey || e.metaKey)) sendChat();
  });

  $("#wz-start").addEventListener("click", () => run("/chat"));

  $("#wz-form").addEventListener("submit", (e) => {
    e.preventDefault();

    const v = val("#wz-input").trim();

    if (!v) return;

    $("#wz-input").value = "";
    run(v, { chatInput: true });
  });

  $("#wz-cancel").addEventListener("click", async () => {
    try {
      await api("/api/chat/cancel", { method: "POST", body: {} });
    } catch (err) {
      toast(err.message, "err");
    }
    refreshState();
  });

  ["menu-bot", "inv-bot", "chat-bot", "login-bot"].forEach((id) => {
    $(`#${id}`).addEventListener("change", (e) => {
      e.target.dataset.touched = 1;
    });
  });

  $("#menu-bot").addEventListener("change", () => {
    sig.menu = null;
    menuSel = 0;
    loadMenu();
  });

  // Tombol umum: data-cmd (jalankan) dan data-goto (pindah halaman)
  document.addEventListener("click", (e) => {
    const b = e.target.closest("[data-cmd], [data-goto]");

    if (!b || b.closest("#bot-grid")) return;

    const { cmd, goto, confirm: ask } = b.dataset;

    if (cmd) {
      if (ask && !confirm(ask)) return;

      run(cmd, { goto });
    } else if (goto) {
      setPage(goto);
    }
  });

  // ---------------------------------------------------------------
  // Konfigurasi
  // ---------------------------------------------------------------

  let cfg = null;

  function renderTags() {
    $("#cfg-tags").innerHTML = val("#c-bots")
      .split(",")
      .map((x) => x.trim())
      .filter(Boolean)
      .map((entry) => {
        const online = /:(microsoft|online)$/i.test(entry);
        const eq = entry.indexOf("=");
        const email = (eq > 0 ? entry.slice(eq + 1) : entry).replace(
          /:(microsoft|online|offline)$/i,
          "",
        );
        const alias =
          eq > 0 ? entry.slice(0, eq) : online ? email.split("@")[0] : email;

        return `<span class="tag ${online ? "tag-ms" : ""}">${esc(alias)}<small>${online ? "online" : "offline"}</small></span>`;
      })
      .join("");
  }

  async function loadConfig() {
    try {
      cfg = await api("/api/config");
    } catch (err) {
      return toast(err.message, "err");
    }

    $("#c-host").value = cfg.host;
    $("#c-port").value = cfg.port;
    $("#c-bots").value = cfg.accountsRaw || cfg.usernames.join(",");

    const locked = cfg.editable === false;

    $$("#cfg-form input, #cfg-form button[type=submit]").forEach((el) => {
      el.disabled = locked;
    });
    $("#cfg-locked").hidden = !locked;
    $("#c-pass").value = "";
    $("#cfg-pass-state").textContent = cfg.passwordSet
      ? "tersimpan (disembunyikan)"
      : "belum diatur";
    renderTags();
  }

  $("#c-bots").addEventListener("input", renderTags);
  $("#cfg-reset").addEventListener("click", loadConfig);

  $("#cfg-form").addEventListener("submit", async (e) => {
    e.preventDefault();

    const body = {
      host: val("#c-host"),
      port: Number(val("#c-port")),
      usernames: val("#c-bots")
        .split(",")
        .map((s) => s.trim())
        .filter(Boolean),
    };

    if (val("#c-pass")) body.password = val("#c-pass");

    try {
      await api("/api/config", { method: "POST", body });
      toast("Tersimpan di .env. Restart aplikasi agar berlaku.", "ok", 5000);
      loadConfig();
    } catch (err) {
      toast(err.message, "err", 5000);
    }
  });

  // ---------------------------------------------------------------
  // Daftar perintah
  // ---------------------------------------------------------------

  const CMDS = [
    [
      "Login",
      [
        [
          "login all",
          "Hubungkan dan login semua bot secara berurutan (jeda 3 detik antar-akun).",
        ],
        ["login botName", "Hubungkan dan login satu bot."],
      ],
    ],
    [
      "Chat & Island",
      [
        [
          "/chat",
          "Mode chat interaktif: meminta username bot, lalu isi pesan.",
        ],
        [
          'chat botName "isi pesan"',
          "Kirim pesan langsung lewat bot terpilih (pesan wajib diapit tanda kutip).",
        ],
        [
          "is-chat [botName]",
          "Kirim /is chat ke semua bot yang selesai login, atau ke satu bot.",
        ],
        ["is [botName]", "Kirim /is ke semua bot atau satu bot."],
      ],
    ],
    [
      "FixGens & Menu GUI",
      [
        ["fixgens [botName]", "Buka menu FixGens lalu pilih slot ke-14."],
        [
          "click botName 14",
          "Klik slot ke-14 pada menu GUI yang sedang terbuka (slot mulai dari 1). Menu /market tetap terbuka, menu lain ditutup.",
        ],
        ["click botName 14 keep", "Klik slot dan biarkan menu tetap terbuka."],
        ["click botName 14 close", "Klik slot lalu tutup menu."],
        ["close botName", "Tutup menu GUI yang sedang terbuka."],
      ],
    ],
    [
      "Market (kotak misteri)",
      [
        [
          "market [botName]",
          "Kirim /market lalu buka menunya. Klik slot untuk membuka item asli; menu tidak ditutup otomatis dan perubahan slot dicetak.",
        ],
      ],
    ],
    [
      "Inventory",
      [
        [
          "inventory / inv [botName]",
          "Tampilkan inventory semua bot online atau satu bot.",
        ],
        [
          "drop botName grass_block",
          "Buang seluruh jumlah item pada stack yang cocok.",
        ],
        ["drop botName grass_block 32", "Buang 32 item dari stack yang cocok."],
        [
          'drop botName "Nama Item" 16',
          "Cari berdasarkan nama tampilan, buang jumlah tertentu.",
        ],
      ],
    ],
    [
      "Info item",
      [
        ["info botName 36", "Info item pada slot inventory nomor 36."],
        [
          "info botName grass_block",
          "Cari item berdasarkan nama internal atau nama tampilan.",
        ],
        [
          "info botName menu 14",
          "Info item pada slot ke-14 di menu GUI yang terbuka.",
        ],
        ["info botName 36 raw", "Data mentah komponen dan NBT item."],
      ],
    ],
    [
      "Status & koneksi",
      [
        ["status", "Tampilkan status seluruh bot."],
        ["exit botName", "Putuskan koneksi satu bot."],
        [
          "exit all / exit",
          "Putuskan semua bot secara berurutan (jeda 1 detik).",
        ],
      ],
    ],
  ];

  $("#cmd-grid").innerHTML = CMDS.map(
    ([title, rows]) => `
    <section class="card"><h3 class="card-title">${esc(title)}</h3><div class="cmd-list">
      ${rows.map(([c, d]) => `<div class="cmd"><button class="cmd-code" type="button" data-copy="${esc(c)}" title="Klik untuk menyalin"><code>${esc(c)}</code></button><p>${esc(d)}</p></div>`).join("")}
    </div></section>`,
  ).join("");

  $("#cmd-grid").addEventListener("click", async (e) => {
    const b = e.target.closest("[data-copy]");

    if (!b) return;

    try {
      await navigator.clipboard.writeText(b.dataset.copy);
      toast("Disalin", "ok", 1200);
    } catch {
      toast("Tidak bisa menyalin", "err");
    }
  });

  // ---------------------------------------------------------------
  // Navigasi
  // ---------------------------------------------------------------

  function onPage(p) {
    page = p;

    try {
      history.replaceState(null, "", `#${p}`);
    } catch {
      /* abaikan */
    }

    $("#dock").hidden = p === "term" || !dockLines.length;

    if (p === "inv") {
      sig.inv = null;
      loadInventory();
    }
    if (p === "menu") {
      autoPickMenuBot();
      sig.menu = null;
      loadMenu();
    }
    if (p === "cfg") loadConfig();
    if (p === "login") {
      sig.queue = sig.loginSteps = null;
      renderLogin();
    }
    if (p === "fix") {
      sig.fixSteps = null;
      renderFix();
    }
    if (p === "term") {
      termEl.scrollTop = termEl.scrollHeight;
      $("#term-input").focus({ preventScroll: true });
    }
  }

  PAGES.forEach((p) =>
    $(`#r-${p}`).addEventListener("change", () => onPage(p)),
  );

  // ---------------------------------------------------------------
  // Dialog koneksi (UI di-host online, bot tetap lokal)
  // ---------------------------------------------------------------

  const dlg = $("#connect");

  function openConnect(message = "") {
    if (!dlg.open) {
      $("#cn-url").value = API_BASE;
      $("#cn-token").value = "";
      dlg.showModal();
    }

    const err = $("#cn-error");

    err.textContent = message;
    err.hidden = !message;
  }

  function normalizeBase(v) {
    let u = v.trim().replace(/\/+$/, "");

    if (u && !/^https?:\/\//i.test(u)) u = `https://${u}`;

    return u;
  }

  $("#btn-conn").addEventListener("click", () => openConnect());
  $("#cn-close").addEventListener("click", () => dlg.close());

  $("#cn-clear").addEventListener("click", () => {
    store.clear("afk.api", "afk.token");
    location.reload();
  });

  $("#connect-form").addEventListener("submit", async (e) => {
    e.preventDefault();

    const base = normalizeBase($("#cn-url").value);
    const token = $("#cn-token").value.trim() || TOKEN;
    const err = $("#cn-error");

    err.hidden = true;

    if (!base && !isLocalHost) {
      err.textContent = "Isi alamat server bot (alamat tunnel).";
      err.hidden = false;
      return;
    }

    if (
      base &&
      location.protocol === "https:" &&
      /^http:\/\//i.test(base) &&
      !/^http:\/\/(localhost|127\.0\.0\.1)/i.test(base)
    ) {
      err.textContent =
        "Halaman ini memakai HTTPS, jadi browser memblokir alamat http://. Gunakan alamat https:// dari tunnel.";
      err.hidden = false;
      return;
    }

    $("#cn-go").disabled = true;

    try {
      const res = await fetch(`${base}/api/state`, {
        headers: {
          "ngrok-skip-browser-warning": "true",
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
        },
      });
      if (res.status === 401) throw new Error("Token salah.");
      if (!res.ok) throw new Error(`Server menjawab HTTP ${res.status}.`);

      const persist = $("#cn-remember").checked;

      store.set("afk.api", base, persist);
      store.set("afk.token", token, persist);

      location.reload();
    } catch (ex) {
      err.textContent =
        ex instanceof TypeError
          ? "Tidak bisa menghubungi server. Cek alamat/tunnel, dan pastikan alamat halaman ini ada di WEB_ORIGINS."
          : ex.message;
      err.hidden = false;
    } finally {
      $("#cn-go").disabled = false;
    }
  });

  // ---------------------------------------------------------------
  // Mulai
  // ---------------------------------------------------------------

  const initial = location.hash.slice(1);

  if (PAGES.includes(initial)) setPage(initial);

  if (!API_BASE && !isLocalHost) {
    // Dibuka dari hosting online dan belum pernah terhubung
    openConnect();
  } else {
    connectEvents();
    refreshState();
  }

  setInterval(() => {
    if (API_BASE || isLocalHost) refreshState();
  }, 1500);
  setInterval(() => {
    if (page === "inv" && !document.hidden) loadInventory();
  }, 4000);
})();
