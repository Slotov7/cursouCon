import { Injectable, Logger, OnModuleDestroy, OnModuleInit } from "@nestjs/common";

export const DEFAULT_KEEP_ALIVE_INTERVAL_MINUTES = 14;

export type KeepAliveConfig = {
  url: string;
  intervalMs: number;
  intervalMinutes: number;
};

export function resolveKeepAliveConfig(env: NodeJS.ProcessEnv): KeepAliveConfig | null {
  if ((env.KEEP_ALIVE_ENABLED ?? "").trim().toLowerCase() === "false") {
    return null;
  }

  const explicitUrl = (env.KEEP_ALIVE_URL ?? "").trim();
  const renderExternalUrl = (env.RENDER_EXTERNAL_URL ?? "").trim().replace(/\/+$/, "");
  const url = explicitUrl || (renderExternalUrl ? `${renderExternalUrl}/api/health` : "");

  if (!url || !/^https?:\/\//i.test(url)) {
    return null;
  }

  const rawMinutes = Number(env.KEEP_ALIVE_INTERVAL_MINUTES ?? DEFAULT_KEEP_ALIVE_INTERVAL_MINUTES);
  const intervalMinutes =
    Number.isFinite(rawMinutes) && rawMinutes >= 1 && rawMinutes <= 60
      ? Math.floor(rawMinutes)
      : DEFAULT_KEEP_ALIVE_INTERVAL_MINUTES;

  return {
    url,
    intervalMinutes,
    intervalMs: intervalMinutes * 60 * 1000,
  };
}

@Injectable()
export class KeepAliveService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(KeepAliveService.name);
  private timer: NodeJS.Timeout | null = null;

  onModuleInit(): void {
    const config = resolveKeepAliveConfig(process.env);
    if (!config) return;

    this.logger.log(
      `Keep-alive ativo: ping em ${config.url} a cada ${config.intervalMinutes} min.`,
    );

    this.timer = setInterval(() => {
      void this.ping(config.url);
    }, config.intervalMs);
    this.timer.unref?.();
  }

  onModuleDestroy(): void {
    if (this.timer) {
      clearInterval(this.timer);
      this.timer = null;
    }
  }

  async ping(url: string): Promise<void> {
    try {
      const response = await fetch(url, {
        method: "GET",
        headers: { "user-agent": "cursoucon-keep-alive" },
        signal: AbortSignal.timeout(10_000),
      });
      if (!response.ok) {
        this.logger.warn(`Keep-alive recebeu status ${response.status} em ${url}.`);
      }
    } catch (error: unknown) {
      const detail = error instanceof Error ? error.message : String(error);
      this.logger.warn(`Falha no keep-alive (${url}): ${detail}`);
    }
  }
}
