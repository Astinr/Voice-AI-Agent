import { readFile } from "node:fs/promises";
import { health } from "../database/store.mjs";
import { state, post } from "../controllers/dispatch.mjs";
import { responder, readBody } from "../utils/http.mjs";
const files = new Map([
  ["/", ["index.html", "text/html"]],
  ["/assets/relay.svg", ["assets/relay.svg", "image/svg+xml"]],
]);
// Explicit allowlist. Keep the original asset URLs for open dashboard tabs.
for (const name of [
  "js/activity.js",
  "js/analytics.js",
  "js/app.js",
  "js/callTools.js",
  "js/history.js",
  "js/language.js",
  "js/microphone.js",
  "js/speech.js",
  "css/style.css",
  "js/transcript.js",
  "css/ui.css",
  "js/ui.js",
  "js/voice.js",
]) {
  const asset = [name, name.endsWith(".css") ? "text/css" : "text/javascript"];
  files.set("/" + name, asset);
  files.set("/" + name.split("/").at(-1), asset);
}
export async function handle(req, res, port) {
  const send = responder(res);
  if (!["localhost:" + port, "127.0.0.1:" + port].includes(req.headers.host))
    return send(403, {});

  if (req.method === "GET" && files.has(req.url)) {
    const [name, type] = files.get(req.url);
    const data = await readFile(
      new URL("../../public/" + name, import.meta.url),
    );
    res.writeHead(200, {
      "Content-Type": type + "; charset=utf-8",
      "Cache-Control": "no-store",
    });
    return res.end(data);
  }
  if (req.method === "GET" && req.url === "/health")
    return send(200, await health());
  if (req.method === "GET" && req.url === "/state")
    return send(200, await state());
  if (
    req.method !== "POST" ||
    req.headers["content-type"] !== "application/json" ||
    (req.headers.origin && req.headers.origin !== "http://" + req.headers.host)
  )
    return send(403, {});

  const body = await readBody(req);
  if (body === undefined) return send(413, {});
  if (!body || typeof body !== "object" || Array.isArray(body))
    return send(400, {});
  return post(req.url, body, send);
}
