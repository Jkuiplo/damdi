import { defineConfig, devices } from "@playwright/test";

// Runs against an already running stack; nothing is started here.
//   BASE_URL         default http://localhost:8080 (the gateway)
//   CHROMIUM_PATH    use an installed Chromium (e.g. /usr/bin/chromium) instead of
//                    Playwright's own download (`npm run install-browser`)
const chromiumPath = process.env.CHROMIUM_PATH;

export default defineConfig({
  testDir: "tests",
  timeout: 90_000,              // the browser flow waits for the photo check
  expect: { timeout: 15_000 },  // the UI polls every ~3 s
  workers: 1,                   // both files use the same demo accounts
  reporter: [["list"], ["html", { open: "never" }]],
  use: {
    baseURL: process.env.BASE_URL ?? "http://localhost:8080",
    ignoreHTTPSErrors: true,    // the local HTTPS listener may use a self-signed certificate
    trace: "retain-on-failure",
    screenshot: "only-on-failure",
  },
  projects: [{
    name: "chromium",
    use: { ...devices["Desktop Chrome"], launchOptions: chromiumPath ? { executablePath: chromiumPath } : {} },
  }],
});
