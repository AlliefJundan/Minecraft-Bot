const HOST = process.env.MC_HOST;
const PORT = Number(process.env.MC_PORT);
const PASSWORD = process.env.MC_PASSWORD;

const usernames = process.env.BOT_USERNAMES.split(",").map((username) =>
  username.trim(),
);

module.exports = { HOST, PORT, PASSWORD, usernames };
