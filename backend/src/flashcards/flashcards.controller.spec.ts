import * as assert from "node:assert/strict";
import { describe, it } from "node:test";
import { FlashcardsController } from "./flashcards.module";
import type { PrismaService } from "../prisma/prisma.service";

describe("FlashcardsController", () => {
  it("aplica uma revisão apenas uma vez para o mesmo operationId", async () => {
    const operationId = "d1f3b7a2-2ca0-4c50-9bb2-9f5508e5d01a";
    let savedOperation: Record<string, unknown> | null = null;
    let updateCount = 0;
    const card = {
      id: "card-1",
      userId: "user-1",
      subjectId: null,
      front: "Pergunta",
      back: "Resposta",
      intervalDays: 0,
      ease: 250,
      repetitions: 0,
      dueDate: "2026-12-30",
      algorithmVersion: 1,
      archivedAt: null,
    };
    const tx = {
      flashcardReviewOperation: {
        findUnique: async () => savedOperation,
        create: async ({ data }: { data: Record<string, unknown> }) => {
          savedOperation = data;
          return data;
        },
      },
      flashcard: {
        findFirst: async () => card,
        update: async ({ data }: { data: Record<string, unknown> }) => {
          updateCount += 1;
          return { ...card, ...data };
        },
      },
    };
    const prisma = {
      $transaction: async (operation: (client: typeof tx) => Promise<unknown>) => operation(tx),
      flashcardReviewOperation: { findUnique: async () => savedOperation },
    } as unknown as PrismaService;
    const controller = new FlashcardsController(prisma);
    const request = {
      rating: "good" as const,
      today: "2026-12-30",
      operationId,
    };

    const first = await controller.review({ userId: "user-1", email: "test@example.com" }, "card-1", request);
    const retry = await controller.review({ userId: "user-1", email: "test@example.com" }, "card-1", request);

    assert.deepEqual(retry, first);
    assert.equal(updateCount, 1);
  });
});
