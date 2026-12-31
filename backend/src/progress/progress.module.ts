import { Controller, Get, Module, Query, UseGuards } from "@nestjs/common";
import { CurrentUser, type AuthJwtUser } from "../auth/current-user.decorator";
import { JwtAuthGuard } from "../auth/jwt-auth.guard";
import { assertValidIsoDate } from "../common/validation";
import { PrismaService } from "../prisma/prisma.service";

function dateKeyInTimezone(date: Date, timezone: string): string {
  if (!timezone || timezone === "system" || timezone === "UTC") {
    return date.toISOString().slice(0, 10);
  }
  try {
    const parts = new Intl.DateTimeFormat("en-US", {
      timeZone: timezone,
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
    }).formatToParts(date);
    const get = (type: string) => parts.find((p) => p.type === type)?.value;
    const y = get("year");
    const m = get("month");
    const d = get("day");
    if (y && m && d) return `${y}-${m}-${d}`;
  } catch {
    // Fallback to UTC if timezone is unavailable
  }
  return date.toISOString().slice(0, 10);
}

function computeStreak(sortedUniqueDaysDesc: string[], referenceDay: string) {
  if (sortedUniqueDaysDesc.length === 0) {
    return { currentPlannedDays: 0, longestPlannedDays: 0, lastStudyDay: null as string | null };
  }

  const daySet = new Set(sortedUniqueDaysDesc);
  const toUtcMs = (iso: string) => new Date(`${iso}T00:00:00Z`).getTime();
  const prevDay = (iso: string) => {
    const d = new Date(`${iso}T00:00:00Z`);
    d.setUTCDate(d.getUTCDate() - 1);
    return d.toISOString().slice(0, 10);
  };

  let cursor = daySet.has(referenceDay) ? referenceDay : prevDay(referenceDay);
  let currentPlannedDays = 0;
  while (daySet.has(cursor)) {
    currentPlannedDays += 1;
    cursor = prevDay(cursor);
  }

  const asc = [...sortedUniqueDaysDesc].reverse();
  let longestPlannedDays = 1;
  let run = 1;
  for (let i = 1; i < asc.length; i += 1) {
    const diffDays = Math.round((toUtcMs(asc[i]) - toUtcMs(asc[i - 1])) / 86_400_000);
    if (diffDays === 1) {
      run += 1;
      if (run > longestPlannedDays) longestPlannedDays = run;
    } else {
      run = 1;
    }
  }

  return {
    currentPlannedDays,
    longestPlannedDays,
    lastStudyDay: sortedUniqueDaysDesc[0],
  };
}

@Controller("progress")
@UseGuards(JwtAuthGuard)
export class ProgressController {
  constructor(private readonly prisma: PrismaService) {}

