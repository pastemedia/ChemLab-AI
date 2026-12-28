import { existsSync } from "node:fs";
import { chromium } from "playwright-core";

const CANDIDATE_PATHS = [
  process.env.CHROMIUM_PATH,
  "/usr/bin/chromium",
  "/usr/bin/chromium-browser",
  "/usr/bin/google-chrome",
  "/usr/bin/google-chrome-stable",
].filter(Boolean);

export function launchBrowser() {
  const executablePath = CANDIDATE_PATHS.find((candidate) =>
    existsSync(candidate),
  );
  return chromium.launch({
    ...(executablePath ? { executablePath } : {}),
    args: ["--no-sandbox", "--enable-unsafe-swiftshader"],
  });
}
