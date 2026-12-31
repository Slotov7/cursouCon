import { BadRequestException, Body, Controller, Delete, Get, Module, NotFoundException, Param, Post, UseGuards } from "@nestjs/common";
import { IsArray, IsIn, IsInt, IsNotEmpty, IsNumber, IsOptional, IsString, Max, MaxLength, Min } from "class-validator";
import { Prisma } from "@prisma/client";
import { CurrentUser, type AuthJwtUser } from "../auth/current-user.decorator";
import { JwtAuthGuard } from "../auth/jwt-auth.guard";
import { assertNonEmptyTrimmed, assertPreparationOwnership, assertValidIsoDate } from "../common/validation";
import { PrismaService } from "../prisma/prisma.service";

class CreateSimulationDto {
  @IsString()
  @IsNotEmpty()
  preparationId!: string;

  @IsString()
  @IsNotEmpty()
  title!: string;

  @IsIn(["training", "exam"])
  mode!: "training" | "exam";

  @IsInt()
  @Min(1)
  @Max(500)
  questionCount!: number;

  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(43200)
  timeLimitSeconds?: number | null;

  @IsOptional()
  @IsNumber()
  negativePoints?: number;

  @IsOptional()
  @IsNumber()
  blankPoints?: number;

  @IsOptional()
  @IsNumber()
  annulledPoints?: number;

  @IsOptional()
  @IsString()
  questionType?: string | null;

  @IsOptional()
  @IsArray()
  subjectSelections?: Array<{ subjectId: string; questionCount?: number; count?: number; weight?: number }>;
}

class AnswerSimulationDto {
  @IsString()
  @IsNotEmpty()
  questionId!: string;

  @IsOptional()
  @IsString()
  selectedKey?: string | null;

  @IsOptional()
  @IsInt()
  @Min(0)
  elapsedSeconds?: number;
}

class CreateExternalSimulationDto {
  @IsString()
  @IsNotEmpty()
  @MaxLength(160)
  title!: string;

  @IsOptional()
  @IsString()
  @MaxLength(100)
  board?: string | null;

  @IsString()
  @IsNotEmpty()
  takenOn!: string;

  @IsInt()
  @Min(1)
  @Max(500)
  totalQuestions!: number;

  @IsInt()
  @Min(0)
  @Max(500)
  correctCount!: number;

  @IsInt()
  @Min(0)
  @Max(500)
  wrongCount!: number;

  @IsOptional()
  @IsInt()
  @Min(0)
  @Max(500)
  blankCount?: number;

  @IsOptional()
  @IsNumber()
  netScore?: number | null;

  @IsOptional()
  @IsString()
  @MaxLength(2000)
  notes?: string | null;

  @IsOptional()
  @IsArray()
  subjects?: Array<{ subjectName: string; total: number; correct: number }>;
}

@Controller("simulations")
@UseGuards(JwtAuthGuard)
export class SimulationsController {
  constructor(private readonly prisma: PrismaService) {}

