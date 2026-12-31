import { describe, it } from "node:test";
import * as assert from "node:assert/strict";
import { SimulationsController } from "./simulations.module";
import type { PrismaService } from "../prisma/prisma.service";

describe("SimulationsController", () => {
  it("buildResult retorna diagnostics completo no contrato SimulationDiagnosticSummary (score, questionCount, etc.)", async () => {
    const now = new Date("2026-12-30T12:00:00Z");
    const fakePrisma = {
      simulation: {
        findFirst: async () => ({
          id: "sim-1",
          userId: "u1",
          preparationId: "prep-1",
          preparation: { name: "PF 2026" },
          title: "Simulado 1",
          mode: "exam",
          status: "completed",
          questionCount: 2,
          timeLimitSeconds: 3600,
          negativePoints: 0.5,
          blankPoints: 0,
          annulledPoints: 1,
          startedAt: now,
          endsAt: new Date(now.getTime() + 3600 * 1000),
          finishedAt: now,
          createdAt: now,
          questions: [
            { questionId: "q1", position: 0, weight: 2, selectedKey: "C", result: "correct", elapsedSeconds: 0 },
            { questionId: "q2", position: 1, weight: 2, selectedKey: "E", result: "incorrect", elapsedSeconds: 0 },
          ],
        }),
      },
      question: {
        findMany: async () => [
          {
            id: "q1",
            subjectId: "subj-1",
            subject: { name: "Direito Penal" },
            statementMarkdown: "Q1",
            questionType: "true_false",
            optionsJson: [{ key: "C", text: "Certo" }, { key: "E", text: "Errado" }],
            answerKey: "C",
            explanationMarkdown: "Exp 1",
          },
          {
            id: "q2",
            subjectId: "subj-1",
            subject: { name: "Direito Penal" },
            statementMarkdown: "Q2",
            questionType: "true_false",
            optionsJson: [{ key: "C", text: "Certo" }, { key: "E", text: "Errado" }],
            answerKey: "C",
            explanationMarkdown: "Exp 2",
          },
        ],
      },
    } as unknown as PrismaService;

    const controller = new SimulationsController(fakePrisma);
    const result = await controller.buildResult("u1", "sim-1");

    assert.equal(result.score, 1); // +2 - (0.5 * 2) = 1
    assert.equal(result.maxScore, 4);
    assert.equal(result.diagnostics.length, 1);
    const diag = result.diagnostics[0]!;
    assert.equal(diag.subjectName, "Direito Penal");
    assert.equal(diag.questionCount, 2);
    assert.equal(diag.correctCount, 1);
    assert.equal(diag.incorrectCount, 1);
    assert.equal(diag.blankCount, 0);
    assert.equal(diag.elapsedSeconds, 0);
    assert.equal(diag.score, 1);
  });

  it("resume estende endsAt pelo tempo gasto pausado (congela o cronômetro durante pausa)", async () => {
    const pausedAt = new Date(Date.now() - 120_000); // pausado há 2 min
    const originalEndsAt = new Date(Date.now() + 60_000);
    let capturedEndsAt: Date | null = null;

    const fakePrisma = {
      simulation: {
        findFirst: async () => ({
          id: "sim-1",
          userId: "u1",
          preparationId: "prep-1",
          preparation: { name: "PF" },
          title: "Simulado",
          mode: "exam",
          status: "paused",
          questionCount: 0,
          timeLimitSeconds: 600,
          negativePoints: 0,
          blankPoints: 0,
          annulledPoints: 1,
          startedAt: pausedAt,
          endsAt: originalEndsAt,
          finishedAt: null,
          createdAt: pausedAt,
          updatedAt: pausedAt,
          questions: [],
        }),
        update: async (args: { data: { endsAt?: Date } }) => {
          capturedEndsAt = args.data.endsAt ?? null;
          return {};
        },
      },
      question: { findMany: async () => [] },
    } as unknown as PrismaService;

    const controller = new SimulationsController(fakePrisma);
    await controller.resume({ userId: "u1", email: "a@b.com" }, "sim-1");

    assert.ok(capturedEndsAt !== null);
    assert.ok((capturedEndsAt as Date).getTime() >= originalEndsAt.getTime() + 115_000);
  });
});
