/** Limite simples de tentativas (em memória, por processo). Suficiente para instância única. */
const hits = new Map<string, number[]>();
export function tooMany(key: string, max = 5, windowMs = 15 * 60 * 1000) {
  const now = Date.now();
  const arr = (hits.get(key) ?? []).filter((t) => now - t < windowMs);
  arr.push(now);
  hits.set(key, arr);
  return arr.length > max;
}
export function reset(key: string) { hits.delete(key); }
