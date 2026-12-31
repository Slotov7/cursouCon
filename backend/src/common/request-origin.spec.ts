import * as assert from "node:assert/strict";
import { describe, it } from "node:test";
import { isMutatingRequestAllowed } from "./request-origin";

describe("backend/common/request-origin", () => {
  it("bloqueia POST com cookie enviado por origem cross-site", () => {
    assert.equal(
      isMutatingRequestAllowed(
        {
          method: "POST",
          origin: "https://malicious.example",
          cookie: "cursoucon_token=token",
          secFetchSite: "cross-site",
        },
        ["https://app.example"],
      ),
      false,
    );
  });

  it("aceita mutacao da origem configurada", () => {
    assert.equal(
      isMutatingRequestAllowed(
        {
          method: "PATCH",
          origin: "https://app.example",
          cookie: "cursoucon_token=token",
          secFetchSite: "same-origin",
        },
        ["https://app.example"],
      ),
      true,
    );
  });

  it("aceita frontend cross-origin configurado no CORS", () => {
    assert.equal(
      isMutatingRequestAllowed(
        {
          method: "PUT",
          origin: "https://app.example",
          cookie: "cursoucon_token=token",
          secFetchSite: "cross-site",
        },
        ["https://app.example"],
      ),
      true,
    );
  });

  it("bloqueia mutacao cross-site sem origem identificavel", () => {
    assert.equal(
      isMutatingRequestAllowed(
        {
          method: "POST",
          cookie: "cursoucon_token=token",
          secFetchSite: "cross-site",
        },
        ["https://app.example"],
      ),
      false,
    );
  });

  it("permite requisicoes sem cookie, como chamadas com bearer token", () => {
    assert.equal(
      isMutatingRequestAllowed(
        { method: "DELETE", origin: "https://app.example" },
        ["https://app.example"],
      ),
      true,
    );
  });
});
