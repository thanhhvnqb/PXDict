import { defineConfig, devices } from "@playwright/test";

export default defineConfig({
  testDir: "./e2e",
  reporter: "junit",
  use: { baseURL: "http://127.0.0.1:4173", locale: "en", screenshot: "on" },
  projects: [
    { name: "desktop", outputDir: "test-results/desktop", use: { ...devices["Desktop Chrome"] } },
    { name: "mobile", outputDir: "test-results/mobile", use: { ...devices["Pixel 7"], browserName: "chromium" } },
  ],
});
