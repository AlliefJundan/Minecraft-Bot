function showHelp() {
  console.log("\n========================================");
  console.log("          MINECRAFT BOT CONTROL");
  console.log("========================================");

  console.log("\nLOGIN:");
  console.log("login all");
  console.log("login botName1");
  console.log("login botName2");
  console.log("login botName3");

  console.log("\nCHAT:");
  console.log("/chat");

  console.log("\nISLAND:");
  console.log("is-chat");
  console.log("is-chat botName1");

  console.log("\nFIX GENS:");
  console.log("fixgens");
  console.log("fixgens botName1");

  console.log("\nMARKET (kotak misteri):");
  console.log("market");
  console.log("market botName1");

  console.log("\nINVENTORY:");
  console.log("inventory");
  console.log("inventory botName1");

  console.log("\nDROP ITEM:");
  console.log("drop botName1 grass_block");
  console.log("drop botName1 grass_block 32");
  console.log('drop botName1 "Rumput" 16');

  console.log("\nINFO ITEM:");
  console.log("info botName1 36");
  console.log("info botName1 grass_block");
  console.log("info botName1 menu 14");
  console.log("info botName1 36 raw");

  console.log("\nMENU:");
  console.log("click botName1 14");
  console.log("click botName1 22");
  console.log("click botName1 14 keep   (menu tetap terbuka)");
  console.log("click botName1 14 close  (tutup setelah klik)");
  console.log("close botName1");

  console.log("\nAUTO RECONNECT:");
  console.log("reconnect");
  console.log("reconnect stop botName1");

  console.log("\nLAINNYA:");
  console.log("status");
  console.log("exit botName1");
  console.log("exit all");

  console.log("========================================\n");
}

module.exports = { showHelp };