  private async buildDetail(userId: string, simulationId: string) {
    const simulation = await this.prisma.simulation.findFirst({
      where: { id: simulationId, userId },
      include: {
        preparation: true,
        questions: {
          orderBy: { position: "asc" },
        },
      },
    });
    if (!simulation) throw new NotFoundException("Simulado não encontrado.");

    const questionIds = simulation.questions.map((q) => q.questionId);
    const bankQuestions = questionIds.length
      ? await this.prisma.question.findMany({
          where: { id: { in: questionIds }, userId },
          include: { subject: true },
        })
      : [];
    const bankById = new Map(bankQuestions.map((q) => [q.id, q]));

    const answeredCount = simulation.questions.filter((q) => q.selectedKey != null).length;

    return {
      simulation: {
        id: simulation.id,
        preparationId: simulation.preparationId,
        preparationName: simulation.preparation.name,
        title: simulation.title,
        mode: simulation.mode,
        status: simulation.status,
        questionCount: simulation.questionCount,
        answeredCount,
        timeLimitSeconds: simulation.timeLimitSeconds,
        elapsedSeconds: simulation.questions.reduce((total, item) => total + item.elapsedSeconds, 0),
        negativePoints: simulation.negativePoints,
        blankPoints: simulation.blankPoints,
        annulledPoints: simulation.annulledPoints,
        startedAt: simulation.startedAt ? simulation.startedAt.toISOString() : null,
        endsAt: simulation.endsAt ? simulation.endsAt.toISOString() : null,
        finishedAt: simulation.finishedAt ? simulation.finishedAt.toISOString() : null,
        createdAt: simulation.createdAt.toISOString(),
      },
      questions: simulation.questions.map((item) => {
        const bank = bankById.get(item.questionId);
        return {
          questionId: item.questionId,
          position: item.position,
          weight: item.weight,
          selectedKey: item.selectedKey,
          result: item.result,
          elapsedSeconds: item.elapsedSeconds,
          supportTextMarkdown: bank?.supportTextMarkdown ?? null,
          statementMarkdown: bank?.statementMarkdown ?? "",
          questionType: bank?.questionType === "true_false" ? "true_false" : "multiple_choice",
          options: Array.isArray(bank?.optionsJson)
            ? (bank.optionsJson as Array<{ key: string; text: string }>)
            : [],
          subjectId: bank?.subjectId ?? null,
          subjectName: bank?.subject?.name ?? null,
          answerKey: simulation.status === "completed" ? (bank?.answerKey ?? null) : null,
          explanationMarkdown: simulation.status === "completed" ? (bank?.explanationMarkdown ?? null) : null,
        };
      }),
    };
  }

  async buildResult(userId: string, simulationId: string) {
    const detail = await this.buildDetail(userId, simulationId);
    let correctCount = 0;
    let incorrectCount = 0;
    let blankCount = 0;
    let annulledCount = 0;
    let score = 0;
    let maxScore = 0;

    const bySubject = new Map<
      string,
      {
        subjectId: string | null;
        subjectName: string;
        questionCount: number;
        correctCount: number;
        incorrectCount: number;
        blankCount: number;
        elapsedSeconds: number;
        score: number;
      }
    >();

    for (const q of detail.questions) {
      maxScore += q.weight;
      let delta = 0;
      if (q.result === "correct") {
        correctCount += 1;
        delta = q.weight;
      } else if (q.result === "incorrect") {
        incorrectCount += 1;
        delta = -(detail.simulation.negativePoints * q.weight);
      } else if (q.result === "annulled") {
        annulledCount += 1;
        delta = detail.simulation.annulledPoints * q.weight;
      } else {
        blankCount += 1;
        delta = detail.simulation.blankPoints * q.weight;
      }
      score += delta;

      const key = q.subjectId ?? "__none__";
      const current = bySubject.get(key) ?? {
        subjectId: q.subjectId,
        subjectName: q.subjectName ?? "Sem matéria",
        questionCount: 0,
        correctCount: 0,
        incorrectCount: 0,
        blankCount: 0,
        elapsedSeconds: 0,
        score: 0,
      };
      current.questionCount += 1;
      current.elapsedSeconds += q.elapsedSeconds;
      current.score = Math.round((current.score + delta) * 100) / 100;
      if (q.result === "correct") current.correctCount += 1;
      else if (q.result === "incorrect") current.incorrectCount += 1;
      else current.blankCount += 1;
      bySubject.set(key, current);
    }

    score = Math.round(score * 100) / 100;
    const percentage = maxScore > 0 ? Math.max(0, Math.round((score / maxScore) * 1000) / 10) : 0;

    return {
      detail,
      simulationId,
      score,
      maxScore,
      percentage,
      correctCount,
      incorrectCount,
      blankCount,
      annulledCount,
      diagnostics: Array.from(bySubject.values()),
    };
  }

