import { describe, it } from "node:test";
import * as assert from "node:assert/strict";
import { BadRequestException, NotFoundException } from "@nestjs/common";
import {
  assertMaterialOwnership,
  assertNonEmptyTrimmed,
  assertPreparationOwnership,
  assertSafeHttpUrl,
  assertSubjectOwnership,
  assertValidIsoDate,
} from "./validation";
import type { PrismaService } from "../prisma/prisma.service";

describe("backend/common/validation", () => {
  it("aceita datas ISO válidas e rejeita datas inválidas com BadRequestException (400)", () => {
    assert.equal(assertValidIsoDate("2026-12-30"), "2026-12-30");
    assert.throws(() => assertValidIsoDate("2026-99-99"), BadRequestException);
    assert.throws(() => assertValidIsoDate("2026-02-30"), BadRequestException);
    assert.throws(() => assertValidIsoDate("invalid"), BadRequestException);
  });

  it("bloqueia URLs com protocolo javascript: e aceita http/https", () => {
    assert.equal(assertSafeHttpUrl("https://planalto.gov.br/ccivil_03/"), "https://planalto.gov.br/ccivil_03/");
    assert.throws(() => assertSafeHttpUrl("javascript:alert(1)"), BadRequestException);
    assert.throws(() => assertSafeHttpUrl("data:text/html,<script>1</script>"), BadRequestException);
    assert.throws(() => assertSafeHttpUrl("   "), BadRequestException);
  });

  it("rejeita strings vazias ou apenas espaços", () => {
    assert.equal(assertNonEmptyTrimmed("  Direito Constitucional  ", "Nome"), "Direito Constitucional");
    assert.throws(() => assertNonEmptyTrimmed("   ", "Nome"), BadRequestException);
  });

  it("rejeita IDOR filtrando explicitamente por userId, archivedAt e preparationId", async () => {
    const capturedCalls: Array<{ model: string; where: Record<string, unknown> }> = [];
    const fakePrisma = {
      preparation: {
        findFirst: async (args: { where: Record<string, unknown> }) => {
          capturedCalls.push({ model: "preparation", where: args.where });
          return null;
        },
      },
      subject: {
        findFirst: async (args: { where: Record<string, unknown> }) => {
          capturedCalls.push({ model: "subject", where: args.where });
          return null;
        },
      },
      material: {
        findFirst: async (args: { where: Record<string, unknown> }) => {
          capturedCalls.push({ model: "material", where: args.where });
          return null;
        },
      },
    } as unknown as PrismaService;

    await assert.rejects(() => assertPreparationOwnership(fakePrisma, "user-a", "prep-b"), NotFoundException);
    await assert.rejects(
      () => assertSubjectOwnership(fakePrisma, "user-a", "subj-b", "prep-a"),
      NotFoundException,
    );
    await assert.rejects(() => assertMaterialOwnership(fakePrisma, "user-a", "mat-b"), NotFoundException);

    assert.deepEqual(capturedCalls[0], {
      model: "preparation",
      where: { id: "prep-b", userId: "user-a" },
    });
    assert.deepEqual(capturedCalls[1], {
      model: "subject",
      where: { id: "subj-b", userId: "user-a", archivedAt: null, preparationId: "prep-a" },
    });
    assert.deepEqual(capturedCalls[2], {
      model: "material",
      where: { id: "mat-b", userId: "user-a" },
    });
  });
});
