/**
 * Paints the pictures with the great die. They need a browser, which has the pencils:
 *   node tests/eye.mjs   then open http://127.0.0.1:30079/ and wait until it says "Done"
 * Only this computer can reach the page. It writes nothing but the files named here.
 */
import http from "node:http";
import { existsSync, readFileSync, writeFileSync } from "node:fs";

const PAINTED = {
    "/banner.gif": "assets/banner.gif",
    "/name.webp": "assets/name.webp",
    "/strip.webp": "assets/strip.webp",
    "/ui/strip.webp": "../arc-ui/assets/strip.webp",
    "/ui/banner.gif": "../arc-ui/assets/banner.gif"
  },
  SHOWN = {
    "/": "tests/eye.html",
    "/try": "tests/try.html",
    "/gif.mjs": "tests/gif.mjs",
    "/lich-eye.mjs": "scripts/ui/lich-eye.mjs",
    "/watching-die.mjs": "scripts/ui/watching-die.mjs"
  },
  PORT = 30079;
http
  .createServer(async (request, response) => {
    const file = (request.method === "POST" ? PAINTED : SHOWN)[request.url.split("?")[0]];
    if (!file || (request.method === "GET" && !existsSync(file))) return response.writeHead(404).end();
    if (request.method === "POST") {
      const parts = [];
      for await (const part of request) parts.push(part);
      writeFileSync(file, Buffer.concat(parts));
      return response.end("ok");
    }
    const type = file.endsWith(".html") ? "text/html" : "text/javascript";
    return response.writeHead(200, { "content-type": type, "cache-control": "no-store" }).end(readFileSync(file));
  })
  .listen(PORT, "127.0.0.1", () => console.log(`http://127.0.0.1:${PORT}/`));
