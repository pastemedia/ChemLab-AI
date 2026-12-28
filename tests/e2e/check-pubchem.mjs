import { launchBrowser } from "./browser.mjs";

const browser = await launchBrowser();
try {
  const page = await browser.newPage();
  await page.goto(process.env.LAB_URL || "http://localhost:3000");
  page.on("console", (message) => {
    if (message.type() === "error") console.log(message.text().slice(0, 320));
  });
  const info = await page.evaluate(async () => {
    const { lookup } = await import("/src/structures.ts");
    try {
      return await lookup("glycerol", true);
    } catch (error) {
      return error.message;
    }
  });
  if (info.CID !== 753 || info.MolecularFormula !== "C3H8O3") {
    throw Error("Live PubChem check failed: " + JSON.stringify(info));
  }
  console.log(info);
} finally {
  await browser.close();
}
