const { spawn } = require("node:child_process");
const path = require("node:path");

const rootDir = path.resolve(__dirname, "..");
const backendDir = path.join(rootDir, "apps", "backend");
const nestCli = path.join(
  backendDir,
  "node_modules",
  "@nestjs",
  "cli",
  "bin",
  "nest.js",
);

const startedAt = Date.now();
console.log("[backend-dev] Starting Nest dev server...");

const child = spawn(
  process.execPath,
  [
    nestCli,
    "start",
    "--watch",
    "--config",
    "nest-cli.dev.json",
    "--path",
    "tsconfig.dev.json",
  ],
  {
    cwd: backendDir,
    stdio: "inherit",
    shell: false,
  },
);

child.on("spawn", () => {
  console.log(`[backend-dev] Nest CLI spawned in ${Date.now() - startedAt}ms`);
});

child.on("exit", (code, signal) => {
  if (signal) {
    process.kill(process.pid, signal);
    return;
  }

  process.exit(code ?? 0);
});
