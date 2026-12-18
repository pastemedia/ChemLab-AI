import { chromium } from "playwright-core";
const b = await chromium.launch({
  executablePath: "/usr/bin/chromium",
  args: ["--no-sandbox", "--enable-unsafe-swiftshader"],
});
try {
  const p = await b.newPage();
  await p.goto("http://localhost:3000");
  p.on("console", (m) => {
    if (m.type() === "error") console.log(m.text().slice(0, 320));
  });
  const info = await p.evaluate(async () => {
    const { lookup } = await import("/structures.ts");
    try {
      return await lookup("glycerol", true);
    } catch (e) {
      return e.message;
    }
  });
  if (info.CID !== 753 || info.MolecularFormula !== "C3H8O3")
    throw Error("Live PubChem check failed: " + JSON.stringify(info));
  console.log(info);
} finally {
  await b.close();
}
