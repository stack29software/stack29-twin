import assert from "node:assert/strict";
import { browser, open } from "./browser.mjs";

const timeGPU = process.env.TWIN_GPU !== "0";

// One full revolution at constant elevation. Use real OrbitControls input and
// measure intervals between WebGL clears instead of assuming each RAF drew.
async function orbit(page, duration, moving) {
  return page.evaluate(
    async ([ms, gpu, moving]) => {
      const canvas = document.querySelector("canvas");
      const gl = canvas.getContext("webgl2");
      const clears = [];
      const clear = gl.clear;
      let drawing = false;
      let calls = 0,
        maxCalls = 0,
        triangles = 0,
        maxTriangles = 0;
      const methods = [
        "drawElements",
        "drawArrays",
        "drawElementsInstanced",
        "drawArraysInstanced",
      ];
      const originals = methods.map((k) => gl[k]);
      methods.forEach((k, j) => {
        gl[k] = function (...args) {
          calls++;
          if (args[0] === gl.TRIANGLES)
            triangles +=
              (args[k.includes("Elements") ? 1 : 2] *
                (k.endsWith("Instanced") ? args.at(-1) : 1)) /
              3;
          return originals[j].apply(this, args);
        };
      });
      // Group shadow and colour clears in one synchronous WebGL render.
      const ext = gpu && gl.getExtension("EXT_disjoint_timer_query_webgl2");
      const queries = [];
      if (ext) gl.getParameter(ext.GPU_DISJOINT_EXT);
      gl.clear = function (...args) {
        if (drawing) return clear.apply(gl, args);
        drawing = true;
        clears.push(performance.now());
        queueMicrotask(() => {
          drawing = false;
          maxCalls = Math.max(maxCalls, calls);
          maxTriangles = Math.max(maxTriangles, triangles);
          calls = triangles = 0;
        });
        if (ext && clears.length % 10 === 1) {
          const q = gl.createQuery();
          gl.beginQuery(ext.TIME_ELAPSED_EXT, q);
          queries.push(q);
          queueMicrotask(() => gl.endQuery(ext.TIME_ELAPSED_EXT));
        }
        return clear.apply(gl, args);
      };
      const samples = [];
      const overlay = document.querySelector(".stats");
      const observer = new MutationObserver(() =>
        samples.push(overlay.textContent),
      );
      observer.observe(overlay, { childList: true });
      function pointer(type, t) {
        canvas.dispatchEvent(
          new PointerEvent(type, {
            bubbles: true,
            button: 0,
            buttons: type === "pointerup" ? 0 : 1,
            pointerId: 1,
            pointerType: "mouse",
            clientX: innerWidth * 0.5 - (t * canvas.clientHeight) / 0.68,
            clientY: innerHeight / 2,
          }),
        );
      }
      if (moving) pointer("pointerdown", 0);
      await new Promise((resolve) => {
        const start = performance.now();
        function frame() {
          const t = Math.min(1, (performance.now() - start) / ms);
          if (moving) pointer("pointermove", t);
          if (t < 1) requestAnimationFrame(frame);
          else
            requestAnimationFrame(() => {
              if (moving) pointer("pointerup", 1);
              resolve();
            });
        }
        requestAnimationFrame(frame);
      });
      observer.disconnect();
      const end = clears.length;
      if (window.twinReview.sim.status === "Paused")
        await new Promise((resolve) => setTimeout(resolve, 340));
      methods.forEach((k, j) => (gl[k] = originals[j]));
      gl.clear = clear;
      const valid = ext && !gl.getParameter(ext.GPU_DISJOINT_EXT);
      const gpuMs = valid
        ? queries
            .filter((q) => gl.getQueryParameter(q, gl.QUERY_RESULT_AVAILABLE))
            .map((q) => gl.getQueryParameter(q, gl.QUERY_RESULT) / 1e6)
            .sort((a, b) => a - b)
        : [];
      for (const q of queries) gl.deleteQuery(q);
      const times = clears
        .slice(1, end)
        .map((t, i) => t - clears[i])
        .sort((a, b) => a - b);
      const mean = (clears[end - 1] - clears[0]) / times.length;
      const peak = (pattern) =>
        Math.max(...samples.map((str) => Number(str.match(pattern)?.[1] ?? 0)));
      return {
        gpu: gpuMs.length
          ? {
              samples: gpuMs.length,
              meanMs: gpuMs.reduce((a, b) => a + b) / gpuMs.length,
              medianMs: gpuMs[Math.floor(gpuMs.length / 2)],
              maxMs: gpuMs.at(-1),
            }
          : "unmeasured",
        frames: end,
        maxCalls,
        maxTriangles,
        p95: times[Math.ceil(times.length * 0.95) - 1],
        p99: times[Math.ceil(times.length * 0.99) - 1],
        scanUs: window.twinReview.microseconds,
        active: window.twinReview.sim.state.active,
        elapsed: clears[end - 1] - clears[0],
        fps: 1000 / mean,
        mean,
        median: times[Math.floor(times.length / 2)],
        max: times.at(-1),
        over33: times.filter((t) => t > 1000 / 30).length,
        peakCalls: peak(/(\d+) calls/),
        peakTriangles: peak(/(\d+) tris/),
        example: samples.at(-1),
        idle: overlay.textContent,
        extraFrames: clears.length - end,
      };
    },
    [duration, timeGPU, moving],
  );
}

try {
  console.log("Chrome", browser.version());
  for (const scenario of ["A", "B", "C", "D"]) {
    const moving = scenario === "A" || scenario === "C";
    const page = await open(
      1440,
      900,
      1,
      "?stats=1&quality=medium" + (scenario === "D" ? "&stress=1" : ""),
    );
    const client = await page.context().newCDPSession(page);
    const heap = async () => {
      await client.send("HeapProfiler.collectGarbage");
      return (await client.send("Runtime.getHeapUsage")).usedSize;
    };
    await page.evaluate((scenario) => {
      const r = window.twinReview;
      r.reset();
      if (scenario === "A") r.sim.pause();
      if (scenario === "D") for (let n = 0; n < 48; n++) r.sim.advance(0.25);
      r.refresh();
    }, scenario);
    if (scenario === "A")
      console.log(
        await page.evaluate(() => {
          const gl = document.querySelector("canvas").getContext("webgl2");
          return [
            gl.getParameter(
              gl.getExtension("WEBGL_debug_renderer_info")
                .UNMASKED_RENDERER_WEBGL,
            ),
            performance
              .getEntriesByType("resource")
              .filter((e) => e.name.endsWith(".js"))
              .map((e) => e.encodedBodySize),
          ];
        }),
      );
    await orbit(page, 2000, moving);
    await page.getByText("Reset view").click();
    const before = await heap();
    const result = await orbit(page, 10000, moving);
    console.log(scenario, result, "live heap bytes", before, await heap());
    assert.ok(result.peakCalls > 0);
    if (scenario === "A") assert.equal(result.idle, "Idle");
    if (scenario === "D")
      assert.equal(
        result.active,
        await page.evaluate(() => window.twinReview.sim.config.maxProducts),
      );
    await page.close();
  }
} finally {
  await browser.close();
}
