import { describe, it } from "node:test";
import * as assert from "node:assert/strict";
import { resolveKeepAliveConfig } from "./keep-alive.service";

describe("KeepAliveService config", () => {
  it("fica desativado quando não há KEEP_ALIVE_URL nem RENDER_EXTERNAL_URL", () => {
    assert.equal(resolveKeepAliveConfig({}), null);
  });

  it("ativa automaticamente com RENDER_EXTERNAL_URL usando /api/health a cada 14 min", () => {
    const config = resolveKeepAliveConfig({
      RENDER_EXTERNAL_URL: "https://cursoucon-api.onrender.com/",
    });
    assert.deepEqual(config, {
      url: "https://cursoucon-api.onrender.com/api/health",
      intervalMinutes: 14,
      intervalMs: 14 * 60 * 1000,
    });
  });

  it("permite sobrescrever URL e intervalo, e desativar explicitamente", () => {
    const custom = resolveKeepAliveConfig({
      KEEP_ALIVE_URL: "https://api.exemplo.com/api/health",
      KEEP_ALIVE_INTERVAL_MINUTES: "10",
    });
    assert.equal(custom?.url, "https://api.exemplo.com/api/health");
    assert.equal(custom?.intervalMinutes, 10);

    const disabled = resolveKeepAliveConfig({
      RENDER_EXTERNAL_URL: "https://cursoucon-api.onrender.com",
      KEEP_ALIVE_ENABLED: "false",
    });
    assert.equal(disabled, null);
  });
});
