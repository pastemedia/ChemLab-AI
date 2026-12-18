import type { Vessel } from "./chemistry";
export type Action = "Pour" | "Solid" | "Stir" | "Heat" | "Cool";
export function cue(action: Action, v?: Vessel) {
  const has = (type: string) =>
    v?.steps?.length
      ? v.steps.some((step) => step.kind === type)
      : !!v?.events.some((e) => e.startsWith(type + "|"));
  const gas = has("Gas evolution"),
    settle = has("Precipitation") || has("Displacement"),
    warm = has("Neutralisation"),
    dissolve = has("Dissolution");
  return {
    action,
    gas,
    gasAmount: gas ? v?.gas || 0 : 0,
    settle,
    warm,
    dissolve,
    id: performance.now(),
    duration: gas
      ? 2.6
      : settle || action === "Stir"
        ? 2.2
        : warm || action === "Heat" || action === "Cool"
          ? 1.8
          : 1.25,
  };
}
export type Cue = ReturnType<typeof cue>;
const rate = 24000;
// Short resonant sweeps model water droplets, glass taps and gas bubbles.
export function synth(f: Cue) {
  const data = new Float32Array(Math.round(f.duration * rate));
  function ping(
    t: number,
    hz: number,
    end: number,
    length: number,
    gain: number,
  ) {
    const start = Math.round(t * rate);
    for (let j = 0; j < length * rate && start + j < data.length; j++) {
      const s = j / rate,
        x = s / length;
      data[start + j] +=
        gain *
        Math.min(1, s * 500) *
        Math.exp(-6 * x) *
        Math.sin(2 * Math.PI * s * (hz + (end - hz) * x * 0.5));
    }
  }
  function wash(
    t: number,
    length: number,
    cut: number,
    gain: number,
    swirl = 0,
  ) {
    let low = 0,
      slow = 0;
    const start = Math.round(t * rate);
    for (let j = 0; j < length * rate && start + j < data.length; j++) {
      const s = j / rate;
      low += cut * (Math.random() * 2 - 1 - low);
      slow += 0.035 * (low - slow);
      data[start + j] +=
        (low - slow) *
        gain *
        Math.sin((Math.PI * s) / length) ** 0.6 *
        (1 + swirl * Math.sin(s * 7));
    }
  }
  if (f.action === "Pour") {
    wash(0, 0.82, 0.25, 0.28);
    for (let i = 0; i < 28; i++) {
      let hz = 320 + Math.random() * 640;
      ping(0.08 + i * 0.026, hz, hz * 2, 0.096, 0.037);
    }
    ping(0.87, 620, 1370, 0.14, 0.062);
  } else if (f.action === "Solid") {
    for (let i = 0; i < 18; i++)
      ping(
        0.04 + Math.random() * 0.52,
        850 + Math.random() * 2200,
        500,
        0.038,
        0.041,
      );
  } else if (f.action === "Stir") {
    wash(0, 2, 0.17, 0.34, 0.65);
    for (const t of [0.1, 0.93, 1.79]) {
      ping(t, 1360, 1360, 0.32, 0.051);
      ping(t, 2790, 2790, 0.18, 0.024);
    }
  } else {
    const heat = f.action === "Heat";
    ping(0, heat ? 320 : 520, heat ? 650 : 240, 0.42, 0.055);
    wash(0.1, 1.48, 0.12, 0.22);
  }
  if (f.gas) {
    wash(0.29, 2.24, 0.85, 0.055 + 0.05 * Math.min(1, f.gasAmount / 3));
    for (let i = 0; i < 90; i++) {
      const t = 0.32 + Math.random() * 2,
        hz = 510 + Math.random() * 1400;
      ping(t, hz, hz * 1.8, 0.06, 0.034);
    }
  }
  if (f.settle || f.dissolve) {
    for (let i = 0; i < 14; i++)
      ping(0.38 + i * 0.05, 1220 - i * 57, 560, 0.12, 0.019);
  }
  if (f.warm) {
    ping(0.5, 523, 523, 0.52, 0.038);
    ping(0.66, 784, 784, 0.5, 0.028);
  }
  return data;
}
let ctx: AudioContext | undefined, active: AudioBufferSourceNode | undefined;
export function silence() {
  active?.stop();
  active?.disconnect();
  active = undefined;
}
export function sound(f: Cue) {
  try {
    silence();
    ctx ??= new AudioContext();
    if (ctx.state === "suspended") void ctx.resume().catch(() => {});
    const samples = synth(f);
    const buffer = ctx.createBuffer(1, samples.length, rate);
    buffer.copyToChannel(samples, 0);
    const node = ctx.createBufferSource();
    node.buffer = buffer;
    node.connect(ctx.destination);
    node.onended = () => {
      if (active === node) active = undefined;
      node.disconnect();
    };
    node.start();
    active = node;
  } catch {
    /* The bench remains usable when the browser blocks audio. */
  }
}
export function mutedInitially() {
  try {
    return localStorage.getItem("chemLabMuted") === "true";
  } catch {
    return false;
  }
}
