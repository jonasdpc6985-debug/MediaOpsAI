/** fetch com timeout, retentativas com backoff exponencial e respeito a rate limit (429/5xx). */
export class ApiError extends Error {
  constructor(public provider: string, public status: number, message: string, public body?: unknown) { super(message); }
}

export async function http<T>(provider: string, url: string, init: RequestInit & { retries?: number; timeoutMs?: number } = {}): Promise<T> {
  const retries = init.retries ?? 3;
  let attempt = 0;
  for (;;) {
    const ctrl = new AbortController();
    const t = setTimeout(() => ctrl.abort(), init.timeoutMs ?? 30000);
    let res: Response;
    try {
      res = await fetch(url, { ...init, signal: ctrl.signal });
    } catch (e) {
      clearTimeout(t);
      if (attempt++ < retries) { await sleep(backoff(attempt)); continue; }
      throw new ApiError(provider, 0, `Falha de rede ao acessar ${provider}: ${(e as Error).message}`);
    }
    clearTimeout(t);
    const text = await res.text();
    let body: any = text;
    try { body = text ? JSON.parse(text) : null; } catch { /* texto puro */ }
    if (res.ok) return body as T;
    if ((res.status === 429 || res.status >= 500) && attempt++ < retries) {
      const ra = Number(res.headers.get("retry-after"));
      await sleep(ra > 0 ? ra * 1000 : backoff(attempt));
      continue;
    }
    throw new ApiError(provider, res.status, friendlyError(provider, res.status, body), body);
  }
}

const backoff = (n: number) => Math.min(30000, 500 * 2 ** n + Math.random() * 250);
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

export function friendlyError(provider: string, status: number, body: any): string {
  const msg = body?.error?.message || body?.err || body?.error_description || body?.message || (typeof body === "string" ? body.slice(0, 200) : "");
  if (status === 401) return `${provider}: autenticação recusada (token inválido ou expirado). Reconecte a integração. ${msg}`;
  if (status === 403) return `${provider}: sem permissão para este recurso. Verifique escopos/acessos. ${msg}`;
  if (status === 404) return `${provider}: recurso não encontrado (ID incorreto ou sem acesso). ${msg}`;
  if (status === 429) return `${provider}: limite de requisições atingido. Tente novamente mais tarde.`;
  if (provider === "Meta" && body?.error?.code === 190) return "Meta: token expirado ou revogado. Gere um novo token e reconecte.";
  return `${provider}: erro ${status}. ${msg}`.trim();
}
