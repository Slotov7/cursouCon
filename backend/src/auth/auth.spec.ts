import * as assert from "node:assert/strict";
import { describe, it } from "node:test";
import { resolveJwtSecret } from "./auth.module";

describe("backend/auth", () => {
  it("usa o segredo explicitamente configurado", () => {
    assert.equal(resolveJwtSecret("producao-secreto-de-teste", "production"), "producao-secreto-de-teste");
  });

  it("permite fallback apenas em development/test", () => {
    assert.equal(resolveJwtSecret(undefined, "development"), "cursoucon-local-dev-only-secret");
    assert.equal(resolveJwtSecret(undefined, "test"), "cursoucon-local-dev-only-secret");
  });

  it("bloqueia inicialização sem segredo fora de development/test", () => {
    assert.throws(
      () => resolveJwtSecret(undefined, "production"),
      /JWT_SECRET é obrigatório/,
    );
    assert.throws(
      () => resolveJwtSecret(undefined, undefined),
      /JWT_SECRET é obrigatório/,
    );
  });
});
