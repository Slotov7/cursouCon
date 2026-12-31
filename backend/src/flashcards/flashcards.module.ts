import { BadRequestException, Body, ConflictException, Controller, Delete, Get, Module, NotFoundException, Param, Patch, Post, Query, UseGuards } from "@nestjs/common";
import { Prisma } from "@prisma/client";
import { IsIn, IsNotEmpty, IsOptional, IsString, IsUUID, MaxLength } from "class-validator";
import { CurrentUser, type AuthJwtUser } from "../auth/current-user.decorator";
import { JwtAuthGuard } from "../auth/jwt-auth.guard";
import { assertNonEmptyTrimmed, assertSubjectOwnership, assertValidIsoDate } from "../common/validation";
import { PrismaService } from "../prisma/prisma.service";

class CreateFlashcardDto {
  @IsString()
  @IsNotEmpty()
  @MaxLength(5000)
  front!: string;

  @IsString()
  @IsNotEmpty()
  @MaxLength(10000)
  back!: string;

  @IsOptional()
  @IsString()
  subjectId?: string | null;

  @IsString()
  @IsNotEmpty()
  today!: string;

  @IsOptional()
  legacySchedule?: unknown;
}

class UpdateFlashcardDto {
  @IsString()
  @IsNotEmpty()
  @MaxLength(5000)
  front!: string;

  @IsString()
  @IsNotEmpty()
  @MaxLength(10000)
  back!: string;

  @IsOptional()
  @IsString()
  subjectId?: string | null;
}

class ReviewFlashcardDto {
  @IsIn(["again", "hard", "good", "easy"])
  rating!: "again" | "hard" | "good" | "easy";

  @IsString()
  @IsNotEmpty()
  today!: string;

  @IsUUID()
  operationId!: string;
}

function addDays(isoDate: string, days: number): string {
  const valid = assertValidIsoDate(isoDate, "A data de referência");
  const date = new Date(`${valid}T00:00:00Z`);
  date.setUTCDate(date.getUTCDate() + days);
  return date.toISOString().slice(0, 10);
}

function serializeFlashcard(card: {
  id: string;
  subjectId: string | null;
  front: string;
  back: string;
  intervalDays: number;
  ease: number;
  repetitions: number;
  dueDate: string;
  algorithmVersion?: number;
}) {
  return {
    id: card.id,
    subjectId: card.subjectId,
    front: card.front,
    back: card.back,
    intervalDays: card.intervalDays,
    ease: card.ease,
    repetitions: card.repetitions,
    dueDate: card.dueDate,
    algorithmVersion: card.algorithmVersion ?? 1,
  };
}

@Controller("flashcards")
@UseGuards(JwtAuthGuard)
export class FlashcardsController {
  constructor(private readonly prisma: PrismaService) {}

  @Get()
  async list(
    @CurrentUser() user: AuthJwtUser,
    @Query("asOf") asOf?: string,
    @Query("dueOnly") dueOnly?: string,
    @Query("offset") offset?: string,
  ) {
    const onlyDue = dueOnly === "true";
    const dueLimit = asOf
      ? assertValidIsoDate(asOf, "A data de corte")
      : onlyDue
        ? new Date().toISOString().slice(0, 10)
        : undefined;
    const skip = Math.max(0, Number(offset) || 0);
    const cards = await this.prisma.flashcard.findMany({
      where: {
        userId: user.userId,
        archivedAt: null,
        ...(onlyDue && dueLimit ? { dueDate: { lte: dueLimit } } : {}),
      },
      orderBy: [{ dueDate: "asc" }, { id: "asc" }],
      take: 100,
      skip,
    });
    return cards.map(serializeFlashcard);
  }

  @Post()
  async create(@CurrentUser() user: AuthJwtUser, @Body() dto: CreateFlashcardDto) {
    const front = assertNonEmptyTrimmed(dto.front, "A frente do flashcard");
    const back = assertNonEmptyTrimmed(dto.back, "O verso do flashcard");
    const today = assertValidIsoDate(dto.today, "A data de criação");
    if (dto.subjectId) {
      await assertSubjectOwnership(this.prisma, user.userId, dto.subjectId);
    }
    const created = await this.prisma.flashcard.create({
      data: {
        userId: user.userId,
        subjectId: dto.subjectId || null,
        front,
        back,
        dueDate: today,
      },
    });
    return serializeFlashcard(created);
  }

