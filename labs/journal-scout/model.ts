// Minimal client for the scout's own llama.cpp server (OpenAI-compatible, loopback only).
// The scout never talks to the owner's router (9931) or to the translation server (9932).
import { execFileSync } from "node:child_process";
import { join } from "node:path";
import { ROOT, type ScoutConfig } from "./config";

const FORBIDDEN_PORTS = new Set([9931, 9932]);

export function baseUrl(cfg: ScoutConfig["model"]): string {
  if (FORBIDDEN_PORTS.has(cfg.port)) throw new Error(`port ${cfg.port} belongs to another server; the scout uses its own (9933)`);
  return `http://127.0.0.1:${cfg.port}`;
}

export interface ChatResult {
  text: string;
  seconds: number;
  promptTokens: number;
  completionTokens: number;
  genTps: number;
  promptTps: number;
}

export async function chat(
  cfg: ScoutConfig["model"],
  messages: { role: "system" | "user" | "assistant"; content: string }[],
  opts: { schema?: object; maxTokens?: number; temperature?: number } = {},
): Promise<ChatResult> {
  const body: Record<string, unknown> = {
    messages,
    temperature: opts.temperature ?? 0.2,
    top_p: 0.9,
    max_tokens: opts.maxTokens ?? 2048,
    seed: 42,
    cache_prompt: false,
    chat_template_kwargs: { enable_thinking: false },
  };
  if (opts.schema) body.response_format = { type: "json_schema", json_schema: { name: "out", strict: true, schema: opts.schema } };
  const t0 = performance.now();
  const res = await fetch(`${baseUrl(cfg)}/v1/chat/completions`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(15 * 60 * 1000),
  });
  if (!res.ok) throw new Error(`model server ${res.status}: ${(await res.text()).slice(0, 300)}`);
  const j = (await res.json()) as {
    choices: { message: { content: string; reasoning_content?: string } }[];
    usage?: { prompt_tokens: number; completion_tokens: number };
    timings?: { predicted_per_second?: number; prompt_per_second?: number };
  };
  return {
    text: (j.choices[0]?.message.content ?? "").replace(/^\s*<think>[\s\S]*?<\/think>\s*/, ""),
    seconds: (performance.now() - t0) / 1000,
    promptTokens: j.usage?.prompt_tokens ?? 0,
    completionTokens: j.usage?.completion_tokens ?? 0,
    genTps: j.timings?.predicted_per_second ?? 0,
    promptTps: j.timings?.prompt_per_second ?? 0,
  };
}

export async function modelId(cfg: ScoutConfig["model"]): Promise<string | null> {
  try {
    const r = await fetch(`${baseUrl(cfg)}/v1/models`, { signal: AbortSignal.timeout(2000) });
    const j = (await r.json()) as { data?: { id: string }[] };
    // the server reports the model path; keep the file name only (no home folder in outputs)
    const id = j.data?.[0]?.id;
    return id ? (id.split(/[\\/]/).pop() ?? id) : null;
  } catch {
    return null;
  }
}

/** Parses the first JSON object in a model answer (tolerates code fences). */
export function parseJson<T>(text: string): T {
  const t = text.trim().replace(/^```(?:json)?\s*/i, "").replace(/```\s*$/, "");
  const start = t.indexOf("{");
  const end = t.lastIndexOf("}");
  if (start < 0 || end < start) throw new Error("no JSON object in model answer");
  return JSON.parse(t.slice(start, end + 1)) as T;
}

const servePs1 = join(import.meta.dirname, "serve.ps1");

/** Starts the scout server through serve.ps1. Returns true when this call started it. */
export async function ensureServer(cfg: ScoutConfig["model"], model?: string): Promise<boolean> {
  const before = await modelId(cfg);
  const args = ["-NoProfile", "-File", servePs1, "-Port", String(cfg.port), "-Ctx", String(cfg.ctx), "-Model", model ?? cfg.file];
  const out = execFileSync("pwsh", args, { encoding: "utf8", stdio: ["ignore", "pipe", "inherit"], windowsHide: true });
  process.stderr.write(out);
  return before === null;
}

export function stopServer(): void {
  process.stderr.write(execFileSync("pwsh", ["-NoProfile", "-File", servePs1, "-Stop"], { encoding: "utf8", windowsHide: true }));
}
