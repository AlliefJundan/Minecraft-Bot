require("dotenv").config();

const { startTerminal } = require("./src/terminal");
const { startWeb } = require("./src/web");

// Web dijalankan lebih dulu agar seluruh output terminal ikut tampil di browser
startWeb();
startTerminal();
