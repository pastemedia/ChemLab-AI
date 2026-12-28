import { performance } from "node:perf_hooks";
import { add, vessel, ph, library } from "./src/chemistry.ts";
function run() {
  const start = performance.now();
  let n = 0,
    sum = 0;
  for (let i = 0; i < library.length; i++)
    for (let j = 0; j < library.length; j++) {
      const v = vessel("Beaker", 1, 0, 0);
      add(v, i, 7);
      add(v, j, 11);
      sum += ph(v) ?? 0;
      n++;
    }
  return { n, sum: sum.toFixed(5), ms: Math.round(performance.now() - start) };
}
run();
console.log(Array.from({ length: 5 }, run));
