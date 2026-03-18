import { spawn } from "node:child_process";
import { watch } from "node:fs";
import { fileURLToPath } from "node:url";
import path from "node:path";

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const viteOrigin = process.env.SCROLLRACK_DEV_SERVER_URL ?? "http://127.0.0.1:5173";
const cargoCommand = process.platform === "win32" ? "cargo.exe" : "cargo";
const npmCommand = process.platform === "win32" ? "npm.cmd" : "npm";
const watchTargets = [
  { path: "src", recursive: true },
  { path: "Cargo.toml", recursive: false },
  { path: "Cargo.lock", recursive: false },
];

let serverProcess = null;
let shuttingDown = false;
let restartTimer = null;
let serverGeneration = 0;

function prefixedEnv(extra = {}) {
  return {
    ...process.env,
    SCROLLRACK_DEV_SERVER_URL: viteOrigin,
    ...extra,
  };
}

function spawnVite() {
  const child = spawn(npmCommand, ["run", "dev"], {
    cwd: repoRoot,
    env: prefixedEnv(),
    stdio: "inherit",
  });

  child.on("exit", (code, signal) => {
    if (!shuttingDown) {
      console.error(`[dev:server] Vite exited unexpectedly (${signal ?? code ?? "unknown"}).`);
      shutdown(signal ? 1 : (code ?? 1));
    }
  });

  return child;
}

function spawnServer() {
  serverGeneration += 1;
  console.log(`[dev:server] starting Rust server (generation ${serverGeneration})`);

  const child = spawn(cargoCommand, ["run"], {
    cwd: repoRoot,
    env: prefixedEnv(),
    stdio: "inherit",
  });

  child.on("exit", (code, signal) => {
    if (!shuttingDown && child === serverProcess && code !== 0) {
      console.error(`[dev:server] Rust server exited (${signal ?? code ?? "unknown"}). Waiting for changes to restart.`);
    }
  });

  serverProcess = child;
}

function stopServer() {
  if (!serverProcess || serverProcess.exitCode !== null || serverProcess.signalCode !== null) {
    serverProcess = null;
    return Promise.resolve();
  }

  const child = serverProcess;
  serverProcess = null;

  return new Promise((resolve) => {
    const killTimer = setTimeout(() => {
      if (child.exitCode === null && child.signalCode === null) {
        child.kill("SIGKILL");
      }
    }, 5_000);

    child.once("exit", () => {
      clearTimeout(killTimer);
      resolve();
    });

    child.kill("SIGTERM");
  });
}

async function restartServer(reason) {
  if (shuttingDown) {
    return;
  }

  console.log(`[dev:server] change detected in ${reason}; restarting Rust server`);
  await stopServer();
  if (!shuttingDown) {
    spawnServer();
  }
}

function scheduleRestart(reason) {
  if (restartTimer) {
    clearTimeout(restartTimer);
  }

  restartTimer = setTimeout(() => {
    restartTimer = null;
    void restartServer(reason);
  }, 150);
}

function installWatchers() {
  return watchTargets.map((target) =>
    watch(path.join(repoRoot, target.path), { recursive: target.recursive }, (_eventType, filename) => {
      const label = target.recursive && filename ? path.join(target.path, filename) : target.path;
      scheduleRestart(label);
    }),
  );
}

async function shutdown(code = 0) {
  if (shuttingDown) {
    return;
  }

  shuttingDown = true;
  watchers.forEach((watcher) => watcher.close());
  await stopServer();

  if (viteProcess.exitCode === null && viteProcess.signalCode === null) {
    viteProcess.kill("SIGTERM");
  }

  process.exit(code);
}

const viteProcess = spawnVite();
const watchers = installWatchers();
spawnServer();

process.on("SIGINT", () => void shutdown(0));
process.on("SIGTERM", () => void shutdown(0));
