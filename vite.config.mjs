import { spawn } from "node:child_process";
import { existsSync } from "node:fs";
import { fileURLToPath } from "node:url";

const root = fileURLToPath(new URL(".", import.meta.url));
const defaultPython =
  root +
  (process.platform === "win32"
    ? ".venv/Scripts/python.exe"
    : ".venv/bin/python");
const python = process.env.CHEMLAB_PYTHON || defaultPython;

let running = 0;
let workerChild = null;
let workerUrlPromise = null;
let shutdownRegistered = false;

function stopWorker() {
  if (workerChild && !workerChild.killed) {
    workerChild.kill();
  }
  workerChild = null;
  workerUrlPromise = null;
}

function getWorkerUrl() {
  if (process.env.CHEMMCP_URL) {
    return Promise.resolve(process.env.CHEMMCP_URL.replace(/\/$/, ""));
  }
  if (!workerUrlPromise) {
    workerUrlPromise = new Promise((resolve, reject) => {
      const child = spawn(python, [root + "server/service.py"], {
        env: { ...process.env, CHEMMCP_HOST: "127.0.0.1", CHEMMCP_PORT: "0" },
        stdio: ["ignore", "pipe", "pipe"],
      });
      workerChild = child;

      if (!shutdownRegistered) {
        shutdownRegistered = true;
        process.once("exit", stopWorker);
      }

      let stdoutBuffer = "";
      let settled = false;

      const timer = setTimeout(() => {
        if (!settled) {
          settled = true;
          stopWorker();
          reject(new Error("ChemMCP worker timed out while starting"));
        }
      }, 10000);

      child.stdout.on("data", (chunk) => {
        if (settled) return;
        stdoutBuffer += chunk.toString("utf8");
        const match = stdoutBuffer.match(/^READY (\d+)\r?\n/m);
        if (match) {
          settled = true;
          clearTimeout(timer);
          resolve(`http://127.0.0.1:${match[1]}`);
        }
      });

      child.on("error", (error) => {
        clearTimeout(timer);
        if (workerChild === child) {
          workerChild = null;
          workerUrlPromise = null;
        }
        if (!settled) {
          settled = true;
          reject(error);
        }
      });

      child.on("exit", () => {
        clearTimeout(timer);
        if (workerChild === child) {
          workerChild = null;
          workerUrlPromise = null;
        }
        if (!settled) {
          settled = true;
          reject(new Error("ChemMCP worker exited before becoming ready"));
        }
      });
    });
  }
  return workerUrlPromise;
}

function attach(server) {
  server.httpServer?.once("close", stopWorker);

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
      req.headers["content-type"]?.split(";", 1)[0].trim().toLowerCase() !==
        "application/json" ||
      req.headers["sec-fetch-site"] === "cross-site"
    ) {
      return reply(400, {});
    }

    if (!process.env.CHEMMCP_URL && !existsSync(python)) {
      return reply(503, {});
    }

    if (running >= 2) return reply(429, {});
    running++;

    try {
      const chunks = [];
      let bytes = 0;
      for await (const chunk of req) {
        bytes += chunk.length;
        if (bytes > 2048) return reply(413, {});
        chunks.push(chunk);
      }

      const { smiles } = JSON.parse(Buffer.concat(chunks).toString("utf8"));
      if (
        typeof smiles !== "string" ||
        smiles.length > 512 ||
        !smiles ||
        /\s/.test(smiles)
      ) {
        return reply(400, {});
      }

      const baseUrl = await getWorkerUrl();
      const upstream = await fetch(`${baseUrl}/api/chemmcp`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ smiles }),
        signal: AbortSignal.timeout(12000),
      });
      const data = await upstream.json().catch(() => ({}));
      reply(upstream.status, data);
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
  build: {
    rolldownOptions: {
      output: {
        codeSplitting: {
          // Keep shared React runtime dependencies outside the optional 3D chunks.
          includeDependenciesRecursively: false,
          groups: [
            {
              name: "three-vendor",
              test: /node_modules[\\/]three[\\/]/,
            },
            {
              name: "r3f-vendor",
              test: /node_modules[\\/]@react-three[\\/]fiber[\\/]/,
            },
            {
              name: "icons-vendor",
              test: /node_modules[\\/]lucide-react[\\/]/,
            },
          ],
        },
      },
    },
  },
};
