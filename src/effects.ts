import type { Vessel } from "./chemistry.ts";

export type Action = "Pour" | "Solid" | "Stir" | "Heat" | "Cool" | "Scan";

export function cue(action: Action, currentVessel?: Vessel) {
  const hasReaction = (kind: string) =>
    currentVessel?.steps?.length
      ? currentVessel.steps.some((step) => step.kind === kind)
      : !!currentVessel?.events.some((event) => event.startsWith(kind + "|"));

  const boiling =
    !!currentVessel?.ml && currentVessel.temp >= 100 && action === "Heat";
  const gas = boiling || hasReaction("Gas evolution") || !!currentVessel?.gas;
  const settle = hasReaction("Precipitation") || hasReaction("Displacement");
  const warm = hasReaction("Neutralisation");
  const dissolve = hasReaction("Dissolution");

  return {
    action,
    gas,
    boiling,
    gasAmount: boiling ? 2 : gas ? currentVessel?.gas || 0 : 0,
    particles: Math.min(
      1,
      (currentVessel?.steps ?? []).reduce((n, s) => n + s.extent, 0) / 2,
    ),
    settle,
    warm,
    dissolve,
    id: performance.now(),
    duration:
      action === "Scan"
        ? 0.46
        : gas
          ? 2.6
          : settle || action === "Stir"
            ? 2.2
            : warm || action === "Heat" || action === "Cool"
              ? 1.8
              : 1.25,
  };
}

export type Cue = ReturnType<typeof cue>;

const SAMPLE_RATE = 24000;

// Short resonant sweeps model water droplets, glass taps and gas bubbles.
export function synth(effectCue: Cue) {
  const samples = new Float32Array(
    Math.round(effectCue.duration * SAMPLE_RATE),
  );

  function ping(
    startTime: number,
    startHz: number,
    endHz: number,
    length: number,
    gain: number,
  ) {
    const startIndex = Math.round(startTime * SAMPLE_RATE);
    for (
      let offset = 0;
      offset < length * SAMPLE_RATE && startIndex + offset < samples.length;
      offset++
    ) {
      const elapsed = offset / SAMPLE_RATE;
      const progress = elapsed / length;
      samples[startIndex + offset] +=
        gain *
        Math.min(1, elapsed * 500) *
        Math.exp(-6 * progress) *
        Math.sin(
          2 *
            Math.PI *
            elapsed *
            (startHz + (endHz - startHz) * progress * 0.5),
        );
    }
  }

  function wash(
    startTime: number,
    length: number,
    cutoff: number,
    gain: number,
    swirl = 0,
  ) {
    let low = 0;
    let slow = 0;
    const startIndex = Math.round(startTime * SAMPLE_RATE);
    for (
      let offset = 0;
      offset < length * SAMPLE_RATE && startIndex + offset < samples.length;
      offset++
    ) {
      const elapsed = offset / SAMPLE_RATE;
      low += cutoff * (Math.random() * 2 - 1 - low);
      slow += 0.035 * (low - slow);
      samples[startIndex + offset] +=
        (low - slow) *
        gain *
        Math.sin((Math.PI * elapsed) / length) ** 0.6 *
        (1 + swirl * Math.sin(elapsed * 7));
    }
  }

  if (effectCue.action === "Scan") {
    wash(0, 0.28, 0.14, 0.08);
    ping(0.25, 780, 1060, 0.18, 0.045);
  } else if (effectCue.action === "Pour") {
    wash(0, 0.82, 0.25, 0.28);
    for (let i = 0; i < 28; i++) {
      const hz = 320 + Math.random() * 640;
      ping(0.08 + i * 0.026, hz, hz * 2, 0.096, 0.037);
    }
    ping(0.87, 620, 1370, 0.14, 0.062);
  } else if (effectCue.action === "Solid") {
    for (let i = 0; i < 18; i++) {
      ping(
        0.04 + Math.random() * 0.52,
        850 + Math.random() * 2200,
        500,
        0.038,
        0.041,
      );
    }
  } else if (effectCue.action === "Stir") {
    wash(0, 2, 0.17, 0.34, 0.65);
    for (const time of [0.1, 0.93, 1.79]) {
      ping(time, 1360, 1360, 0.32, 0.051);
      ping(time, 2790, 2790, 0.18, 0.024);
    }
  } else {
    const isHeat = effectCue.action === "Heat";
    ping(0, isHeat ? 320 : 520, isHeat ? 650 : 240, 0.42, 0.055);
    wash(0.1, 1.48, 0.12, 0.22);
  }

  if (effectCue.boiling) wash(0, 2.4, 0.5, 0.09);
  if (effectCue.gas) {
    wash(0.29, 2.24, 0.85, 0.055 + 0.05 * Math.min(1, effectCue.gasAmount / 3));
    for (let i = 0; i < 20 + 70 * Math.min(1, effectCue.gasAmount / 3); i++) {
      const time = 0.32 + Math.random() * 2;
      const hz = 510 + Math.random() * 1400;
      ping(time, hz, hz * 1.8, 0.06, 0.034);
    }
  }

  if (effectCue.settle || effectCue.dissolve) {
    for (let i = 0; i < 5 + 9 * effectCue.particles; i++) {
      ping(0.38 + i * 0.05, 1220 - i * 57, 560, 0.12, 0.019);
    }
  }

  if (effectCue.warm) {
    ping(0.5, 523, 523, 0.52, 0.038);
    ping(0.66, 784, 784, 0.5, 0.028);
  }

  return samples;
}

let audioContext: AudioContext | undefined;
let activeSource: AudioBufferSourceNode | undefined;

export function silence() {
  activeSource?.stop();
  activeSource?.disconnect();
  activeSource = undefined;
}

export function sound(effectCue: Cue) {
  try {
    silence();
    audioContext ??= new AudioContext();
    if (audioContext.state === "suspended") {
      void audioContext.resume().catch(() => {});
    }
    const samples = synth(effectCue);
    const buffer = audioContext.createBuffer(1, samples.length, SAMPLE_RATE);
    buffer.copyToChannel(samples, 0);
    const sourceNode = audioContext.createBufferSource();
    sourceNode.buffer = buffer;
    sourceNode.connect(audioContext.destination);
    sourceNode.onended = () => {
      if (activeSource === sourceNode) activeSource = undefined;
      sourceNode.disconnect();
    };
    sourceNode.start();
    activeSource = sourceNode;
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
