// Lokaler Testserver: liefert dist/ aus und beantwortet /rest/v1/rpc/* mit der Test-Datenbank.
import http from "node:http";
import { readFileSync, existsSync } from "node:fs";
import { extname, join, normalize as norm } from "node:path";
import { startDb, sampleKv } from "./db.mjs";

const types = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".png": "image/png", ".webmanifest": "application/manifest+json" };
export async function startServer(port = 4600, dist = new URL("../dist", import.meta.url).pathname, kv = sampleKv) {
  const { db, rpc } = await startDb(kv);
  const server = http.createServer(async (req, res) => {
    const path = new URL(req.url, "http://x").pathname;
    if (path.startsWith("/rest/v1/rpc/")) {
      let body = "";
      for await (const c of req) body += c;
      try {
        const r = await rpc(path.split("/").pop(), JSON.parse(body || "{}"));
        res.writeHead(200, { "Content-Type": "application/json" }).end(JSON.stringify(r));
      } catch (e) { console.error("RPC", path, e.message); res.writeHead(400).end(JSON.stringify({ message: e.message })); }
      return;
    }
    let f = join(dist, norm(decodeURIComponent(path)));
    if (path.endsWith("/")) f = join(f, "index.html");
    if (!existsSync(f)) return res.writeHead(404).end();
    res.writeHead(200, { "Content-Type": types[extname(f)] || "application/octet-stream" }).end(readFileSync(f));
  });
  await new Promise((r) => server.listen(port, r));
  return { db, rpc, close: () => { server.close(); return db.close(); } };
}
