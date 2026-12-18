import assert from "node:assert/strict";
import { browser, open } from "./browser.mjs";

const timeGPU = process.env.TWIN_GPU === "1";

// One full revolution at constant elevation. Use real OrbitControls input and
// measure intervals between WebGL clears instead of assuming each RAF drew.
async function orbit(page, duration) {
  return page.evaluate(
    async ([ms, gpu]) => {
      const canvas = document.querySelector("canvas");
      const gl = canvas.getContext("webgl2");
      const clears = [];
      const clear = gl.clear;
      // Optional second run. Bound only the synchronous colour pass, with no
      // fence waits. Timer results are read after the camera has come to rest.
      const ext = gpu && gl.getExtension("EXT_disjoint_timer_query_webgl2");
      const queries = [];
      if (ext) gl.getParameter(ext.GPU_DISJOINT_EXT);
      gl.clear = function (...args) {
        if (args[0] & gl.COLOR_BUFFER_BIT) clears.push(performance.now());
        if (ext && clears.length % 10 === 1 && args[0] & gl.COLOR_BUFFER_BIT) {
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
      pointer("pointerdown", 0);
      await new Promise((resolve) => {
        const start = performance.now();
        function frame() {
          const t = Math.min(1, (performance.now() - start) / ms);
          pointer("pointermove", t);
          if (t < 1) requestAnimationFrame(frame);
          else
            requestAnimationFrame(() => {
              pointer("pointerup", 1);
              resolve();
            });
        }
        requestAnimationFrame(frame);
      });
      observer.disconnect();
      const end = clears.length;
      await new Promise((resolve) => setTimeout(resolve, 650));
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
    [duration, timeGPU],
  );
}

try {
  console.log("Chrome", browser.version());
  for (const [width, height, dpr] of [
    [1440, 900, 1],
    [390, 844, 3],
    [844, 390, 3],
  ]) {
    if (timeGPU && dpr !== 1) continue;
    const page = await open(width, height, dpr, "?stats=1&quality=medium");
    console.log(
      width,
      height,
      await page.evaluate(() => {
        const gl = document.querySelector("canvas").getContext("webgl2");
        const js = performance
          .getEntriesByType("resource")
          .filter((e) => e.name.endsWith(".js"));
        return {
          renderer: gl.getParameter(
            gl.getExtension("WEBGL_debug_renderer_info")
              .UNMASKED_RENDERER_WEBGL,
          ),
          jsBytes: js.reduce((a, b) => a + b.encodedBodySize, 0),
        };
      }),
    );
    await orbit(page, 2000);
    await page.getByText("Reset view").click();
    await page.waitForTimeout(500);
    const result = await orbit(page, 10000);
    console.log(result);
    assert.ok(result.peakCalls > 0);
    assert.equal(result.idle, "Idle");
    await page.close();
  }
} finally {
  await browser.close();
}
