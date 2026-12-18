import { chromium } from "playwright-core";
let b = await chromium.launch({
  executablePath: "/usr/bin/chromium",
  args: ["--no-sandbox", "--enable-unsafe-swiftshader"],
});
let p = await b.newPage({ viewport: { width: 1366, height: 820 } });
p.on("pageerror", (e) => console.error(e.message));
p.on("console", (m) => {
  if (m.type() === "error") console.log(m.text().slice(0, 500));
});
await p.goto("http://localhost:3000");
await p.waitForTimeout(1800);
await p.screenshot({ path: "./lab.png" });
p.setDefaultTimeout(7000);
const button = async (name) =>
  p.getByRole("button", { name, exact: true }).click();
await button("Pour");
await button("Pour into Flask B");
await p.getByText("Precipitation", { exact: true }).first().waitFor();
await p.waitForTimeout(700);
await p.screenshot({ path: "./reaction.png" });
await button("Undo");
await button("Reset lab");
await button("Empty glassware");
await p.locator(".list button").first().click();
await button("Add to Beaker A");
await p.locator(".list button").nth(1).click();
await button("Add to Beaker A");
await p.getByText("Neutralisation", { exact: true }).first().waitFor();
await button("Save lab");
await button("Save snapshot");
await p.waitForTimeout(400);
await p.reload();
await p.getByText("Neutralisation", { exact: true }).first().waitFor();
await p.setViewportSize({ width: 390, height: 844 });
await p.waitForTimeout(600);
await p.screenshot({ path: "./mobile.png" });
await button("Inspector");
await button("Close inspector");
await button("Show library");
await button("Hide library");
await b.close();
