import assert from "node:assert/strict";
import { launchBrowser } from "./browser.mjs";
const browser = await launchBrowser();
try {
  const page = await browser.newPage({
    viewport: { width: 1360, height: 880 },
  });
  const errors = [],
    requests = [];
  page.on("pageerror", (e) => errors.push(e.message));
  page.setDefaultTimeout(15000);
  const click = (name) =>
    page.getByRole("button", { name, exact: true }).click();
  const url =
    (process.env.LAB_URL || "http://localhost:3000") + "/?fallback2d=1";
  const key = "fake-test-key-only";
  let mode = "fail";
  const handle = async (route) => {
    const req = route.request();
    const path = new URL(req.url()).pathname;
    const body = req.postDataJSON();
    requests.push({ path, body, headers: req.headers() });
    const json = (payload, status = 200) =>
      route.fulfill({
        status,
        json: payload,
        headers: { "Access-Control-Allow-Origin": "*" },
      });
    if (body?.messages && JSON.parse(body.messages[1].content).records) {
      const { records } = JSON.parse(body.messages[1].content);
      const link = records[0].facts.find((f) => f.property.startsWith("Link"));
      const message = {
        content: JSON.stringify({
          answer:
            records.length === 2
              ? "Graph comparison response"
              : "Graph record response",
          references: records.length === 2 ? ["A1", "B1"] : ["A1", link.ref],
        }),
      };
      return json({ choices: [{ message }] });
    }
    if (path === "/api/tags")
      return json({ models: [{ name: "demo:local" }, { name: "demo:cloud" }] });
    if (path === "/api/generate") return json({ done: true });
    if (body?.messages && JSON.parse(body.messages[1].content).groups) {
      const message = {
        content: JSON.stringify({
          group: 0,
          reactants: [0, 1],
          products: ["Cu(OH)2"],
        }),
      };
      return json(
        path === "/api/chat" ? { message } : { choices: [{ message }] },
      );
    }
    if (body?.messages && JSON.parse(body.messages[1].content).quantities) {
      const message = {
        content: JSON.stringify({
          operation: "amount",
          inputs: [1, 0],
          result: 0.5,
        }),
      };
      return json(
        path === "/api/chat" ? { message } : { choices: [{ message }] },
      );
    }
    if (path === "/api/chat")
      return json({ message: { content: "Simulated local model reply" } });
    if (mode === "fail") return json({ error: key }, 401);
    if (mode === "delay") {
      await new Promise((r) => setTimeout(r, 1500));
    }
    return json({ choices: [{ message: { content: "Simulated API reply" } }] });
  };
  await page.route("http://127.0.0.1:11434/**", handle);
  await page.route("https://model.example/**", handle);
  await page.goto(url);
  await click("Reset lab");
  await click("Restore sample solutions");
  await click("Lab tutor");
  await click("Mass and yield");
  await page
    .getByText(/Local tutor · Alchemist Engine/)
    .first()
    .waitFor();
  assert.equal(requests.length, 0);
  const settings = page.getByText(/Optional AI ·/);
  await settings.click();
  await click("Find local models");
  await page.getByLabel("Installed model").waitFor();
  assert.equal(
    await page.getByLabel("Installed model").locator("option").count(),
    1,
  );
  await click("Load model");
  await click("Explain with AI");
  await page.getByText("Simulated local model reply").waitFor();
  assert.deepEqual(
    requests.map((r) => r.path),
    ["/api/tags", "/api/generate", "/api/chat"],
  );
  assert.equal(requests[1].body.model, "demo:local");
  assert.equal(requests[2].headers.authorization, undefined);
  await click("Disconnect AI");
  await settings.click();
  await page.getByLabel("Model provider").selectOption("api");
  await page.getByLabel("API base URL").fill("https://model.example/v1");
  await page.getByLabel("Model ID").fill("test-model");
  await page.getByLabel("API key").fill(key);
  await click("Use API");
  await click("Why this pH?");
  assert.equal(requests.length, 3);
  await click("Explain with AI");
  await page.getByText(/Access denied/).waitFor();
  assert.equal(requests[3].headers.authorization, "Bearer " + key);
  assert.equal(requests[3].path, "/v1/chat/completions");
  const body = requests[3].body;
  assert.equal(body.model, "test-model");
  assert.equal(body.messages.length, 2);
  assert.equal(JSON.parse(body.messages[1].content).question, "Why this pH?");
  assert.ok(!JSON.stringify(body).includes("Mass and yield"));
  assert.ok(!(await page.locator("body").innerText()).includes(key));
  mode = "success";
  await click("Retry AI explanation");
  await page.getByText("Simulated API reply").waitFor();
  await click("Try example");
  await click("Calculate with AI");
  await page.getByText("Calculated result · 0.005 mol").waitFor();
  await page.getByText(/local calculation differs/).waitFor();
  const submitted = () => JSON.parse(requests.at(-1).body.messages[1].content);
  assert.equal(submitted().quantities.length, 2);
  await page.getByLabel("Include sample measurements").check();
  await click("Calculate with AI");
  await page.getByText("Calculated result · 0.005 mol").waitFor();
  assert.equal(submitted().quantities[2].label, "Sample volume");
  await click("Predict");
  await click("Review reaction with AI");
  await page.getByText("Matches engine stoichiometry").waitFor();
  assert.equal(submitted().groups[0].species[0].charge, 2);
  assert.ok(!JSON.stringify(submitted()).includes(key));
  await click("Return to current vessel");
  assert.equal(await page.getByText("Matches engine stoichiometry").count(), 0);
  await click("Close");
  await click("Lab tutor");
  await page.getByText(/Custom API · test-model/).waitFor();
  await click("Close");
  await click("ChemGraph");
  const before = requests.length;
  await click("ChemGraph AI");
  assert.equal(requests.length, before);
  await page
    .getByLabel("ChemGraph question")
    .fill("Which ions does this contain?");
  await click("Ask ChemGraph");
  await page.getByText("Graph record response").waitFor();
  assert.equal(submitted().records.length, 1);
  assert.equal(submitted().question, "Which ions does this contain?");
  assert.deepEqual(Object.keys(submitted()).sort(), ["question", "records"]);
  await page.locator(".graph-ai article button").first().click();
  await page
    .locator(".graphhead h2")
    .filter({ hasText: /copper/i })
    .waitFor();
  assert.equal(await page.getByText("Graph record response").count(), 0);
  await click("Compare");
  await click("Ask ChemGraph");
  await page.getByText("Graph comparison response").waitFor();
  assert.equal(submitted().records.length, 2);
  await page.getByLabel("Compare with").selectOption("element:Ag");
  assert.equal(await page.getByText("Graph comparison response").count(), 0);
  await click("Close");
  await click("Lab tutor");
  await click("Explain reaction");
  mode = "delay";
  await click("Explain with AI");
  await click("Cancel AI request");
  await page.waitForTimeout(1800);
  assert.equal(await page.getByText("Simulated API reply").count(), 0);
  assert.ok(
    !(await page.evaluate(
      (k) => JSON.stringify([localStorage, sessionStorage]).includes(k),
      key,
    )),
  );
  await page.reload();
  await click("Lab tutor");
  await settings.waitFor();
  assert.equal(await page.getByText(/Custom API · test-model/).count(), 0);
  assert.deepEqual(errors, []);
  console.log(
    "Ollama and compatible API mocks passed, including retry, cancellation, session isolation and reset",
  );
} finally {
  await browser.close();
}
