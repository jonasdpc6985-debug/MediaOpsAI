/** Identificação de cliente e atividade em títulos de tarefas escritos de forma livre. */

export function normalize(s: string): string {
  return s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase()
    .replace(/[^a-z0-9]+/g, " ").trim().replace(/\s+/g, " ");
}

const STOP = new Set(["de", "da", "do", "das", "dos", "e", "a", "o", "as", "os", "para", "pra", "no", "na", "em", "-", "cliente"]);

function lev(a: string, b: string): number {
  const m = a.length, n = b.length;
  const dp = Array.from({ length: m + 1 }, (_, i) => [i, ...Array(n).fill(0)]);
  for (let j = 1; j <= n; j++) dp[0][j] = j;
  for (let i = 1; i <= m; i++) for (let j = 1; j <= n; j++)
    dp[i][j] = Math.min(dp[i - 1][j] + 1, dp[i][j - 1] + 1, dp[i - 1][j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
  return dp[m][n];
}

function tokenMatches(t: string, word: string) {
  if (t === word) return true;
  if (t.length >= 5 && word.length >= 5 && lev(t, word) <= 1) return true; // tolera erro de digitação
  return false;
}

export type ClientRef = { id: string; name: string; aliases: string[] };
export type MatchCandidate = { clientId: string; name: string; score: number; matched: string };
export type MatchResult = {
  clientId: string | null;
  score: number;
  candidates: MatchCandidate[];
  needsConfirmation: boolean;
  actionText: string;
  actionCategory: ActionCategory;
};

function scoreAlias(alias: string, titleTokens: string[]): { score: number; used: number[] } {
  const at = normalize(alias).split(" ").filter((t) => t && !STOP.has(t));
  if (!at.length) return { score: 0, used: [] };
  const used: number[] = [];
  for (const a of at) {
    const idx = titleTokens.findIndex((t, i) => !used.includes(i) && tokenMatches(t, a));
    if (idx >= 0) used.push(idx);
  }
  const frac = used.length / at.length;
  if (frac === 1) {
    // todas as palavras do apelido presentes; bônus se contíguas (em qualquer ordem)
    const sorted = [...used].sort((x, y) => x - y);
    const contiguous = sorted[sorted.length - 1] - sorted[0] === sorted.length - 1;
    return { score: contiguous ? 1 : 0.85, used };
  }
  // correspondência parcial só conta para nomes de 2+ palavras com palavra distintiva (não genérica)
  return { score: at.length >= 2 ? frac * 0.6 : 0, used };
}

export function matchClient(title: string, clients: ClientRef[]): MatchResult {
  const tokens = normalize(title).split(" ").filter(Boolean);
  const cands: (MatchCandidate & { used: number[] })[] = [];
  for (const c of clients) {
    let best = { score: 0, used: [] as number[], matched: "" };
    for (const alias of [c.name, ...c.aliases]) {
      const r = scoreAlias(alias, tokens);
      if (r.score > best.score || (r.score === best.score && r.used.length > best.used.length)) best = { ...r, matched: alias };
    }
    if (best.score > 0) cands.push({ clientId: c.id, name: c.name, score: Number(best.score.toFixed(2)), matched: best.matched, used: best.used });
  }
  cands.sort((a, b) => b.score - a.score || b.used.length - a.used.length);
  const top = cands[0];
  const second = cands[1];
  const ambiguous = !!top && !!second && top.score - second.score < 0.15 && second.score >= 0.6
    && !(top.used.length > second.used.length && top.score >= second.score);
  const needsConfirmation = !top || top.score < 0.8 || ambiguous;
  const used = new Set(top?.used ?? []);
  const actionTokens = tokens.filter((_, i) => !used.has(i));
  const actionText = actionTokens.join(" ").trim();
  return {
    clientId: top && top.score >= 0.6 ? top.clientId : null,
    score: top?.score ?? 0,
    candidates: cands.slice(0, 5).map(({ used: _u, ...rest }) => rest),
    needsConfirmation,
    actionText,
    actionCategory: classifyAction(actionText),
  };
}

export type ActionCategory =
  | "launch_campaign" | "creatives" | "form" | "tracking" | "search_campaign" | "budget"
  | "report" | "optimization" | "landing_page" | "other";

const RULES: [ActionCategory, RegExp][] = [
  ["tracking", /\b(pixel|tag|gtm|rastreamento|rastreio|conversao|conversoes|evento|eventos|ga4|capi)\b/],
  ["search_campaign", /\b(search|pesquisa|palavras? chave|keywords?|termos)\b/],
  ["launch_campaign", /\b(subir|criar|lancar|montar|publicar|nova|novo)\b.*\b(campanha|campanhas|anuncio|anuncios)\b|\b(campanha|campanhas)\b.*\b(subir|criar|lancar|montar|publicar|nova)\b/],
  ["form", /\b(formulario|formularios|form|lead ?form)\b/],
  ["creatives", /\b(criativo|criativos|arte|artes|video|videos|copy|copys|peca|pecas)\b/],
  ["budget", /\b(verba|orcamento|budget|investimento)\b/],
  ["report", /\b(relatorio|report|apresentacao|resultado|resultados)\b/],
  ["landing_page", /\b(lp|landing|pagina|site)\b/],
  ["optimization", /\b(otimizar|otimizacao|ajustar|revisar|analisar|pausar|escalar|cpl|cpa|roas)\b/],
];

export function classifyAction(text: string): ActionCategory {
  const t = normalize(text);
  for (const [cat, re] of RULES) if (re.test(t)) return cat;
  return "other";
}

export const ACTION_LABEL: Record<ActionCategory, string> = {
  launch_campaign: "Subir campanha", creatives: "Criativos", form: "Formulário", tracking: "Rastreamento",
  search_campaign: "Google Search", budget: "Orçamento", report: "Relatório", optimization: "Otimização",
  landing_page: "Página/LP", other: "Outro",
};
