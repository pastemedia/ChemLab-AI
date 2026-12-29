import { simulate, type Job } from "./experiment.ts";
self.onmessage = (event: MessageEvent<Job>) => {
  try {
    const { protocol } = event.data;
    const parallel =
      protocol.compareTemp === null
        ? undefined
        : simulate({
            ...event.data,
            protocol: { ...protocol, temperature: protocol.compareTemp },
          });
    self.postMessage({ frames: simulate(event.data), parallel });
  } catch (error) {
    self.postMessage({ error: (error as Error).message });
  }
};
