import type { RuntimeMode } from "./types";

export function getApiBaseUrl(): string {
  const configured = (import.meta.env.VITE_API_URL as string | undefined)?.trim();
  return configured ? configured.replace(/\/+$/, "") : "";
}

export function getRuntimeMode(): RuntimeMode {
  return "web";
}

export function isWebRuntime(): boolean {
  return true;
}
