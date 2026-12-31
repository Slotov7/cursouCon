export type MutatingRequestOrigin = {
  method: string;
  origin?: string;
  referer?: string;
  secFetchSite?: string;
  cookie?: string;
  hostOrigin?: string;
};

const MUTATING_METHODS = new Set(["POST", "PUT", "PATCH", "DELETE"]);

function normalizeOrigin(value: string): string | null {
  try {
    return new URL(value).origin;
  } catch {
    return null;
  }
}

export function isMutatingRequestAllowed(
  request: MutatingRequestOrigin,
  allowedOrigins: readonly string[],
): boolean {
  if (!MUTATING_METHODS.has(request.method.toUpperCase())) return true;
  if (!request.cookie) return true;

  const normalizedAllowed = new Set(
    allowedOrigins
      .map(normalizeOrigin)
      .filter((value): value is string => value !== null),
  );
  if (request.hostOrigin) {
    const hostOrigin = normalizeOrigin(request.hostOrigin);
    if (hostOrigin) normalizedAllowed.add(hostOrigin);
  }

  if (request.origin) {
    const origin = normalizeOrigin(request.origin);
    return origin !== null && normalizedAllowed.has(origin);
  }

  if (request.referer) {
    const refererOrigin = normalizeOrigin(request.referer);
    return refererOrigin !== null && normalizedAllowed.has(refererOrigin);
  }

  if (request.secFetchSite?.toLowerCase() === "cross-site") return false;
  return true;
}