  @Get()
  async getProgress(
    @CurrentUser() user: AuthJwtUser,
    @Query("asOfDate") asOfDate?: string,
    @Query("periodDays") periodDaysParam?: string,
  ) {
    const pref = await this.prisma.userPreference.findUnique({
      where: { userId: user.userId },
      select: {
        timezone: true,
        weeklyGoalMinutes: true,
        monthlyGoalMinutes: true,
      },
    });
    const timezone = pref?.timezone ?? "UTC";
    const weeklyGoalMinutes = pref?.weeklyGoalMinutes ?? 1200;
    const monthlyGoalMinutes = pref?.monthlyGoalMinutes ?? 4800;

    const parsedPeriod: 7 | 30 | 90 | "all" =
      periodDaysParam === "30"
        ? 30
        : periodDaysParam === "90"
          ? 90
          : periodDaysParam === "all"
            ? "all"
            : 7;

    const endDate = asOfDate
      ? assertValidIsoDate(asOfDate, "A data de referência")
      : dateKeyInTimezone(new Date(), timezone);
    // Allow +14h cushion for timezone offsets when filtering by UTC timestamp, then filter strictly by local dateKey
    const endOfDayUtc = new Date(`${endDate}T23:59:59.999Z`);
    const queryUpperBound = new Date(endOfDayUtc.getTime() + 14 * 3600 * 1000);

    const startSeven = new Date(`${endDate}T00:00:00Z`);
    startSeven.setUTCDate(startSeven.getUTCDate() - 6);
    const startDate = startSeven.toISOString().slice(0, 10);

    const heatmapStart = new Date(`${endDate}T00:00:00Z`);
    heatmapStart.setUTCDate(heatmapStart.getUTCDate() - 121);

    const [
      allSessions,
      recentSessions,
      allCompletedReviews,
      attempts,
    ] = await Promise.all([
      this.prisma.studySession.findMany({
        where: { userId: user.userId, status: "completed", endedAt: { lte: queryUpperBound } },
        select: {
          endedAt: true,
          startedAt: true,
          effectiveSeconds: true,
          pausedSeconds: true,
          category: true,
          pagesRead: true,
          videoLessonsCount: true,
          xpGranted: true,
        },
      }),
      this.prisma.studySession.findMany({
        where: {
          userId: user.userId,
          status: "completed",
          endedAt: { gte: heatmapStart, lte: queryUpperBound },
        },
        include: { task: { include: { subject: true } } },
        orderBy: { endedAt: "desc" },
      }),
      this.prisma.studyReview.findMany({
        where: { userId: user.userId, completedAt: { not: null, lte: queryUpperBound } },
        select: { completedAt: true },
      }),
      this.prisma.questionAttempt.findMany({
        where: { userId: user.userId, answeredAt: { lte: queryUpperBound } },
        orderBy: { answeredAt: "asc" },
      }),
    ]);

    // Filter strictly by local dateKey <= endDate to prevent +14h cushion from leaking next-day records
    const validAllSessions = allSessions.filter(
      (s) => dateKeyInTimezone(s.endedAt ?? s.startedAt, timezone) <= endDate,
    );
    const validReviews = allCompletedReviews.filter(
      (r) => r.completedAt && dateKeyInTimezone(r.completedAt, timezone) <= endDate,
    );
    const reviewsLastSeven = validReviews.filter(
      (r) => r.completedAt && dateKeyInTimezone(r.completedAt, timezone) >= startDate,
    ).length;
    const validAttempts = attempts.filter(
      (a) => dateKeyInTimezone(a.answeredAt, timezone) <= endDate,
    );

    const filteredRecent = recentSessions.filter(
      (s) => dateKeyInTimezone(s.endedAt ?? s.startedAt, timezone) <= endDate,
    );
    const lastSevenSessions = filteredRecent.filter(
      (s) => dateKeyInTimezone(s.endedAt ?? s.startedAt, timezone) >= startDate,
    );

    const uniqueDaysDesc = Array.from(
      new Set(validAllSessions.map((s) => dateKeyInTimezone(s.endedAt ?? s.startedAt, timezone))),
    ).sort((a, b) => (a < b ? 1 : -1));
    const streak = computeStreak(uniqueDaysDesc, endDate);

    const firstAttemptByQuestion = new Map<string, (typeof validAttempts)[number]>();
    for (const attempt of validAttempts) {
      if (!firstAttemptByQuestion.has(attempt.questionId)) {
        firstAttemptByQuestion.set(attempt.questionId, attempt);
      }
    }
    const lastSevenFirstAttempts = Array.from(firstAttemptByQuestion.values()).filter((a) => {
      const key = dateKeyInTimezone(a.answeredAt, timezone);
      return key >= startDate && key <= endDate;
    });
    const gradedAttempts = lastSevenFirstAttempts.filter(
      (a) => a.result === "correct" || a.result === "incorrect",
    );
    const correctAttempts = gradedAttempts.filter((a) => a.result === "correct");

    const sessionXpSum = validAllSessions.reduce((sum, s) => sum + s.xpGranted, 0);
    const totalEffectiveSeconds = validAllSessions.reduce((sum, s) => sum + s.effectiveSeconds, 0);
    const correctAttemptsAll = validAttempts.filter((a) => a.result === "correct").length;
    const otherAttemptsAll = validAttempts.length - correctAttemptsAll;

    // Combine session XP + completed reviews XP (+5) + question attempts XP (+5 correct / +2 other)
    const totalXp =
      sessionXpSum +
      validReviews.length * 5 +
      correctAttemptsAll * 5 +
      otherAttemptsAll * 2;

    // Period analytics (7d / 30d / 90d / all)
    const periodStartIso =
      parsedPeriod === "all"
        ? null
        : (() => {
            const d = new Date(`${endDate}T00:00:00Z`);
            d.setUTCDate(d.getUTCDate() - (parsedPeriod - 1));
            return d.toISOString().slice(0, 10);
          })();
    const periodSessions = periodStartIso
      ? validAllSessions.filter(
          (s) => dateKeyInTimezone(s.endedAt ?? s.startedAt, timezone) >= periodStartIso,
        )
      : validAllSessions;
    const periodEffectiveSeconds = periodSessions.reduce((sum, s) => sum + s.effectiveSeconds, 0);
    const periodPausedSeconds = periodSessions.reduce((sum, s) => sum + (s.pausedSeconds ?? 0), 0);
    const periodTotalWall = periodEffectiveSeconds + periodPausedSeconds;
    const efficiencyPercent =
      periodTotalWall > 0 ? Math.round((periodEffectiveSeconds / periodTotalWall) * 100) : 100;

    const categoryMap = new Map<string, { effectiveSeconds: number; sessions: number }>();
    for (const s of periodSessions) {
      const key = s.category?.trim() || "Geral";
      const prev = categoryMap.get(key) ?? { effectiveSeconds: 0, sessions: 0 };
      prev.effectiveSeconds += s.effectiveSeconds;
      prev.sessions += 1;
      categoryMap.set(key, prev);
    }
    const byCategory = Array.from(categoryMap.entries())
      .map(([category, stats]) => ({
        category,
        effectiveSeconds: stats.effectiveSeconds,
        sessions: stats.sessions,
        percent:
          periodEffectiveSeconds > 0
            ? Math.round((stats.effectiveSeconds / periodEffectiveSeconds) * 100)
            : 0,
      }))
      .sort((a, b) => b.effectiveSeconds - a.effectiveSeconds);

    const monthPrefix = endDate.slice(0, 7);
    const currentMonthEffectiveSeconds = validAllSessions
      .filter((s) => dateKeyInTimezone(s.endedAt ?? s.startedAt, timezone).startsWith(monthPrefix))
      .reduce((sum, s) => sum + s.effectiveSeconds, 0);

    return {
      totalXp,
      completedSessions: validAllSessions.length,
      effectiveSeconds: totalEffectiveSeconds,
      streak,
      recentSessions: filteredRecent.map((s) => ({
        sessionId: s.id,
        taskId: s.taskId,
        taskTitle: s.task.title,
        subjectName: s.task.subject?.name ?? null,
        endedAt: (s.endedAt ?? s.startedAt).toISOString(),
        effectiveSeconds: s.effectiveSeconds,
        taskStatus: s.task.status,
        origin:
          s.endedAt && s.endedAt.getTime() === s.startedAt.getTime() && s.effectiveSeconds >= 60
            ? "manual"
            : "timer",
        xpGranted: s.xpGranted,
        durationCorrectionCount: 0,
        lastDurationCorrectionAt: null,
        summaryMarkdown: s.summaryMarkdown,
        difficulty: s.difficulty,
        nextSteps: s.nextSteps,
      })),
      lastSevenDays: {
        startDate,
        endDate,
        completedSessions: lastSevenSessions.length,
        effectiveSeconds: lastSevenSessions.reduce((sum, s) => sum + s.effectiveSeconds, 0),
        firstAttemptGraded: gradedAttempts.length,
        firstAttemptCorrect: correctAttempts.length,
        completedReviews: reviewsLastSeven,
      },
      periodAnalytics: {
        periodDays: parsedPeriod,
        effectiveSeconds: periodEffectiveSeconds,
        pausedSeconds: periodPausedSeconds,
        efficiencyPercent,
        sessionsCount: periodSessions.length,
        pagesRead: periodSessions.reduce((sum, s) => sum + (s.pagesRead ?? 0), 0),
        videoLessonsCount: periodSessions.reduce((sum, s) => sum + (s.videoLessonsCount ?? 0), 0),
        byCategory,
        weeklyGoalMinutes,
        monthlyGoalMinutes,
        currentMonthEffectiveSeconds,
      },
    };
  }

