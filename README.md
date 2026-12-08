# Minecraft Multi-Bot Controller

Aplikasi pengelola beberapa akun Minecraft berbasis **Node.js** dan **Mineflayer**. Semua bot dikendalikan melalui satu terminal.

## Fitur

- **Multi-account** — mengelola beberapa akun bot dari satu aplikasi, akun **offline dan online (Microsoft) bisa dicampur**.
- **Market (kotak misteri)** — `market` membuka `/market`; menunya tidak ditutup setelah klik dan item yang terungkap dicetak.
- **Antarmuka web** — dipakai lokal, atau UI di-host online (GitHub Pages) dengan bot tetap berjalan di komputermu.
- **Login otomatis** — menjalankan urutan login server, berpindah ke Tycoon, lalu membuka Island.
- **Login berurutan** — `login all` memproses akun satu per satu dengan jeda 3 detik antar-akun.
- **Chat bot** — mengirim pesan menggunakan bot yang dipilih melalui mode input atau satu perintah.
- **Island Chat** — mengirim perintah `/is chat` ke satu bot atau seluruh bot.
- **FixGens** — membuka menu FixGens dan memilih slot ke-14.
- **Interaksi menu GUI** — menampilkan isi slot ketika menu terbuka dan mengeklik slot yang dipilih.
- **Informasi inventory** — menampilkan item, jumlah, nama tampilan, dan nama internal.
- **Drop item** — membuang item berdasarkan nama internal atau nama tampilannya.
- **Informasi detail item** — melihat lore item dan, dengan opsi `raw`, data komponen/NBT.
- **Status bot** — melihat status koneksi dan proses login setiap akun.
- **Manajemen koneksi** — memutuskan satu bot atau seluruh bot.
- **Terminal pause** — menahan output pesan Minecraft ketika sedang mengisi mode chat atau ketika menu GUI terbuka. Pesan yang tertahan ditampilkan kembali setelah terminal dilanjutkan.

## Antarmuka Web

Selain terminal, semua fitur bisa dipakai lewat antarmuka web. Tidak ada dependency tambahan.

1. Jalankan seperti biasa: `node index.js` (atau `npm start`).
2. Buka **http://localhost:3000** di browser (port bisa diubah lewat `WEB_PORT` di `.env`; `WEB_PORT=0` menonaktifkan web).

Halaman yang tersedia: Dashboard (status bot, aksi cepat, exit), Login, Chat & Island (termasuk mode `/chat` interaktif), FixGens, Menu GUI, Inventory (info item, drop), Terminal (output langsung, input perintah, status pause), Konfigurasi (`.env`), dan Daftar Perintah.

Catatan:

- Terminal dan web berjalan bersamaan dan memakai kode yang sama, jadi hasilnya identik. Semua output terminal juga tampil di web.
- Server web hanya menerima koneksi dari komputer ini (`127.0.0.1`) dan menolak permintaan dari host/origin lain. Untuk akses jarak jauh gunakan SSH tunnel.
- Password di `.env` tidak pernah dikirim ke browser. Perubahan konfigurasi dari web baru berlaku setelah aplikasi dijalankan ulang.
- Perintah `login` dari web tidak menahan perintah lain (di terminal, perintah tetap diproses berurutan).

## Akun Online dan Offline

`BOT_USERNAMES` boleh berisi dua jenis akun sekaligus:

```env
BOT_USERNAMES=MainBot,AltBot1,Budi=budi@gmail.com:microsoft
```

| Penulisan | Jenis | Nama di perintah |
|---|---|---|
| `MainBot` atau `MainBot:offline` | Offline (non-premium) | `MainBot` |
| `Budi=budi@gmail.com:microsoft` | Online (akun Microsoft) | `Budi` |
| `budi@gmail.com:microsoft` | Online, tanpa alias | `budi` (bagian sebelum `@`) |

- Login Microsoft **pertama kali**: terminal dan antarmuka web menampilkan alamat dan **kode**. Buka alamat itu di browser, masukkan kode, dan setujui. Setelah itu token tersimpan di folder `.auth/` (sudah diabaikan git), jadi login berikutnya otomatis. **Jangan bagikan folder `.auth/`.**
- Akun online **tidak mengirim `/login`** (server sudah mengenali akun premium). Jika server kamu tetap memintanya, isi `ONLINE_SEND_LOGIN=1` di `.env`.
- Setelah itu semua perintah sama, mis. `login Budi`, `market Budi`.

