// Tiny zero-dependency static server for the OrbitEscrow UI.
// The browser talks to Horizon testnet directly and signs locally —
// this server never sees a secret key.
import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import { extname, join, normalize } from "node:path";
import { fileURLToPath } from "node:url";

const root = fileURLToPath(new URL("../public/", import.meta.url));
const types = { ".html": "text/html; charset=utf-8", ".js": "text/javascript", ".mjs": "text/javascript", ".css": "text/css", ".json": "application/json", ".svg": "image/svg+xml" };
const port = Number(process.env.PORT || 4173);

createServer(async (req, res) => {
  try {
    const path = normalize(decodeURIComponent(new URL(req.url, "http://x").pathname)).replace(/^(\.\.[/\\])+/, "");
    // The UI imports the exact same core module the CLI/tests use.
    const file = path === "/src/escrow.mjs"
      ? fileURLToPath(new URL("./escrow.mjs", import.meta.url))
      : join(root, path === "/" ? "index.html" : path);
    if (path !== "/src/escrow.mjs" && !file.startsWith(root)) throw new Error("forbidden");
    const body = await readFile(file);
    res.writeHead(200, { "content-type": types[extname(file)] || "application/octet-stream", "cache-control": "no-store" });
    res.end(body);
  } catch {
    res.writeHead(404, { "content-type": "text/plain" });
    res.end("Not found");
  }
}).listen(port, () => console.log(`OrbitEscrow UI: http://localhost:${port}`));