  @Get("gamification")
  async getGamification(@CurrentUser() user: AuthJwtUser, @Query("asOf") asOf?: string) {
    const asOfDate = asOf
      ? assertValidIsoDate(asOf, "A data de referência")
      : new Date().toISOString().slice(0, 10);

    const ref = new Date(`${asOfDate}T00:00:00Z`);
    const dayOfWeek = ref.getUTCDay(); // 0 = Sun
    const mondayOffset = dayOfWeek === 0 ? -6 : 1 - dayOfWeek;
    const weekStartDate = new Date(ref);
    weekStartDate.setUTCDate(ref.getUTCDate() + mondayOffset);
    const weekEndDate = new Date(weekStartDate);
    weekEndDate.setUTCDate(weekStartDate.getUTCDate() + 6);
    const weekStart = weekStartDate.toISOString().slice(0, 10);
    const weekEnd = weekEndDate.toISOString().slice(0, 10);
    const weekEndBoundary = new Date(`${weekEnd}T23:59:59.999Z`);
    const asOfBoundary = new Date(`${asOfDate}T23:59:59.999Z`);

    const [
      sessionsTotal,
      reviewsTotal,
      questionsTotal,
      weekSessions,
      weekReviews,
      weekQuestions,
    ] = await Promise.all([
      this.prisma.studySession.count({
        where: { userId: user.userId, status: "completed", endedAt: { lte: asOfBoundary } },
      }),
      this.prisma.studyReview.count({
        where: { userId: user.userId, completedAt: { not: null, lte: asOfBoundary } },
      }),
      this.prisma.questionAttempt.count({
        where: { userId: user.userId, answeredAt: { lte: asOfBoundary } },
      }),
      this.prisma.studySession.count({
        where: {
          userId: user.userId,
          status: "completed",
          endedAt: { gte: weekStartDate, lte: weekEndBoundary },
        },
      }),
      this.prisma.studyReview.count({
        where: {
          userId: user.userId,
          completedAt: { gte: weekStartDate, lte: weekEndBoundary },
        },
      }),
      this.prisma.questionAttempt.count({
        where: {
          userId: user.userId,
          answeredAt: { gte: weekStartDate, lte: weekEndBoundary },
        },
      }),
    ]);

    const buildMilestone = (
      id: string,
      kind: "achievement" | "weekly_mission",
      title: string,
      ruleDescription: string,
      progress: number,
      target: number,
      rewardXp: number,
    ) => {
      const clamped = Math.min(target, Math.max(0, progress));
      const completed = clamped >= target;
      return {
        id,
        kind,
        title,
        ruleDescription,
        progress: clamped,
        target,
        rewardXp,
        completed,
        awarded: completed,
        awardedAt: completed ? `${asOfDate}T00:00:00.000Z` : null,
      };
    };

    return {
      asOfDate,
      weekStart,
      weekEnd,
      rulesVersion: 1,
      newlyAwardedXp: 0,
      achievements: [
        buildMilestone(
          "first-session",
          "achievement",
          "Primeira sessão concluída",
          "Conclua ao menos 1 sessão de estudos.",
          sessionsTotal,
          1,
          25,
        ),
        buildMilestone(
          "ten-reviews",
          "achievement",
          "10 revisões concluídas",
          "Finalize 10 revisões programadas.",
          reviewsTotal,
          10,
          50,
        ),
        buildMilestone(
          "hundred-questions",
          "achievement",
          "100 questões respondidas",
          "Registre 100 tentativas no banco de questões.",
          questionsTotal,
          100,
          100,
        ),
      ],
      weeklyMissions: [
        buildMilestone(
          "weekly-sessions-5",
          "weekly_mission",
          "5 sessões na semana",
          "Conclua 5 sessões de estudo entre segunda e domingo.",
          weekSessions,
          5,
          40,
        ),
        buildMilestone(
          "weekly-reviews-3",
          "weekly_mission",
          "3 revisões na semana",
          "Conclua 3 revisões pendentes na semana atual.",
          weekReviews,
          3,
          30,
        ),
        buildMilestone(
          "weekly-questions-30",
          "weekly_mission",
          "30 questões na semana",
          "Responda 30 questões durante a semana atual.",
          weekQuestions,
          30,
          40,
        ),
      ],
    };
  }
}

@Module({
  controllers: [ProgressController],
})
export class ProgressModule {}