  @Get()
  async list(@CurrentUser() user: AuthJwtUser) {
    const rows = await this.prisma.simulation.findMany({
      where: { userId: user.userId },
      include: {
        preparation: true,
        questions: { select: { selectedKey: true, elapsedSeconds: true } },
      },
      orderBy: { createdAt: "desc" },
    });
    return rows.map((sim) => ({
      id: sim.id,
      preparationId: sim.preparationId,
      preparationName: sim.preparation.name,
      title: sim.title,
      mode: sim.mode,
      status: sim.status,
      questionCount: sim.questionCount,
      answeredCount: sim.questions.filter((q) => q.selectedKey != null).length,
      timeLimitSeconds: sim.timeLimitSeconds,
      elapsedSeconds: sim.questions.reduce((total, item) => total + item.elapsedSeconds, 0),
      negativePoints: sim.negativePoints,
      blankPoints: sim.blankPoints,
      annulledPoints: sim.annulledPoints,
      startedAt: sim.startedAt ? sim.startedAt.toISOString() : null,
      endsAt: sim.endsAt ? sim.endsAt.toISOString() : null,
      finishedAt: sim.finishedAt ? sim.finishedAt.toISOString() : null,
      createdAt: sim.createdAt.toISOString(),
    }));
  }

  @Get("external")
  async listExternal(@CurrentUser() user: AuthJwtUser) {
    const items = await this.prisma.externalSimulation.findMany({
      where: { userId: user.userId },
      orderBy: [{ takenOn: "desc" }, { createdAt: "desc" }],
    });
    return items.map((item) => ({
      id: item.id,
      title: item.title,
      board: item.board,
      takenOn: item.takenOn,
      totalQuestions: item.totalQuestions,
      correctCount: item.correctCount,
      wrongCount: item.wrongCount,
      blankCount: item.blankCount,
      netScore: item.netScore,
      notes: item.notes,
      subjects: Array.isArray(item.subjectsJson) ? item.subjectsJson : [],
      createdAt: item.createdAt.toISOString(),
    }));
  }

  @Post("external")
  async createExternal(@CurrentUser() user: AuthJwtUser, @Body() dto: CreateExternalSimulationDto) {
    const title = assertNonEmptyTrimmed(dto.title, "O título do simulado");
    const takenOn = assertValidIsoDate(dto.takenOn, "A data do simulado");
    const blankCount = dto.blankCount ?? Math.max(0, dto.totalQuestions - dto.correctCount - dto.wrongCount);
    if (dto.correctCount + dto.wrongCount > dto.totalQuestions) {
      throw new BadRequestException("Acertos + erros não podem ultrapassar o total de questões.");
    }
    const sanitizedSubjects = (dto.subjects ?? [])
      .filter((s) => s && typeof s.subjectName === "string" && s.subjectName.trim().length > 0 && Number(s.total) > 0)
      .slice(0, 40)
      .map((s) => ({
        subjectName: s.subjectName.trim().slice(0, 120),
        total: Math.max(1, Math.round(Number(s.total))),
        correct: Math.min(Math.max(1, Math.round(Number(s.total))), Math.max(0, Math.round(Number(s.correct) || 0))),
      }));

    const created = await this.prisma.externalSimulation.create({
      data: {
        userId: user.userId,
        title,
        board: dto.board?.trim() || null,
        takenOn,
        totalQuestions: dto.totalQuestions,
        correctCount: dto.correctCount,
        wrongCount: dto.wrongCount,
        blankCount,
        netScore: dto.netScore ?? null,
        notes: dto.notes?.trim() || null,
        subjectsJson: sanitizedSubjects as unknown as Prisma.InputJsonValue,
      },
    });
    return {
      id: created.id,
      title: created.title,
      board: created.board,
      takenOn: created.takenOn,
      totalQuestions: created.totalQuestions,
      correctCount: created.correctCount,
      wrongCount: created.wrongCount,
      blankCount: created.blankCount,
      netScore: created.netScore,
      notes: created.notes,
      subjects: sanitizedSubjects,
      createdAt: created.createdAt.toISOString(),
    };
  }

  @Delete("external/:id")
  async deleteExternal(@CurrentUser() user: AuthJwtUser, @Param("id") id: string) {
    const existing = await this.prisma.externalSimulation.findFirst({
      where: { id, userId: user.userId },
    });
    if (!existing) throw new NotFoundException("Simulado externo não encontrado.");
    await this.prisma.externalSimulation.delete({ where: { id: existing.id } });
    return { ok: true };
  }