  @Patch(":id")
  async update(
    @CurrentUser() user: AuthJwtUser,
    @Param("id") id: string,
    @Body() dto: UpdateFlashcardDto,
  ) {
    const existing = await this.prisma.flashcard.findFirst({
      where: { id, userId: user.userId, archivedAt: null },
    });
    if (!existing) throw new NotFoundException("Flashcard não encontrado.");
    if (dto.subjectId) {
      await assertSubjectOwnership(this.prisma, user.userId, dto.subjectId);
    }
    const updated = await this.prisma.flashcard.update({
      where: { id },
      data: {
        front: assertNonEmptyTrimmed(dto.front, "A frente do flashcard"),
        back: assertNonEmptyTrimmed(dto.back, "O verso do flashcard"),
        subjectId: dto.subjectId || null,
      },
    });
    return serializeFlashcard(updated);
  }

  @Delete(":id")
  async remove(@CurrentUser() user: AuthJwtUser, @Param("id") id: string) {
    const existing = await this.prisma.flashcard.findFirst({
      where: { id, userId: user.userId, archivedAt: null },
    });
    if (!existing) throw new NotFoundException("Flashcard não encontrado.");
    await this.prisma.flashcard.update({
      where: { id },
      data: { archivedAt: new Date() },
    });
    return { deleted: true };
  }

  @Post(":id/review")
  async review(
    @CurrentUser() user: AuthJwtUser,
    @Param("id") id: string,
    @Body() dto: ReviewFlashcardDto,
  ) {
    const today = assertValidIsoDate(dto.today, "A data de revisão");
    const operation = {
      flashcardId: id,
      rating: dto.rating,
      today,
    };
    const resultFromOperation = (saved: {
      flashcardId: string;
      rating: string;
      today: string;
      resultSubjectId: string | null;
      resultFront: string;
      resultBack: string;
      resultIntervalDays: number;
      resultEase: number;
      resultRepetitions: number;
      resultDueDate: string;
      resultAlgorithmVersion: number;
    }) => {
      if (
        saved.flashcardId !== operation.flashcardId ||
        saved.rating !== operation.rating ||
        saved.today !== operation.today
      ) {
        throw new ConflictException("O identificador da operação já foi usado para outra revisão.");
      }
      return serializeFlashcard({
        id: saved.flashcardId,
        subjectId: saved.resultSubjectId,
        front: saved.resultFront,
        back: saved.resultBack,
        intervalDays: saved.resultIntervalDays,
        ease: saved.resultEase,
        repetitions: saved.resultRepetitions,
        dueDate: saved.resultDueDate,
        algorithmVersion: saved.resultAlgorithmVersion,
      });
    };

    try {
      return await this.prisma.$transaction(async (tx) => {
        const previous = await tx.flashcardReviewOperation.findUnique({
          where: {
            userId_operationId: { userId: user.userId, operationId: dto.operationId },
          },
        });
        if (previous) return resultFromOperation(previous);

        const card = await tx.flashcard.findFirst({
          where: { id, userId: user.userId, archivedAt: null },
        });
        if (!card) throw new NotFoundException("Flashcard não encontrado.");

        const easeDelta = dto.rating === "again" ? -20 : dto.rating === "hard" ? -15 : dto.rating === "easy" ? 15 : 0;
        const ease = Math.min(300, Math.max(130, card.ease + easeDelta));
        const repetitions = dto.rating === "again" ? 0 : card.repetitions + 1;
        const intervalDays =
          repetitions <= 1
            ? 1
            : repetitions === 2
              ? 3
              : Math.max(
                  1,
                  Math.round((card.intervalDays * ease * (dto.rating === "hard" ? 80 : dto.rating === "easy" ? 130 : 100)) / 10000),
                );
        const dueDate = addDays(today, intervalDays);
        const updated = await tx.flashcard.update({
          where: { id },
          data: { intervalDays, ease, repetitions, dueDate },
        });
        const serialized = serializeFlashcard(updated);
        await tx.flashcardReviewOperation.create({
          data: {
            ...operation,
            userId: user.userId,
            operationId: dto.operationId,
            resultSubjectId: serialized.subjectId,
            resultFront: serialized.front,
            resultBack: serialized.back,
            resultIntervalDays: serialized.intervalDays,
            resultEase: serialized.ease,
            resultRepetitions: serialized.repetitions,
            resultDueDate: serialized.dueDate,
            resultAlgorithmVersion: serialized.algorithmVersion,
          },
        });
        return serialized;
      });
    } catch (error) {
      if (!(error instanceof Prisma.PrismaClientKnownRequestError) || error.code !== "P2002") {
        throw error;
      }
      const previous = await this.prisma.flashcardReviewOperation.findUnique({
        where: {
          userId_operationId: { userId: user.userId, operationId: dto.operationId },
        },
      });
      if (!previous) throw error;
      return resultFromOperation(previous);
    }
  }
}

@Module({
  controllers: [FlashcardsController],
})
export class FlashcardsModule {}
