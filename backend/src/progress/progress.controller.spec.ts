import { describe, it } from "node:test";
import * as assert from "node:assert/strict";
import { ProgressController } from "./progress.module";
import type { PrismaService } from "../prisma/prisma.service";

describe("ProgressController", () => {
  it("getGamification retorna contrato completo GamificationOverview (weeklyMissions e achievements)", async () => {
    const fakePrisma = {
      studySession: { count: async () => 3 },
      studyReview: { count: async () => 2 },
      questionAttempt: { count: async () => 15 },
    } as unknown as PrismaService;

    const controller = new ProgressController(fakePrisma);
    const overview = await controller.getGamification({ userId: "u1", email: "a@b.com" }, "2026-12-30");

    assert.equal(overview.asOfDate, "2026-12-30");
    assert.equal(overview.weekStart, "2026-12-28");
    assert.equal(overview.weekEnd, "2027-01-03");
    assert.equal(overview.rulesVersion, 1);
    assert.equal(overview.newlyAwardedXp, 0);
    assert.ok(Array.isArray(overview.achievements) && overview.achievements.length >= 3);
    assert.ok(Array.isArray(overview.weeklyMissions) && overview.weeklyMissions.length >= 3);
    assert.equal(overview.achievements[0]!.completed, true);
    assert.equal(overview.weeklyMissions[0]!.progress, 3);
  });
});
