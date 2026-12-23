import { browser } from "./browser.mjs";
import assert from "node:assert/strict";
const base = process.env.TWIN_URL ?? "http://127.0.0.1:5173/";
const connected = process.argv.includes("--connected");
const errors = [];
try {
  const p = await browser.newPage({ viewport: { width: 1210, height: 800 } });
  p.setDefaultTimeout(8000);
  p.on("pageerror", (e) => errors.push(e.message));
  p.on("console", (msg) => {
    if (msg.type() === "error") errors.push(msg.text().slice(0, 180));
  });
  const button = (name) => p.getByRole("button", { name, exact: true }).first();
  const mode = (name) =>
    p.getByLabel("Engineering view", { exact: true }).selectOption(name);
  const wait = (predicate) => p.waitForFunction(predicate);
  const status = () => p.locator(".benchBody").innerText();
  await p.goto(
    base + "?stats=1" + (connected ? "&controller=openplc&mode=edge" : ""),
  );
  await wait(() => window.twinReview?.sceneReady);
  assert.equal(
    await p.evaluate(
      () => !!window.twinReview.root.getObjectByName("CP-01-backplate"),
    ),
    false,
  );
  if (connected) {
    await wait(
      () =>
        window.twinReview.plc?.state === "Online" &&
        window.twinReview.mqtt?.state === "Connected",
    );
    await p.locator(".plcRun").click();
  }
  await p.getByRole("button", { name: /Camera view:/ }).click();
  await p.getByRole("button", { name: /Engineering views/ }).click();
  await wait(
    () => window.twinReview.root.getObjectByName("CP-01-hinge").rotation.y < -2,
  );
  const axes = await p.evaluate(() =>
    ["QS01", "QS01-switch", "QS01-shaft"].map((id) => {
      const { x, y } = window.twinReview.root.getObjectByName(id).position;
      return [x, y];
    }),
  );
  assert.deepEqual(axes[0], axes[1]);
  assert.deepEqual(axes[0], axes[2]);
  assert.equal(await p.locator(".benchHead h2").textContent(), "Electrical");
  assert.equal(
    await p.locator(".controllerLine [role=status]").textContent(),
    connected ? "Virtual PLC · Online" : "Simulated PLC",
  );
  const links = button("Links");
  const shortcuts = p.getByRole("navigation", { name: "Viewer links" });
  await links.click();
  assert.equal(
    await shortcuts
      .getByRole("link", { name: "Simulated PLC", exact: true })
      .getAttribute("href"),
    "?debug=1",
  );
  if (connected) {
    const virtual = shortcuts.getByRole("link", {
      name: "Virtual PLC",
      exact: true,
    });
    assert.equal(
      await virtual.getAttribute("href"),
      "?controller=openplc&debug=1&mode=edge",
    );
    assert.match(
      await shortcuts
        .getByRole("link", { name: /Node-RED/ })
        .getAttribute("href"),
      /^http:\/\/127\.0\.0\.1:\d+\/$/,
    );
  }
  await links.click();
  assert.equal(await shortcuts.isVisible(), false);
  await button("Inspect safety relays").click();
  await wait(() => window.twinReview.view === "Safety relays");
  assert.equal(await p.locator(".benchHead h2").textContent(), "Safety relays");
  assert.equal(await p.locator('.safetyRelay[data-state="Ready"]').count(), 2);
  const sr01 = p.locator(".safetyRelay").first();
  await button("Press E-stop").click();
  await wait(
    () => window.twinReview.sim.sequence.fault === "Emergency stop latched",
  );
  await sr01.getByText("Tripped").waitFor();
  await button("Release E-stop").click();
  await sr01.getByText("Reset required").waitFor();
  await wait(() => !window.twinReview.sim.state.mechanical.running);
  await button("Acknowledge").click();
  await wait(() => window.twinReview.sim.sequence.acknowledged);
  await button("Reset fault").click();
  await sr01.getByText("Ready").waitFor();
  assert.equal(
    await p.evaluate(() => window.twinReview.sim.state.mechanical.running),
    false,
  );
  await p
    .locator(".benchFoot")
    .getByRole("button", { name: "Start", exact: true })
    .click();
  await wait(() => window.twinReview.sim.state.mechanical.speed > 0.05);
  await button("Trace GS-01").click();
  await p.locator(".path").getByText("SR-02").waitFor();
  await mode("Electrical");
  console.log(
    "Safety relay trip, reset, separate restart and guard feedback passed",
  );
  await button("Drive keypad").click();
  await p.waitForTimeout(750);
  await p.mouse.click(507, 523);
  await wait(() => window.twinReview.sim.state.mechanical.speed === 0);
  await p.mouse.click(400, 523);
  await wait(() => window.twinReview.sim.state.mechanical.speed > 0.05);
  console.log("3D cabinet, physical VFD stop and start passed");
  await mode("PLC I/O");
  await p.getByLabel("Trace signal").selectOption("SV01_Extend");
  assert.match(await status(), /QW8.4/);
  await button("Modules").click();
  await wait(
    () =>
      window.twinReview.root.getObjectByName("RIO-01-face").material.map
        .version > 0,
  );
  await mode("Vision");
  await wait(
    () =>
      !!window.twinReview.captured &&
      !!window.twinReview.sim.history.vision.completed,
  );
  await p.locator(".inspectionImage").waitFor();
  await mode("Product tracking");
  await wait(() => window.twinReview.overlays.ids);
  await mode("Mechanical");
  await wait(() => !window.twinReview.overlays.ids);
  await mode("Pneumatic");
  await button("Open guard").click();
  await wait(
    () =>
      window.twinReview.root.getObjectByName("GD-01-lid").rotation.z > 1.3 &&
      window.twinReview.sim.sequence.fault === "Guard open",
  );
  await button("Close guard").click();
  await wait(() => !window.twinReview.sim.state.mechanical.running);
  await button("Acknowledge").click();
  await wait(() => window.twinReview.sim.sequence.acknowledged);
  await button("Reset fault").click();
  await wait(() => !window.twinReview.sim.sequence.fault);
  await button("Gauge").click();
  await p.getByLabel("Regulator pressure").fill("3.5");
  await wait(
    () =>
      window.twinReview.root.getObjectByName("FR-01-needle").rotation.z > 0 &&
      window.twinReview.sim.sequence.fault === "Pressure unavailable",
  );
  await mode("Fault finding");
  await p.locator(".faultSwitch").filter({ hasText: "PS-01" }).click();
  await wait(() => window.twinReview.sim.station.pressure);
  console.log(
    "Signal tracing, vision, tracking, guard, acknowledgement and pressure passed",
  );
  await mode("Network");
  if (connected) {
    await p.getByText("Reachable", { exact: true }).waitFor();
    await button("Suspend MQTT").click();
    await wait(() => window.twinReview.mqttSuspended);
    const t = await p.evaluate(() => window.twinReview.sim.state.time);
    await p.waitForTimeout(300);
    assert.ok((await p.evaluate(() => window.twinReview.sim.state.time)) > t);
    await button("Resume MQTT").click();
    await wait(() => window.twinReview.mqtt?.state === "Connected");
    console.log(
      "Node-RED HTTP check, MQTT interruption and resume with live PLC passed",
    );
  }
  await mode("Electrical");
  await button("Close door").click();
  await wait(
    () =>
      window.twinReview.root.getObjectByName("CP-01-hinge").rotation.y === 0,
  );
  await button("Close engineering").click();
  await wait(() => !window.twinReview.root.getObjectByName("CP-01-backplate"));
  assert.deepEqual(errors, []);
  console.log("Engineering resources removed, no browser errors");
} finally {
  await browser.close();
}
