const net = require("node:net");
const { spawn } = require("node:child_process");

const args = process.argv.slice(2);
const separatorIndex = args.indexOf("--");
const waitArgs = separatorIndex === -1 ? args : args.slice(0, separatorIndex);
const command = separatorIndex === -1 ? [] : args.slice(separatorIndex + 1);
const [host, portRaw] = waitArgs;
const timeoutArgIndex = waitArgs.indexOf("--timeout");
const timeoutArg =
  timeoutArgIndex === -1 ? undefined : waitArgs[timeoutArgIndex + 1];
const port = Number(portRaw);
const timeoutMs = Number(timeoutArg || process.env.WAIT_FOR_PORT_TIMEOUT_MS || 120000);
const retryMs = Number(process.env.WAIT_FOR_PORT_RETRY_MS || 500);
const startedAt = Date.now();

if (
  !host ||
  !Number.isInteger(port) ||
  !Number.isFinite(timeoutMs) ||
  separatorIndex === -1 ||
  command.length === 0
) {
  console.error(
    "Usage: node scripts/wait-for-port.js <host> <port> [--timeout ms] -- <command> [args...]",
  );
  process.exit(1);
}

function canConnect() {
  return new Promise((resolve) => {
    const socket = net.createConnection({ host, port });

    socket.once("connect", () => {
      socket.destroy();
      resolve(true);
    });

    socket.once("error", () => {
      socket.destroy();
      resolve(false);
    });

    socket.setTimeout(retryMs, () => {
      socket.destroy();
      resolve(false);
    });
  });
}

function runCommand() {
  const child = spawn(command[0], command.slice(1), {
    stdio: "inherit",
    shell: process.platform === "win32",
  });

  child.on("exit", (code, signal) => {
    if (signal) {
      process.kill(process.pid, signal);
      return;
    }

    process.exit(code ?? 0);
  });
}

(async function waitForPort() {
  while (Date.now() - startedAt < timeoutMs) {
    if (await canConnect()) {
      console.log(`[wait-for-port] ${host}:${port} is ready`);
      runCommand();
      return;
    }

    await new Promise((resolve) => setTimeout(resolve, retryMs));
  }

  console.error(
    `[wait-for-port] Timed out after ${timeoutMs}ms waiting for ${host}:${port}`,
  );
  process.exit(1);
})();
