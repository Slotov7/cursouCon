import { describe, it } from "node:test";
import * as assert from "node:assert/strict";
import { BadRequestException, ConflictException } from "@nestjs/common";
import { StudiesController } from "./studies.module";
import type { PrismaService } from "../prisma/prisma.service";

describe("StudiesController", () => {
  it("impede iniciar segunda sessão concorrente para tarefa diferente", async () => {
    const fakePrisma = {
      studyTask: {
        findFirst: async () => ({ id: "task-2", userId: "u1" }),
      },
      studySession: {
        findFirst: async () => ({ id: "sess-1", taskId: "task-1", status: "active" }),
      },
      $transaction: async (operation: (tx: unknown) => unknown) =>
        operation({
          studySession: {
            findFirst: async () => ({ id: "sess-1", taskId: "task-1", status: "active", task: { id: "task-1" } }),
          },
        }),
    } as unknown as PrismaService;

    const controller = new StudiesController(fakePrisma);
    await assert.rejects(
      () => controller.startSession({ userId: "u1", email: "a@b.com" }, "task-2"),
      ConflictException,
    );
  });

  it("acumula o tempo pausado ao retomar a sessão", async () => {
    const pausedStartedAt = new Date(Date.now() - 30_000);
    const updateCapture: { data?: Record<string, unknown> } = {};
    let readCount = 0;
    const pausedSession = {
      id: "sess-paused",
      taskId: "task-1",
      startedAt: new Date("2026-12-30T10:00:00Z"),
      activeStartedAt: null,
      pausedStartedAt,
      effectiveSeconds: 600,
      pausedSeconds: 45,
      status: "paused",
      category: null,
      stopPoint: null,
      summaryMarkdown: null,
      difficulty: null,
      nextSteps: null,
      task: { subjectId: "subject-1" },
    };
    const fakePrisma = {
      studySession: {
        findFirst: async () => {
          readCount += 1;
          return readCount === 1
            ? pausedSession
            : {
                ...pausedSession,
                status: "active",
                activeStartedAt: new Date(),
                pausedStartedAt: null,
                pausedSeconds: updateCapture.data?.pausedSeconds,
              };
        },
        updateMany: async (args: { data: Record<string, unknown> }) => {
          updateCapture.data = args.data;
          return { count: 1 };
        },
      },
    } as unknown as PrismaService;
    const controller = new StudiesController(fakePrisma);

    const result = await controller.resumeSession(
      { userId: "u1", email: "a@b.com" },
      "sess-paused",
    );

    assert.ok(updateCapture.data);
    assert.equal(updateCapture.data.pausedStartedAt, null);
    assert.ok(Number(updateCapture.data.pausedSeconds) >= 65);
    assert.equal(result.pausedSeconds, updateCapture.data.pausedSeconds);
  });

  it("evita race condition em finishSession concorrente quando updateMany retorna count 0", async () => {
    let reviewCreated = false;
    let taskUpdated = false;
    const now = new Date("2026-12-30T11:00:00Z");

    const fakeTx = {
      studySession: {
        updateMany: async () => ({ count: 0 }),
        findFirst: async () => ({
          id: "sess-1",
          taskId: "task-1",
          status: "completed",
          startedAt: now,
          activeStartedAt: null,
          effectiveSeconds: 1800,
          pausedSeconds: 0,
          category: null,
          stopPoint: null,
          summaryMarkdown: null,
          difficulty: null,
          nextSteps: null,
          task: { subjectId: "subj-1" },
        }),
      },
      studyTask: {
        update: async () => {
          taskUpdated = true;
        },
      },
      studyReview: {
        create: async () => {
          reviewCreated = true;
        },
      },
    };

    const fakePrisma = {
      studySession: {
        findFirst: async () => ({
          id: "sess-1",
          taskId: "task-1",
          status: "active",
          startedAt: now,
          activeStartedAt: now,
          effectiveSeconds: 0,
          pausedSeconds: 0,
          task: { subjectId: "subj-1", subject: { name: "Português" } },
        }),
      },
      $transaction: async <T>(fn: (tx: typeof fakeTx) => Promise<T>) => fn(fakeTx),
    } as unknown as PrismaService;

    const controller = new StudiesController(fakePrisma);
    const result = await controller.finishSession(
      { userId: "u1", email: "a@b.com" },
      "sess-1",
      { effectiveSeconds: 1800, taskStatus: "completed", reviewOn: "2027-01-01" },
    );

    assert.equal(reviewCreated, false);
    assert.equal(taskUpdated, false);
    assert.equal(result.xpGranted, 0);
    assert.equal(result.review, null);
  });

  it("executa finishSession em $transaction aceitando taskStatus e criando revisão", async () => {
    let reviewCreated = false;
    let capturedWhere: Record<string, unknown> | null = null;
    const now = new Date("2026-12-30T11:00:00Z");
    const fakeTx = {
      studySession: {
        updateMany: async (args: { where: Record<string, unknown> }) => {
          capturedWhere = args.where;
          return { count: 1 };
        },
        findFirst: async () => ({
          id: "sess-1",
          taskId: "task-1",
          status: "completed",
          startedAt: now,
          activeStartedAt: null,
          effectiveSeconds: 1800,
          pausedSeconds: 120,
          category: "Questões",
          stopPoint: "Q. 20",
          summaryMarkdown: "Ok",
          difficulty: "hard",
          nextSteps: "Refazer erros",
          task: { subjectId: "subj-1" },
        }),
      },
      studyTask: { update: async () => ({}) },
      studyReview: {
        create: async () => {
          reviewCreated = true;
          return {
            id: "rev-1",
            subjectId: "subj-1",
            subject: { name: "Direito Penal" },
            dueDate: "2027-01-02",
            stage: 1,
            totalStages: 4,
            completedAt: null,
            createdAt: now,
          };
        },
      },
    };

    const fakePrisma = {
      studySession: {
        findFirst: async () => ({
          id: "sess-1",
          taskId: "task-1",
          status: "active",
          startedAt: now,
          activeStartedAt: now,
          effectiveSeconds: 0,
          pausedSeconds: 0,
          task: { subjectId: "subj-1", subject: { name: "Direito Penal" } },
        }),
      },
      $transaction: async <T>(fn: (tx: typeof fakeTx) => Promise<T>) => fn(fakeTx),
    } as unknown as PrismaService;

    const controller = new StudiesController(fakePrisma);
    const result = await controller.finishSession(
      { userId: "u1", email: "a@b.com" },
      "sess-1",
      {
        effectiveSeconds: 1800,
        pausedSeconds: 120,
        taskStatus: "completed",
        difficulty: "hard",
        category: "Questões",
        stopPoint: "Q. 20",
        reviewOn: "2027-01-02",
      },
    );

    assert.deepEqual(capturedWhere, {
      id: "sess-1",
      userId: "u1",
      status: { not: "completed" },
    });
    assert.equal(reviewCreated, true);
    assert.equal(result.xpGranted, 30);
    assert.equal(result.review?.subjectName, "Direito Penal");
  });

  it("bloqueia reagendamento de revisão já concluída (impede farmar XP)", async () => {
    const fakePrisma = {
      studyReview: {
        findFirst: async () => ({
          id: "rev-1",
          userId: "u1",
          completedAt: new Date("2026-12-30T10:00:00Z"),
        }),
      },
    } as unknown as PrismaService;

    const controller = new StudiesController(fakePrisma);
    await assert.rejects(
      () => controller.rescheduleReview({ userId: "u1", email: "a@b.com" }, "rev-1", { dueDate: "2027-01-05" }),
      BadRequestException,
    );
  });
});
