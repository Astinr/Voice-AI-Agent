import { bodyLimit } from "../config/server.mjs";
export function responder(res) {
  return (code, value) => {
    res.writeHead(code, {
      "Content-Type": "application/json",
      "Cache-Control": "no-store",
    });
    res.end(JSON.stringify(value));
  };
}
export async function readBody(req) {
  let raw = "";
  req.setEncoding("utf8");
  for await (const chunk of req) {
    raw += chunk;
    if (raw.length > bodyLimit(req.url)) return undefined;
  }
  return JSON.parse(raw);
}
