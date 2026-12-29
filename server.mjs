import { createServer } from "node:http";
import { z } from "zod";
import { open, close } from "./src/database/store.mjs";
import { followup } from "./src/services/followup.mjs";
import { handle } from "./src/routes/http.mjs";
import { defaultPort } from "./src/config/server.mjs";
import { acquire } from "./src/database/lock.mjs";
let port = defaultPort;
const lock = await acquire().catch((error) => {
  if (error.code !== "EADDRINUSE") throw error;
  console.log(
    "Relay is already running for this data folder. Use the existing dashboard.",
  );
  process.exit(0);
});
await open(true);
// Serialize local operations so each decision sees the previous committed schedule.
let queue = Promise.resolve();
function enqueueFollowup() {
  queue = queue
    .then(() => followup())
    .catch((error) => console.error("Follow-up deferred", error.message));
}
enqueueFollowup();
const check = setInterval(enqueueFollowup, 10000);
check.unref();
const server = createServer((req, res) => {
  queue = queue
    .then(() => handle(req, res, port))
    .catch((e) => {
      console.error(e.name);
      res.writeHead(
        e instanceof z.ZodError || e instanceof SyntaxError ? 400 : 500,
        { "Content-Type": "application/json" },
      );
      res.end(
        JSON.stringify({
          error: "Request failed. Refresh and check the server.",
        }),
      );
    });
});
const preferredPort = port;
server.on("error", async (error) => {
  if (
    error.code === "EADDRINUSE" &&
    port < Math.min(65535, preferredPort + 20)
  ) {
    console.log("Port " + port + " is busy. Trying " + (port + 1));
    port++;
    server.listen(port, "127.0.0.1");
    return;
  }
  console.error("Cannot start dashboard:", error.message);
  await close();
  lock.close();
  process.exitCode = 1;
});
server.once("listening", () => {
  port = server.address().port;
  console.log("Voice AI Agent  http://127.0.0.1:" + port);
});
server.listen(port, "127.0.0.1");
for (const signal of ["SIGINT", "SIGTERM"])
  process.once(signal, async () => {
    clearInterval(check);
    server.close();
    await queue;
    await close();
    lock.close();
    process.exit();
  });
if (process.send)
  process.on("message", (m) => {
    if (m === "shutdown") process.emit("SIGTERM");
  });
