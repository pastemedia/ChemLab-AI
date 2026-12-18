import { execFile } from "node:child_process";
import { existsSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";
const root = fileURLToPath(new URL(".", import.meta.url));
const python =
  root +
  (process.platform === "win32"
    ? ".venv/Scripts/python.exe"
    : ".venv/bin/python");
let running = 0;
function attach(server) {
  server.middlewares.use("/api/chemmcp", async (req, res) => {
    const reply = (status, body) => {
      res.writeHead(status, {
        "Content-Type": "application/json",
        "Cache-Control": "no-store",
      });
      res.end(JSON.stringify(body));
    };
    if (
      req.method !== "POST" ||
      !req.headers["content-type"]?.startsWith("application/json") ||
      req.headers["sec-fetch-site"] === "cross-site"
    )
      return reply(400, {});
    if (!existsSync(python)) return reply(503, {});
    if (running >= 2) return reply(429, {});
    running++;
    try {
      let raw = "";
      for await (const chunk of req) {
        raw += chunk;
        if (raw.length > 2048) return reply(413, {});
      }
      const { smiles } = JSON.parse(raw);
      if (
        typeof smiles !== "string" ||
        smiles.length > 512 ||
        !smiles ||
        /\s/.test(smiles)
      )
        return reply(400, {});
      const job = promisify(execFile)(python, [root + "server/analyze.py"], {
        timeout: 12000,
        maxBuffer: 65536,
      });
      job.child.stdin.on("error", () => {});
      job.child.stdin.end(JSON.stringify({ smiles }));
      const { stdout } = await job;
      reply(200, JSON.parse(stdout));
    } catch {
      reply(422, {});
    } finally {
      running--;
    }
  });
}
export default {
  plugins: [
    {
      name: "chemlab-local-tools",
      configureServer: attach,
      configurePreviewServer: attach,
    },
  ],
};