## Akses dari Mana Saja (UI Online, Bot Tetap Lokal)

Antarmuka web (`public/`) hanya berisi file statis, jadi bisa dipasang di GitHub Pages. Bot, login, dan seluruh logika tetap berjalan di komputermu; UI online hanya memanggil komputermu lewat tunnel HTTPS dengan token.

```
Browser (di mana saja) ──> UI di GitHub Pages
        │
        └──HTTPS + token──> Tunnel ──> komputermu: node index.js (bot)
```

1. **Buat token** (minimal 16 karakter) dan isi di `.env`:

   ```bash
   node -e "console.log(require('crypto').randomBytes(24).toString('base64url'))"
   ```

   ```env
   WEB_TOKEN=token-yang-dihasilkan
   WEB_ORIGINS=https://USERNAME.github.io
   ```

   `WEB_ORIGINS` adalah alamat UI kamu **tanpa path** (huruf besar-kecil username GitHub bebas). Beberapa alamat dipisahkan koma.

2. **Pasang UI di GitHub Pages**: push project ke GitHub, buka *Settings -> Pages -> Source: GitHub Actions*. Workflow `.github/workflows/pages.yml` otomatis menayangkan folder `public/`. Alamatnya biasanya `https://USERNAME.github.io/NAMA-REPO/`.

3. **Jalankan bot lalu tunnel** di komputermu (pilih salah satu):

   ```bash
   node index.js

   # Cloudflare (gratis, alamat berubah tiap dijalankan)
   cloudflared tunnel --url http://localhost:3000

   # Tailscale Funnel (alamat tetap)
   tailscale funnel 3000
   ```

   Salin alamat `https://...` yang ditampilkan. Perintah tunnel bisa berbeda antarversi; cek dokumentasi masing-masing bila gagal.

4. **Buka UI online**, isi *Alamat server* (alamat tunnel) dan *Token*, lalu Hubungkan. Koneksi diingat di browser itu (bisa dilupakan lewat tombol "Ubah" di pojok kiri bawah).

Keamanan:

- Komputermu harus menyala dan `node index.js` berjalan; kalau tidak, UI online tidak bisa terhubung.
- Siapa pun yang punya **alamat tunnel + token** bisa mengendalikan bot. Pakai token acak panjang dan jangan dibagikan. Percobaan token salah dibatasi (10 kali per menit).
- Dalam mode jarak jauh, mengubah `.env` dari web **dimatikan** (kecuali `WEB_ALLOW_CONFIG=1`); password tidak pernah dikirim ke browser.
- Server tetap hanya mendengarkan `127.0.0.1`; yang terbuka ke internet hanyalah tunnel yang kamu jalankan sendiri. Matikan tunnel saat tidak dipakai.
- UI di GitHub Pages tidak berisi rahasia apa pun (tidak ada token atau password di file-nya).

## Persyaratan

