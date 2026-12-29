import { createServer } from "node:net";
import { resolve } from "node:path";
import { createHash } from "node:crypto";
import { tmpdir } from "node:os";
// Only one local process may open a given embedded data directory.
export async function acquire() {
  const path = resolve(process.env.RELAY_DATA_DIR || ".relay");
  const hash = createHash("sha256")
    .update(path.toLowerCase())
    .digest("hex")
    .slice(0, 20);
  const name =
    process.platform === "win32"
      ? String.raw`\\.\pipe\relay-${hash}`
      : resolve(tmpdir(), "relay-" + hash + ".sock");
  const lock = createServer((socket) => socket.end());
  await new Promise((ok, fail) => lock.once("error", fail).listen(name, ok));
  return lock;
}