  @Get(":id")
  getDetail(@CurrentUser() user: AuthJwtUser, @Param("id") id: string) {
    return this.buildDetail(user.userId, id);
  }

  @Get(":id/result")
  getResult(@CurrentUser() user: AuthJwtUser, @Param("id") id: string) {
    return this.buildResult(user.userId, id);
  }

  @Post()
  async create(@CurrentUser() user: AuthJwtUser, @Body() dto: CreateSimulationDto) {
    const title = assertNonEmptyTrimmed(dto.title, "O título do simulado");
    const prep = await assertPreparationOwnership(this.prisma, user.userId, dto.preparationId);

    const selections = (dto.subjectSelections ?? []).filter((s) => Boolean(s.subjectId));
    const selectedQuestions: Array<{ id: string; weight: number }> = [];
    const usedIds = new Set<string>();

    if (selections.length > 0) {
      for (const sel of selections) {
        const quota = Math.max(0, Number(sel.questionCount ?? sel.count ?? 0));
        if (quota === 0) continue;
        const found = await this.prisma.question.findMany({
          where: {
            userId: user.userId,
            status: "active",
            OR: [{ subjectId: sel.subjectId }, { subjectIds: { has: sel.subjectId } }],
            ...(dto.questionType ? { questionType: dto.questionType } : {}),
            ...(usedIds.size > 0 ? { id: { notIn: Array.from(usedIds) } } : {}),
          },
          take: quota,
          orderBy: { createdAt: "desc" },
        });
        for (const q of found) {
          usedIds.add(q.id);
          selectedQuestions.push({ id: q.id, weight: sel.weight ?? 1 });
        }
      }
    } else {
      const where: Prisma.QuestionWhereInput = {
        userId: user.userId,
        status: "active",
        ...(dto.questionType ? { questionType: dto.questionType } : {}),
      };
      const found = await this.prisma.question.findMany({
        where,
        take: dto.questionCount,
        orderBy: { createdAt: "desc" },
      });
      for (const q of found) {
        selectedQuestions.push({ id: q.id, weight: 1 });
      }
    }

    if (selectedQuestions.length === 0) {
      throw new BadRequestException("Nenhuma questão ativa encontrada para montar este simulado.");
    }

    const created = await this.prisma.simulation.create({
      data: {
        userId: user.userId,
        preparationId: prep.id,
        title,
        mode: dto.mode,
        questionCount: selectedQuestions.length,
        timeLimitSeconds: dto.timeLimitSeconds ?? null,
        negativePoints: dto.negativePoints ?? 0,
        blankPoints: dto.blankPoints ?? 0,
        annulledPoints: dto.annulledPoints ?? 1,
        questions: {
          create: selectedQuestions.map((item, index) => ({
            questionId: item.id,
            position: index,
            weight: item.weight,
          })),
        },
      },
    });

    return this.buildDetail(user.userId, created.id);
  }

  @Post(":id/start")
  async start(@CurrentUser() user: AuthJwtUser, @Param("id") id: string) {
    const existing = await this.prisma.simulation.findFirst({ where: { id, userId: user.userId } });
    if (!existing) throw new NotFoundException("Simulado não encontrado.");
    if (existing.status === "completed") {
      throw new BadRequestException("Simulados concluídos não podem ser reiniciados.");
    }
    const startedAt = existing.startedAt ?? new Date();
    const endsAt =
      existing.endsAt ??
      (existing.timeLimitSeconds ? new Date(startedAt.getTime() + existing.timeLimitSeconds * 1000) : null);

    await this.prisma.simulation.update({
      where: { id },
      data: { status: "in_progress", startedAt, endsAt },
    });
    return this.buildDetail(user.userId, id);
  }