- [Node.js](https://nodejs.org/) (disarankan versi LTS)
- npm
- Server Minecraft yang mengizinkan koneksi bot
- Username bot yang sudah terdaftar/diizinkan di server

## Instalasi

1. Clone repository:

   ```bash
   git clone https://github.com/AlliefJundan/Minecraft-Bot.git
   ```

2. Masuk ke folder project:

   ```bash
   cd Minecraft-Bot
   ```

3. Install dependency:

   ```bash
   npm install
   ```

4. Salin `.env.example` menjadi `.env`.

   **Windows (Command Prompt):**

   ```bat
   copy .env.example .env
   ```

   **Linux/macOS:**

   ```bash
   cp .env.example .env
   ```

5. Isi konfigurasi di file `.env`:

   ```env
   MC_HOST=alamat-server-kamu
   MC_PORT=25565
   MC_PASSWORD=password-login-server
   BOT_USERNAMES=BotUtama,BotAlt1,Budi=budi@contoh.com:microsoft
   ```

   Keterangan:

   | Variabel | Fungsi |
   |---|---|
   | `MC_HOST` | Alamat server Minecraft |
   | `MC_PORT` | Port server Minecraft |
   | `MC_PASSWORD` | Password yang dikirim bot melalui perintah `/login` di server |
   | `BOT_USERNAMES` | Daftar akun bot, dipisahkan koma. Akun offline: `NamaBot`. Akun online (Microsoft): `Alias=email@contoh.com:microsoft`. Lihat "Akun Online dan Offline". |

   Gunakan username bot sesuai konfigurasi server. Jangan menaruh tanda koma di dalam username.

6. Jalankan aplikasi:

   ```bash
   node index.js
   ```

   Setelah dijalankan, daftar perintah akan ditampilkan di terminal.

## Daftar Perintah

Ganti `botName` dengan salah satu username yang sudah ditulis pada `BOT_USERNAMES` di `.env`.

| Perintah | Fungsi |
|---|---|
| `login all` | Menghubungkan dan menjalankan proses login semua bot secara berurutan. |
| `login botName` | Menghubungkan dan menjalankan proses login satu bot. |
| `/chat` | Membuka mode chat interaktif; terminal meminta username bot, lalu isi pesan. |
| `chat botName "isi pesan"` | Mengirim pesan langsung melalui bot yang dipilih. Pesan harus diapit tanda kutip. |
| `is-chat` | Mengirim `/is chat` ke semua bot yang sudah selesai login. |
| `is-chat botName` | Mengirim `/is chat` ke satu bot yang sudah selesai login. |
| `fixgens` | Menjalankan proses FixGens pada semua bot. |
| `fixgens botName` | Menjalankan proses FixGens pada satu bot. |
| `inventory` atau `inv` | Menampilkan inventory semua bot yang sedang online. |
| `inventory botName` | Menampilkan inventory satu bot. |
| `drop botName grass_block` | Membuang seluruh jumlah item yang cocok dengan nama tersebut pada satu stack. |
| `drop botName grass_block 32` | Membuang 32 item dari stack yang cocok. |
| `drop botName "Nama Item" 16` | Mencari item berdasarkan nama tampilannya dan membuang jumlah yang ditentukan. |
| `info botName 36` | Menampilkan informasi item pada slot inventory nomor 36. |
| `info botName grass_block` | Mencari item berdasarkan nama internal atau nama tampilan. |
| `info botName menu 14` | Menampilkan informasi item pada slot ke-14 di menu GUI yang sedang terbuka. |
| `info botName 36 raw` | Menampilkan data mentah komponen dan NBT item dari slot inventory. |
| `click botName 14` | Mengeklik slot ke-14 pada menu GUI. Menu `/market` tetap terbuka, menu lain ditutup setelah klik. |
| `click botName 14 keep` | Mengeklik slot dan membiarkan menu tetap terbuka. |
| `click botName 14 close` | Mengeklik slot lalu menutup menu. |
| `close botName` | Menutup menu GUI yang sedang terbuka. |
| `market` atau `market botName` | Mengirim `/market` dan membuka menunya (kotak misteri). |
| `status` | Menampilkan status seluruh bot. |
| `exit botName` | Memutus koneksi satu bot. |
| `exit all` atau `exit` | Memutus koneksi semua bot secara berurutan. |

### Catatan perintah

- **Market (kotak misteri):** setelah `market botName`, klik slot dengan `click botName NOMOR`. Item asli muncul setelah diklik, menu **tidak** ditutup otomatis, dan perubahan isi slot dicetak di terminal (`Slot 5: 1x Mystery Box -> 1x Diamond Sword`). Tutup manual dengan `close botName`.
- Nomor slot pada perintah `click` dan `info botName menu ...` dimulai dari **1**, sesuai nomor slot yang ditampilkan di terminal.
- Nomor slot pada `info botName ...` tanpa kata `menu` mengikuti nomor slot yang ditampilkan oleh perintah `inventory`.
- Pencarian item pada `drop` mencocokkan nama internal atau nama tampilan secara tepat.
- Jika jumlah pada perintah `drop` tidak ditulis, aplikasi menggunakan jumlah item pada stack yang ditemukan.
- `info` tanpa opsi `raw` menampilkan nama, ID internal, jumlah, dan lore. Opsi `raw` menampilkan data mentah komponen/NBT.
- Perintah yang membutuhkan bot online tidak dapat dijalankan jika bot belum terhubung.

## Struktur Project

```text
mineflayer-tutorial/
├── index.js
├── .env                 # Konfigurasi pribadi (tidak di-commit)
├── .env.example         # Contoh konfigurasi
├── .gitignore
├── package.json
├── package-lock.json
├── .github/workflows/   # pages.yml: menayangkan public/ ke GitHub Pages
├── public/              # Antarmuka web (index.html, style.css, app.js)
└── src/
    ├── bot.js           # Membuat bot, mengirim chat, dan disconnect
    ├── chat-input.js    # Mode input chat interaktif
    ├── config.js        # Membaca .env, mengurai akun offline/online
    ├── help.js          # Menampilkan daftar perintah
    ├── inventory.js     # Melihat inventory dan membuang item
    ├── item-info.js     # Membaca lore dan data item
    ├── login.js         # Login satu atau seluruh bot
    ├── menu.js          # FixGens, market, dan interaksi menu GUI
    ├── output.js        # Pause/resume output terminal
    ├── state.js         # Menyimpan state bot dan menu
    ├── terminal.js      # Menjalankan perintah (runCommand) dan membaca input terminal
    ├── web.js           # Server web + API untuk antarmuka browser
    └── utils.js         # Fungsi bantuan
```

## Keamanan Konfigurasi

- Jangan unggah file `.env` ke GitHub karena berisi alamat server, password, dan username bot.
- File `.gitignore` sudah mengecualikan `.env` dan `node_modules`.
- Unggah `.env.example` sebagai contoh konfigurasi, dan pastikan nilainya hanya placeholder.
- Jika password pernah terlanjur terunggah ke repository publik, ganti password tersebut dan hapus kredensial dari riwayat repository.
- Sebelum melakukan `git push`, periksa perubahan dengan `git status` dan pastikan `.env` tidak ikut masuk commit.

## Catatan Penggunaan

Aplikasi ini menggunakan koneksi Mineflayer dengan konfigurasi autentikasi `offline` dan mengirim password server melalui perintah `/login`. Pastikan cara koneksi dan penggunaan bot sesuai aturan server Minecraft yang digunakan. Urutan perintah login otomatis di dalam kode disesuaikan dengan server project ini.

## Lisensi

Project mencantumkan lisensi **ISC** pada `package.json`.

## Auto Reconnect

Jika bot terputus, bot otomatis mencoba masuk lagi dengan jeda 5, 10, 20, 40, lalu 60 detik (ditambah sedikit acak). Berhenti jika:

- tidak berhasil masuk dalam `RECONNECT_GIVE_UP_MINUTES` (default **10 menit**, `0` = tanpa batas),
- bot dikick karena alasan permanen (banned, whitelist, login ganda, gagal verifikasi, error akun Microsoft),
- Anda menjalankan `exit` atau `reconnect stop`.

Perintah: `reconnect` (status), `reconnect stop [bot|all]`. Matikan fitur dengan `AUTO_RECONNECT=0`.

## Mempercepat Login di HP / Termux

Yang biasanya lambat adalah pemuatan chunk dan login yang berurutan, bukan jeda tetap. Pengaturan di `.env`:

- `VIEW_DISTANCE=tiny` (default) mengurangi chunk yang dimuat.
- `MC_VERSION=1.20.4` (isi versi server Anda) melewati auto-detect.
- `LOGIN_CONCURRENCY=3` memproses beberapa akun bersamaan; `LOGIN_STAGGER_SECONDS=4` menjaga jarak antar-koneksi.
- Turunkan `LOGIN_DELAY_SECONDS`, `MOVE_DELAY_SECONDS`, `ISLAND_DELAY_SECONDS` jika server cukup cepat.

Log spawn menampilkan `Berhasil spawn! (X dtk, versi V)` untuk melihat bagian mana yang lambat. Untuk perilaku lama: `LOGIN_CONCURRENCY=1` dan `VIEW_DISTANCE=normal`.
