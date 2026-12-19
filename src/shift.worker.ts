import { evaluate } from "./sim/shift";
import type { Scenario } from "./sim/scenario";
self.onmessage = ({ data }: MessageEvent<Scenario>) => {
  const start = performance.now();
  let last = start;
  try {
    const result = evaluate(data, (progress) => {
      const now = performance.now();
      if (now - last >= 120) {
        last = now;
        self.postMessage({ progress, ms: now - start });
      }
    });
    self.postMessage({ result, ms: performance.now() - start });
  } catch (error) {
    self.postMessage({ error: String(error) });
  }
};
