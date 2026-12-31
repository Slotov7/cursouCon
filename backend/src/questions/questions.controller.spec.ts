import { describe, it } from "node:test";
import * as assert from "node:assert/strict";
import { BadRequestException } from "@nestjs/common";
import { QuestionsController } from "./questions.module";
import type { PrismaService } from "../prisma/prisma.service";

describe("QuestionsController", () => {
  it("performance retorna contrato completo QuestionPerformanceSummary (subjects, repeatGraded, externalBatches)", async () => {
    const fakePrisma = {
      questionAttempt: {
        findMany: async () => [
          {
            questionId: "q1",
            result: "correct",
            confidence: "doubt",
            question: { subjectId: "s1", subject: { name: "Português" } },
          },
          {
            questionId: "q1",
            result: "incorrect",
            confidence: "certain",
            question: { subjectId: "s1", subject: { name: "Português" } },
          },
        ],
      },
    } as unknown as PrismaService;

    const controller = new QuestionsController(fakePrisma);
    const summary = await controller.performance({ userId: "u1", email: "a@b.com" }, "2026-12-30");

    assert.equal(summary.asOfDate, "2026-12-30");
    assert.equal(summary.firstAttemptGraded, 1);
    assert.equal(summary.firstAttemptCorrect, 1);
    assert.equal(summary.repeatGraded, 1);
    assert.equal(summary.repeatCorrect, 0);
    assert.equal(summary.externalBatches, 0);
    assert.equal(summary.subjects.length, 1);
    assert.equal(summary.subjects[0]!.subjectName, "Português");
    assert.equal(summary.subjects[0]!.firstCorrectUncertain, 1);
  });

  it("rejeita answerKey que não existe nas alternativas", async () => {
    const fakePrisma = {} as unknown as PrismaService;
    const controller = new QuestionsController(fakePrisma);
    await assert.rejects(
      () =>
        controller.create(
          { userId: "u1", email: "a@b.com" },
          {
            statementMarkdown: "Enunciado teste",
            questionType: "true_false",
            options: [
              { key: "C", text: "Certo" },
              { key: "E", text: "Errado" },
            ],
            answerKey: "Z",
          },
        ),
      BadRequestException,
    );
  });

  it("resolve alias 'notebook-errors' no Caderno de Erros e serializa questionCount/kind='error'", async () => {
    const now = new Date("2026-12-30T12:00:00Z");
    const fakePrisma = {
      notebook: {
        findMany: async () => [
          {
            id: "cuid-err-1",
            slug: "error-notebook",
            name: "Caderno de Erros",
            kind: "error_notebook",
            createdAt: now,
            updatedAt: now,
            _count: { entries: 3 },
          },
        ],
        findFirst: async () => ({
          id: "cuid-err-1",
          slug: "error-notebook",
          name: "Caderno de Erros",
          kind: "error_notebook",
        }),
      },
      notebookEntry: {
        findMany: async () => [
          {
            notebookId: "cuid-err-1",
            questionId: "q-1",
            reason: "content",
            observation: "Revisar súmula",
            createdAt: now,
            updatedAt: now,
          },
        ],
      },
    } as unknown as PrismaService;

    const controller = new QuestionsController(fakePrisma);
    const notebooks = await controller.listNotebooks({ userId: "u1", email: "a@b.com" });
    assert.equal(notebooks[0]!.id, "notebook-errors");
    assert.equal(notebooks[0]!.kind, "error");
    assert.equal(notebooks[0]!.questionCount, 3);

    const entries = await controller.listNotebookEntries({ userId: "u1", email: "a@b.com" }, "notebook-errors");
    assert.equal(entries.length, 1);
    assert.equal(entries[0]!.notebookId, "notebook-errors");
  });
});
