/** Claude API — usada para interpretação de contexto e redação. Sempre com dados fornecidos explicitamente. */
import Anthropic from "@anthropic-ai/sdk";
import { getCreds } from "./store";

export async function claudeClient(userId: string) {
  const stored = await getCreds(userId, "anthropic").catch(() => null);
  const key = stored?.apiKey || process.env.ANTHROPIC_API_KEY;
  if (!key) return null;
  return new Anthropic({ apiKey: key });
}

export const MODEL = () => process.env.ANTHROPIC_MODEL || "claude-sonnet-5-5";

export async function askJson<T>(client: Anthropic, system: string, user: string, maxTokens = 2000): Promise<T> {
  const r = await client.messages.create({
    model: MODEL(), max_tokens: maxTokens, system,
    messages: [{ role: "user", content: user }],
  });
  const text = r.content.map((c) => (c.type === "text" ? c.text : "")).join("");
  const m = text.match(/\{[\s\S]*\}/);
  if (!m) throw new Error("Resposta da IA sem JSON válido");
  return JSON.parse(m[0]) as T;
}

export async function testKey(apiKey: string) {
  const c = new Anthropic({ apiKey });
  await c.messages.create({ model: MODEL(), max_tokens: 5, messages: [{ role: "user", content: "ok" }] });
}