  @Post(":id/pause")
  async pause(@CurrentUser() user: AuthJwtUser, @Param("id") id: string) {
    const existing = await this.prisma.simulation.findFirst({ where: { id, userId: user.userId } });
    if (!existing) throw new NotFoundException("Simulado não encontrado.");
    if (existing.status !== "in_progress") {
      throw new BadRequestException("Apenas simulados em andamento podem ser pausados.");
    }
    await this.prisma.simulation.update({
      where: { id },
      data: { status: "paused" },
    });
    return this.buildDetail(user.userId, id);
  }

  @Post(":id/resume")
  async resume(@CurrentUser() user: AuthJwtUser, @Param("id") id: string) {
    const existing = await this.prisma.simulation.findFirst({ where: { id, userId: user.userId } });
    if (!existing) throw new NotFoundException("Simulado não encontrado.");
    if (existing.status !== "paused") {
      throw new BadRequestException("Apenas simulados pausados podem ser retomados.");
    }
    // Extend endsAt by the time spent paused so pausing truly freezes the exam countdown
    const pausedDurationMs = Math.max(0, Date.now() - existing.updatedAt.getTime());
    const extendedEndsAt = existing.endsAt
      ? new Date(existing.endsAt.getTime() + pausedDurationMs)
      : null;

    await this.prisma.simulation.update({
      where: { id },
      data: {
        status: "in_progress",
        ...(extendedEndsAt ? { endsAt: extendedEndsAt } : {}),
      },
    });
    return this.buildDetail(user.userId, id);
  }

  @Post(":id/answer")
  async answer(
    @CurrentUser() user: AuthJwtUser,
    @Param("id") id: string,
    @Body() dto: AnswerSimulationDto,
  ) {
    const simulation = await this.prisma.simulation.findFirst({
      where: { id, userId: user.userId },
    });
    if (!simulation) throw new NotFoundException("Simulado não encontrado.");
    if (simulation.status !== "in_progress") {
      throw new BadRequestException("O simulado não está em andamento.");
    }
    if (simulation.endsAt && simulation.endsAt.getTime() <= Date.now()) {
      throw new BadRequestException("O prazo do simulado expirou.");
    }

    await this.prisma.$transaction(async (tx) => {
      const active = await tx.simulation.updateMany({
        where: {
          id,
          userId: user.userId,
          status: "in_progress",
          OR: [{ endsAt: null }, { endsAt: { gt: new Date() } }],
        },
        data: {},
      });
      if (active.count !== 1) {
        throw new BadRequestException("O prazo do simulado expirou ou ele já foi concluído.");
      }
      await tx.simulationQuestion.updateMany({
        where: { simulationId: id, questionId: dto.questionId },
        data: {
          selectedKey: dto.selectedKey ?? null,
          elapsedSeconds: dto.elapsedSeconds ?? 0,
        },
      });
    });
    return this.buildDetail(user.userId, id);
  }

  @Post(":id/finish")
  async finish(@CurrentUser() user: AuthJwtUser, @Param("id") id: string) {
    const simulation = await this.prisma.simulation.findFirst({
      where: { id, userId: user.userId },
      include: { questions: true },
    });
    if (!simulation) throw new NotFoundException("Simulado não encontrado.");

    if (simulation.status !== "completed") {
      const questionIds = simulation.questions.map((q) => q.questionId);
      const bankQuestions = await this.prisma.question.findMany({
        where: { id: { in: questionIds }, userId: user.userId },
      });
      const byId = new Map(bankQuestions.map((q) => [q.id, q]));

      await this.prisma.$transaction(async (tx) => {
        for (const item of simulation.questions) {
          const bank = byId.get(item.questionId);
          const result =
            bank?.status === "annulled"
              ? "annulled"
              : item.selectedKey == null
                ? "blank"
                : bank?.answerKey && item.selectedKey === bank.answerKey
                  ? "correct"
                  : "incorrect";

          await tx.simulationQuestion.update({
            where: { id: item.id },
            data: { result },
          });
        }

        await tx.simulation.update({
          where: { id },
          data: { status: "completed", finishedAt: new Date() },
        });
      });
    }

    return this.buildResult(user.userId, id);
  }
}

@Module({
  controllers: [SimulationsController],
})
export class SimulationsModule {}
