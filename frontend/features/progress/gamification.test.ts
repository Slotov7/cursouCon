import { describe, expect, it } from "vitest";
import { parseGamificationOverview } from "../../shared/desktop/contracts";

describe("gamification overview contract (RF-072)", () => {
  it("parses achievements and weekly missions with visible rules and award status", () => {
    const overview = parseGamificationOverview({
      asOfDate: "2026-12-20",
      weekStart: "2026-12-14",
      weekEnd: "2026-12-20",
      rulesVersion: 1,
      newlyAwardedXp: 20,
      achievements: [
        {
          id: "first_session",
          kind: "achievement",
          title: "Primeira sessão concluída",
          ruleDescription: "Conclua 1 sessão de estudo registrada neste espaço.",
          progress: 1,
          target: 1,
          rewardXp: 20,
          completed: true,
          awarded: true,
          awardedAt: "2026-12-20 18:00:00",
        },
      ],
      weeklyMissions: [
        {
          id: "week:2026-12-14:sessions_3",
          kind: "weekly_mission",
          title: "3 sessões na semana",
          ruleDescription: "Conclua 3 sessões entre segunda e domingo.",
          progress: 1,
          target: 3,
          rewardXp: 25,
          completed: false,
          awarded: false,
          awardedAt: null,
        },
      ],
    });

    expect(overview.newlyAwardedXp).toBe(20);
    expect(overview.achievements[0].awarded).toBe(true);
    expect(overview.weeklyMissions[0].completed).toBe(false);
  });

  it("rejects invalid milestone payloads", () => {
    expect(() =>
      parseGamificationOverview({
        asOfDate: "2026-12-20",
        weekStart: "2026-12-14",
        weekEnd: "2026-12-20",
        rulesVersion: 1,
        newlyAwardedXp: 0,
        achievements: [{ id: "bad", kind: "invalid" }],
        weeklyMissions: [],
      }),
    ).toThrow(/marco de gamificação inválido/i);
  });
});
