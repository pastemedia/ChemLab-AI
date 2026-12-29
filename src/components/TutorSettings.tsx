import { useEffect, useRef, useState } from "react";
import {
  installedModels,
  loadModel,
  modelUrl,
  ollamaUrl,
  type TutorConnection,
} from "../tutorModel.ts";

export function TutorSettings({
  connection,
  onChange,
}: {
  connection?: TutorConnection;
  onChange: (value?: TutorConnection) => void;
}) {
  const [provider, setProvider] =
    useState<TutorConnection["provider"]>("ollama");
  const [endpoint, setEndpoint] = useState(ollamaUrl);
  const [model, setModel] = useState("");
  const [key, setKey] = useState("");
  const [choices, setChoices] = useState<string[]>([]);
  const [status, setStatus] = useState("");
  const [busy, setBusy] = useState(false);
  const pending = useRef<AbortController | null>(null);
  useEffect(() => () => pending.current?.abort(), []);
  const local = provider === "ollama";
  function clear() {
    setStatus("");
    setKey("");
    setModel("");
    setChoices([]);
  }
  async function configure(list: boolean) {
    const controller = new AbortController();
    pending.current = controller;
    setBusy(true);
    setStatus(list ? "Checking Ollama…" : local ? "Loading model…" : "");
    try {
      if (list) {
        const names = await installedModels(endpoint, controller.signal);
        if (!controller.signal.aborted) {
          setChoices(names);
          setModel(names[0]);
          setStatus("Choose an installed model.");
        }
        return;
      }
      if (!model.trim()) throw Error("Select or enter a model.");
      modelUrl(provider, endpoint, "chat");
      const config = {
        endpoint: endpoint.trim(),
        model: model.trim(),
        provider,
        apiKey: local ? "" : key.trim(),
      };
      if (local) await loadModel(config, controller.signal);
      if (!controller.signal.aborted) {
        clear();
        onChange(config);
      }
    } catch (e) {
      if (!controller.signal.aborted) setStatus((e as Error).message);
    } finally {
      if (!controller.signal.aborted) setBusy(false);
    }
  }
  if (connection)
    return (
      <div className="model-settings">
        <strong>
          {connection.provider === "ollama" ? "Ollama" : "Custom API"} ·{" "}
          {connection.model}
        </strong>
        <small>
          {modelUrl(connection.provider, connection.endpoint, "chat")}
        </small>
        <p>
          “Explain with AI” shares one question and lab answer. “Calculate with
          AI” shares the typed question and any measurements you select.
          Reaction review shares the previewed sample data. Provider fees may
          apply.
        </p>
        <button
          type="button"
          onClick={() => {
            clear();
            onChange(undefined);
          }}
        >
          Disconnect AI
        </button>
      </div>
    );
  return (
    <details className="model-settings">
      <summary>Optional AI · Local model or API</summary>
      <fieldset disabled={busy}>
        <label>
          Model provider
          <select
            value={provider}
            onChange={(e) => {
              const next = e.target.value as TutorConnection["provider"];
              clear();
              setProvider(next);
              setEndpoint(next === "ollama" ? ollamaUrl : "");
            }}
          >
            <option value="ollama">Local · Ollama</option>
            <option value="api">OpenAI-compatible API</option>
          </select>
        </label>
        <label>
          {local ? "Ollama server" : "API base URL"}
          <input
            type="url"
            spellCheck={false}
            autoComplete="off"
            value={endpoint}
            placeholder={local ? ollamaUrl : "https://api.example.com/v1"}
            onChange={(e) => {
              setEndpoint(e.target.value);
              setKey("");
              setStatus("");
              if (local) {
                setChoices([]);
                setModel("");
              }
            }}
          />
        </label>
        {local ? (
          <>
            <p>
              Start Ollama on this computer and install a chat model. Allow this
              site in Ollama’s allowed origins.
            </p>
            <button type="button" onClick={() => void configure(true)}>
              Find local models
            </button>
            {choices.length > 0 && (
              <label>
                Installed model
                <select
                  value={model}
                  onChange={(e) => setModel(e.target.value)}
                >
                  {choices.map((name) => (
                    <option key={name}>{name}</option>
                  ))}
                </select>
              </label>
            )}
          </>
        ) : (
          <>
            <label>
              Model ID
              <input
                value={model}
                spellCheck={false}
                onChange={(e) => setModel(e.target.value)}
              />
            </label>
            <label>
              API key (optional)
              <input
                type="password"
                autoComplete="off"
                value={key}
                onChange={(e) => setKey(e.target.value)}
              />
            </label>
            <p>
              Use a trusted server with browser access. Your key is sent
              directly to that server. Use a restricted key. Credentials stay in
              this tab until disconnect or reload.
            </p>
          </>
        )}
        {(!local || choices.length > 0) && (
          <button
            type="button"
            className="primary"
            onClick={() => void configure(false)}
          >
            {local ? "Load model" : "Use API"}
          </button>
        )}
      </fieldset>
      {busy && (
        <button
          type="button"
          onClick={() => {
            pending.current?.abort();
            setBusy(false);
            setStatus("");
          }}
        >
          Cancel
        </button>
      )}
      {status && <p role="status">{status}</p>}
    </details>
  );
}
