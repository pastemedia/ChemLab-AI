export type TutorConnection = {
  provider: "ollama" | "api";
  endpoint: string;
  model: string;
  apiKey: string;
};
export const ollamaUrl = "http://127.0.0.1:11434";
export function modelUrl(
  provider: TutorConnection["provider"],
  endpoint: string,
  operation: "models" | "load" | "chat",
) {
  let url: URL;
  try {
    url = new URL(endpoint.trim());
  } catch {
    throw Error("Enter a full model server URL.");
  }
  const local = ["localhost", "127.0.0.1", "[::1]"].includes(url.hostname);
  if (url.username || url.password || url.search || url.hash)
    throw Error(
      "Keep credentials, query parameters and fragments out of the URL.",
    );
  if (provider === "ollama" && !local)
    throw Error("Use localhost or a loopback address for Ollama.");
  if (url.protocol !== "https:" && !(local && url.protocol === "http:"))
    throw Error("Remote APIs require HTTPS.");
  const path = url.pathname.replace(/\/+$/, "");
  if (provider === "ollama") {
    url.pathname =
      path.replace(/\/api$/, "") +
      "/api/" +
      { models: "tags", load: "generate", chat: "chat" }[operation];
  } else {
    if (operation !== "chat") throw Error("Choose an API model by name.");
    url.pathname = path.endsWith("/chat/completions")
      ? path
      : (path || "/v1") + "/chat/completions";
  }
  return url.href;
}

async function request(
  url: string,
  signal: AbortSignal,
  body?: unknown,
  key?: string,
) {
  const timeout = AbortSignal.timeout(body ? 90000 : 10000);
  const combined = AbortSignal.any([signal, timeout]);
  let response: Response;
  try {
    response = await fetch(url, {
      method: body ? "POST" : "GET",
      credentials: "omit",
      redirect: "error",
      referrerPolicy: "no-referrer",
      cache: "no-store",
      signal: combined,
      headers: {
        ...(body ? { "Content-Type": "application/json" } : {}),
        ...(key ? { Authorization: "Bearer " + key } : {}),
      },
      body: body ? JSON.stringify(body) : undefined,
    });
  } catch {
    throw Error(
      timeout.aborted
        ? "Model timed out. Try a smaller model or retry."
        : "Cannot reach the model. Check the URL, server and browser cross-origin permissions.",
    );
  }
  if (!response.ok)
    throw Error(
      response.status === 401 || response.status === 403
        ? "Access denied. Check the key and allowed origins."
        : response.status === 429
          ? "Provider rate limit reached. Try again later."
          : "Model request failed (HTTP " +
            response.status +
            "). Check the endpoint and model name.",
    );
  try {
    return await response.json();
  } catch {
    throw Error("The server did not return valid JSON.");
  }
}

export async function installedModels(
  endpoint: string,
  signal: AbortSignal,
): Promise<string[]> {
  const data = await request(modelUrl("ollama", endpoint, "models"), signal);
  if (!Array.isArray(data?.models))
    throw Error("Expected an Ollama model list.");
  const models: {
    name?: unknown;
    remote_host?: unknown;
    remote_model?: unknown;
  }[] = data.models;
  const names = models
    .filter(
      (m) =>
        typeof m?.name === "string" &&
        m.name.trim() &&
        !m.remote_model &&
        !m.remote_host &&
        !/(:|-)cloud$/i.test(m.name),
    )
    .map((m) => String(m.name));
  if (!names.length)
    throw Error("No local models found. Install a model in Ollama first.");
  return names;
}

export async function loadModel(config: TutorConnection, signal: AbortSignal) {
  const result = await request(
    modelUrl("ollama", config.endpoint, "load"),
    signal,
    { model: config.model, stream: false, keep_alive: "5m" },
  );
  if (result?.done !== true || result.error)
    throw Error("Ollama could not load this model.");
}

const instructions =
  "Explain chemistry to a high school student in a virtual lab. Use the supplied calculation as the authority for this sample. If no calculation applies, give a conceptual answer and identify any missing evidence. Do not invent measurements or reactions, disclose hidden identities, give real-world procedures or instructions for hazardous experiments, or claim to change the simulation. Use plain text and at most 120 words.";
export async function explainWithModel(
  config: TutorConnection,
  question: string,
  answer: string,
  signal: AbortSignal,
) {
  return requestModel(
    config,
    instructions,
    { question, labAnswer: answer },
    signal,
  );
}

export async function requestModel(
  config: TutorConnection,
  instructions: string,
  payload: unknown,
  signal: AbortSignal,
) {
  const messages = [
    { role: "system", content: instructions },
    { role: "user", content: JSON.stringify(payload) },
  ];
  const local = config.provider === "ollama";
  const result = await request(
    modelUrl(config.provider, config.endpoint, "chat"),
    signal,
    {
      model: config.model,
      messages,
      stream: false,
      ...(local ? { options: { num_predict: 450 } } : {}),
    },
    local ? undefined : config.apiKey,
  );
  const content = local
    ? result?.message?.content
    : result?.choices?.[0]?.message?.content;
  if (typeof content !== "string" || !content.trim())
    throw Error("No text returned. Choose a compatible chat model.");
  return content.trim().slice(0, 6000);
}
