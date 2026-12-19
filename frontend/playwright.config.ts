import { defineConfig } from "@playwright/test";
import path from "node:path";

const isCI = Boolean(process.env.CI);
const apiPort = Number(process.env.KAUTILYA_E2E_PORT || 8011);
const managed = process.env.KAUTILYA_E2E_MANAGED === "1";
// Only use this against an isolated offline server with disposable credentials.
const builtOffline = managed && process.env.KAUTILYA_E2E_BUILT_OFFLINE === "1";
if (builtOffline && (!process.env.KAUTILYA_AUTH_DIR || process.env.KAUTILYA_OFFLINE !== "1")) {
  throw new Error("Set an isolated KAUTILYA_AUTH_DIR and KAUTILYA_OFFLINE=1 first.");
}
const frontendDir = process.cwd();
const backendDir = path.resolve(frontendDir, "../backend");

const stateDir = process.env.KAUTILYA_AUTH_DIR
  ? path.resolve(process.env.KAUTILYA_AUTH_DIR)
  : path.resolve(frontendDir, ".e2e-state");

const existingPyPath = process.env.PYTHONPATH
  ? process.env.PYTHONPATH.split(path.delimiter).filter(Boolean)
  : [];
const mergedPyPath = existingPyPath.includes(backendDir)
  ? existingPyPath.join(path.delimiter)
  : [backendDir, ...existingPyPath].join(path.delimiter);

const managedEnv: Record<string, string> = managed
  ? {
    PYTHONPATH: mergedPyPath,
    PYTHONUNBUFFERED: "1",
    KAUTILYA_AUTH_DIR: stateDir,
    KAUTILYA_DEMO_GMAIL: "0",
    KAUTILYA_CERT_DIR:
      process.env.KAUTILYA_CERT_DIR || path.join(stateDir, "certs"),
    KAUTILYA_STATE_DB:
      process.env.KAUTILYA_STATE_DB || path.join(stateDir, "state.sqlite3"),
    KAUTILYA_FREEZE_DB:
      process.env.KAUTILYA_FREEZE_DB || path.join(stateDir, "freeze.sqlite3"),
  }
  : {};

if (managed) {
  Object.assign(process.env, managedEnv);
}

const pythonBin = process.env.KAUTILYA_PYTHON?.trim() || "python";
const browserChannel = process.env.PLAYWRIGHT_CHANNEL?.trim() || undefined;

export default defineConfig({
  testDir: "./e2e",
  outputDir: "./test-results",
  workers: 1,
  fullyParallel: false,
  forbidOnly: isCI,
  timeout: 60_000,
  retries: 0,
  reporter: isCI
    ? [["list"], ["html", { outputFolder: "playwright-report", open: "never" }]]
    : [["list"]],
  webServer: managed && !builtOffline
    ? [
      {
        command: `${pythonBin} -m uvicorn kautilya.api.main:app --host 127.0.0.1 --port ${apiPort}`,
        cwd: backendDir,
        env: managedEnv,
        url: `http://127.0.0.1:${apiPort}/health`,
        timeout: 60_000,
        reuseExistingServer: false,
        stdout: "pipe",
        stderr: "pipe",
      },
      {
        command: "npm run dev -- --host 127.0.0.1 --port 5177 --strictPort",
        cwd: frontendDir,
        env: {
          KAUTILYA_DEV_API: `http://127.0.0.1:${apiPort}`,
        },
        url: "http://127.0.0.1:5177",
        timeout: 60_000,
        reuseExistingServer: false,
        stdout: "pipe",
        stderr: "pipe",
      },
    ]
    : undefined,
  use: {
    baseURL:
      builtOffline ? "http://127.0.0.1:8050" : process.env.PLAYWRIGHT_BASE_URL ||
      (managed ? "http://127.0.0.1:5177" : "http://127.0.0.1:5173"),
    browserName: "chromium",
    ...(browserChannel ? { channel: browserChannel } : {}),
    headless: true,
    viewport: { width: 1440, height: 900 },
    trace: "retain-on-failure",
    screenshot: "only-on-failure",
    video: process.env.KAUTILYA_E2E_NO_VIDEO === "1" ? "off" : "retain-on-failure",
  },
});
