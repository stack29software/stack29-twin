import assert from "node:assert/strict";
import { browser, open } from "./browser.mjs";
try {
  const p = await open(1440, 900, 1, "?stats=1&quality=medium");
  const c = await p.context().newCDPSession(p);
  await c.send("HeapProfiler.enable");
  await p.waitForTimeout(4000);
  const stats = async () => {
    await c.send("HeapProfiler.collectGarbage");
    return (await c.send("Runtime.getHeapUsage")).usedSize;
  };
  console.log("Start live JS heap", await stats());
  await p.evaluate(() => {
    const r = window.twinReview;
    r.reset();
    const start = performance.now();
    const data = (window.check = {
      start,
      last: start,
      frames: 0,
      errors: 0,
      lastID: r.sim.state.introduced,
      peakTimeError: 0,
    });
    const gl = document.querySelector("canvas").getContext("webgl2");
    const clear = gl.clear;
    gl.clear = function (...args) {
      if (
        args[0] & gl.COLOR_BUFFER_BIT &&
        !gl.getParameter(gl.FRAMEBUFFER_BINDING)
      ) {
        data.frames++;
        const s = r.sim.state;
        if (
          s.introduced !== s.discharged + s.rejected + s.active ||
          s.products.some(
            (p) => p.gap !== null && p.gap < r.sim.config.spacing - 1e-6,
          )
        )
          data.errors++;
        if (s.introduced !== data.lastID) {
          if (
            s.products.at(-1).id !== data.lastID + 1 ||
            new Set(s.products.map((p) => p.id)).size !== s.products.length
          )
            data.errors++;
          data.lastID = s.introduced;
        }
        data.peakTimeError = Math.max(
          data.peakTimeError,
          Math.abs((performance.now() - start) / 1000 - s.time),
        );
      }
      return clear.apply(this, args);
    };
  });
  for (let i = 0; i < 10; i++) {
    await p.waitForTimeout(60000);
    const live = await stats();
    const sample = await p.evaluate(() => {
      const { sim, microseconds } = window.twinReview,
        s = sim.state,
        a = window.check,
        t = performance.now();
      const row = {
        elapsed: (t - a.start) / 1000,
        fps: (a.frames * 1000) / (t - a.last),
        time: s.time,
        travel: s.mechanical.travel,
        counts: [s.introduced, s.discharged, s.active],
        eyes: s.sensors.map((e) => e.count),
        errors: a.errors,
        peakTimeError: a.peakTimeError,
        microseconds,
        stats: document.querySelector(".stats").textContent,
      };
      a.frames = 0;
      a.last = t;
      return row;
    });
    console.log("minute", i + 1, "live", live, sample);
    assert.equal(sample.errors, 0);
    assert.ok(Math.abs(sample.travel - 0.36 * sample.time) < 1e-6);
  }
} finally {
  await browser.close();
}
