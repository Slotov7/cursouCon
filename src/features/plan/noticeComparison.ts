export type NoticeComparisonItem = {
  id: string;
  name: string;
};

export type NoticeCorrespondence = {
  previous: NoticeComparisonItem;
  next: NoticeComparisonItem;
  kind: "exact" | "suggested";
  similarity: number;
};

export type NoticeComparisonResult = {
  correspondences: NoticeCorrespondence[];
  added: NoticeComparisonItem[];
  removed: NoticeComparisonItem[];
};

const STOP_WORDS = new Set([
  "de",
  "da",
  "do",
  "das",
  "dos",
  "e",
  "em",
  "para",
  "com",
  "no",
  "na",
  "nos",
  "nas",
  "a",
  "o",
  "as",
  "os",
]);

function normalizeText(value: string): string {
  return value
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function significantTokens(value: string): Set<string> {
  const tokens = normalizeText(value)
    .split(" ")
    .filter((token) => token.length >= 2 && !STOP_WORDS.has(token));
  return new Set(tokens);
}

function tokenSimilarity(left: string, right: string): number {
  const leftTokens = significantTokens(left);
  const rightTokens = significantTokens(right);
  if (leftTokens.size === 0 || rightTokens.size === 0) return 0;

  let intersection = 0;
  for (const token of leftTokens) {
    if (rightTokens.has(token)) intersection += 1;
  }
  const union = new Set([...leftTokens, ...rightTokens]).size;
  return union === 0 ? 0 : intersection / union;
}

/**
 * Compara os assuntos de um edital anterior com um edital novo, identificando
 * correspondências exatas, correspondências sugeridas para conferência, inclusões e remoções.
 */
export function compareNoticeStructures(
  previousItems: NoticeComparisonItem[],
  nextItems: NoticeComparisonItem[],
): NoticeComparisonResult {
  const correspondences: NoticeCorrespondence[] = [];
  const matchedPreviousIds = new Set<string>();
  const matchedNextIds = new Set<string>();

  // 1. Correspondências exatas após normalização
  for (const prev of previousItems) {
    const prevKey = normalizeText(prev.name);
    const exact = nextItems.find(
      (next) => !matchedNextIds.has(next.id) && normalizeText(next.name) === prevKey,
    );
    if (exact) {
      matchedPreviousIds.add(prev.id);
      matchedNextIds.add(exact.id);
      correspondences.push({
        previous: prev,
        next: exact,
        kind: "exact",
        similarity: 1,
      });
    }
  }

  // 2. Correspondências sugeridas por similaridade de termos (>= 0.5)
  for (const prev of previousItems) {
    if (matchedPreviousIds.has(prev.id)) continue;
    let bestCandidate: NoticeComparisonItem | null = null;
    let bestScore = 0;
    for (const next of nextItems) {
      if (matchedNextIds.has(next.id)) continue;
      const score = tokenSimilarity(prev.name, next.name);
      if (score >= 0.5 && score > bestScore) {
        bestScore = score;
        bestCandidate = next;
      }
    }
    if (bestCandidate) {
      matchedPreviousIds.add(prev.id);
      matchedNextIds.add(bestCandidate.id);
      correspondences.push({
        previous: prev,
        next: bestCandidate,
        kind: "suggested",
        similarity: Math.round(bestScore * 100) / 100,
      });
    }
  }

  const added = nextItems.filter((item) => !matchedNextIds.has(item.id));
  const removed = previousItems.filter((item) => !matchedPreviousIds.has(item.id));

  return { correspondences, added, removed };
}
