import {
  BadRequestException,
  Body,
  ConflictException,
  Controller,
  Get,
  Module,
  NotFoundException,
  Param,
  Patch,
  Post,
  Query,
  UseGuards,
} from "@nestjs/common";
import { IsBoolean, IsIn, IsInt, IsNotEmpty, IsOptional, IsString, Max, Min } from "class-validator";
import { CurrentUser, type AuthJwtUser } from "../auth/current-user.decorator";
import { JwtAuthGuard } from "../auth/jwt-auth.guard";
import {
  assertMaterialOwnership,
  assertNonEmptyTrimmed,
  assertPreparationOwnership,
  assertSubjectOwnership,
  assertValidIsoDate,
} from "../common/validation";
import { PrismaService } from "../prisma/prisma.service";
import { Prisma } from "@prisma/client";

class CreateTaskDto {
  @IsString()
  @IsNotEmpty()
  preparationId!: string;

  @IsOptional()
  @IsString()
  subjectId?: string | null;

  @IsOptional()
  @IsString()
  materialId?: string | null;

  @IsString()
  @IsNotEmpty()
  title!: string;

  @IsOptional()
  @IsString()
  objective?: string | null;

  @IsString()
  @IsNotEmpty()
  scheduledFor!: string;

  @IsInt()
  @Min(5)
  @Max(1440)
  plannedMinutes!: number;
}

class RescheduleTaskDto {
  @IsString()
  @IsNotEmpty()
  scheduledFor!: string;

  @IsOptional()
  @IsInt()
  @Min(5)
  @Max(1440)
  plannedMinutes?: number;
}

class FinishSessionDto {
  @IsOptional()
  @IsInt()
  @Min(0)
  @Max(86400)
  effectiveSeconds?: number;

  @IsOptional()
  @IsInt()
  @Min(0)
  @Max(86400)
  pausedSeconds?: number;

  @IsOptional()
  @IsIn(["completed", "partial"])
  taskStatus?: "completed" | "partial";

  @IsOptional()
  @IsIn(["completed", "partial"])
  outcome?: "completed" | "partial";

  @IsOptional()
  @IsString()
  difficulty?: string | null;

  @IsOptional()
  @IsString()
  category?: string | null;

  @IsOptional()
  @IsString()
  stopPoint?: string | null;

  @IsOptional()
  @IsString()
  summaryMarkdown?: string | null;

  @IsOptional()
  @IsString()
  nextSteps?: string | null;

  @IsOptional()
  @IsString()
  reviewOn?: string | null;

  @IsOptional()
  @IsBoolean()
  autoScheduleReviews?: boolean;

  @IsOptional()
  @IsInt()
  @Min(0)
  @Max(5000)
  pagesRead?: number | null;

  @IsOptional()
  @IsInt()
  @Min(0)
  @Max(200)
  videoLessonsCount?: number | null;
}

class CreateManualStudyDto {
  @IsString()
  @IsNotEmpty()
  preparationId!: string;

  @IsOptional()
  @IsString()
  subjectId?: string | null;

  @IsString()
  @IsNotEmpty()
  title!: string;

  @IsString()
  @IsNotEmpty()
  studiedOn!: string;

  @IsInt()
  @Min(60)
  @Max(86400)
  effectiveSeconds!: number;

  @IsOptional()
  @IsString()
  summaryMarkdown?: string | null;

  @IsOptional()
  @IsString()
  difficulty?: string | null;

  @IsOptional()
  @IsString()
  nextSteps?: string | null;
}

class CorrectDurationDto {
  @IsInt()
  @Min(60)
  @Max(86400)
  effectiveSeconds!: number;

  @IsOptional()
  @IsString()
  reason?: string | null;
}

class AcceptCycleActionDto {
  @IsString()
  @IsNotEmpty()
  preparationId!: string;

  @IsInt()
  @Min(0)
  cyclePosition!: number;

  @IsInt()
  @Min(0)
  cycleStep!: number;

  @IsString()
  @IsNotEmpty()
  scheduledFor!: string;
}

class RescheduleReviewDto {
  @IsString()
  @IsNotEmpty()
  dueDate!: string;
}

class UpdateReflectionDto {
  @IsOptional()
  @IsString()
  summaryMarkdown?: string | null;

  @IsOptional()
  @IsString()
  difficulty?: string | null;

  @IsOptional()
  @IsString()
  nextSteps?: string | null;
}

function serializeTask(task: {
  id: string;
  preparationId: string;
  subjectId: string | null;
  subject?: { name: string } | null;
  materialId: string | null;
  material?: { originalName: string } | null;
  title: string;
  objective: string | null;
  scheduledFor: string;
  plannedMinutes: number;
  status: string;
}) {
  return {
    id: task.id,
    preparationId: task.preparationId,
    subjectId: task.subjectId,
    subjectName: task.subject?.name ?? null,
    materialId: task.materialId,
    materialName: task.material?.originalName ?? null,
    title: task.title,
    objective: task.objective,
    scheduledFor: task.scheduledFor,
    plannedMinutes: task.plannedMinutes,
    status: task.status,
  };
}

function serializeSession(session: {
  id: string;
  taskId: string;
  task?: { subjectId: string | null } | null;
  startedAt: Date;
  endedAt?: Date | null;
  activeStartedAt: Date | null;
  pausedStartedAt?: Date | null;
  effectiveSeconds: number;
  pausedSeconds: number;
  status: string;
  category: string | null;
  stopPoint: string | null;
  summaryMarkdown: string | null;
  difficulty: string | null;
  nextSteps: string | null;
}) {
  const isManual = Boolean(
    session.status === "completed" &&
      session.activeStartedAt === null &&
      session.endedAt &&
      session.endedAt.getTime() === session.startedAt.getTime() &&
      session.effectiveSeconds >= 60,
  );
  return {
    id: session.id,
    taskId: session.taskId,
    subjectId: session.task?.subjectId ?? null,
    startedAt: session.startedAt.toISOString(),
    activeStartedAt: session.activeStartedAt ? session.activeStartedAt.toISOString() : null,
    effectiveSeconds: session.effectiveSeconds,
    pausedSeconds:
      session.pausedSeconds +
      (session.status === "paused" && session.pausedStartedAt
        ? Math.max(0, Math.floor((Date.now() - session.pausedStartedAt.getTime()) / 1000))
        : 0),
    status: session.status,
    origin: isManual ? ("manual" as const) : ("timer" as const),
    category: session.category,
    stopPoint: session.stopPoint,
    summaryMarkdown: session.summaryMarkdown,
    difficulty: session.difficulty,
    nextSteps: session.nextSteps,
  };
}

function serializeReview(review: {
  id: string;
  subjectId: string;
  subject: { name: string };
  dueDate: string;
  stage: number;
  totalStages: number;
  completedAt: Date | null;
  createdAt: Date;
}) {
  return {
    id: review.id,
    subjectId: review.subjectId,
    subjectName: review.subject.name,
    sourceSessionId: "",
    dueDate: review.dueDate,
    stage: review.stage,
    totalStages: review.totalStages,
    status: review.completedAt ? ("completed" as const) : ("pending" as const),
    createdAt: review.createdAt.toISOString(),
    updatedAt: (review.completedAt ?? review.createdAt).toISOString(),
    completedAt: review.completedAt ? review.completedAt.toISOString() : null,
  };
}

@Controller("studies")
@UseGuards(JwtAuthGuard)
export class StudiesController {
  constructor(private readonly prisma: PrismaService) {}

  @Get("daily-plan")
  async getDailyPlan(@CurrentUser() user: AuthJwtUser, @Query("date") date?: string) {
    const targetDate = date ? assertValidIsoDate(date, "A data do plano") : new Date().toISOString().slice(0, 10);
    const completedSince = new Date(`${targetDate}T00:00:00Z`);
    completedSince.setUTCDate(completedSince.getUTCDate() - 1);

    const [tasks, activeSession, reviews, primaryPrep] = await Promise.all([
      this.prisma.studyTask.findMany({
        where: { userId: user.userId, scheduledFor: targetDate },
        include: { subject: true, material: true },
        orderBy: { createdAt: "asc" },
      }),
      this.prisma.studySession.findFirst({
        where: { userId: user.userId, status: { in: ["active", "paused", "interrupted"] } },
        include: { task: { include: { subject: true, material: true } } },
        orderBy: { startedAt: "desc" },
      }),
      this.prisma.studyReview.findMany({
        where: {
          userId: user.userId,
          OR: [{ completedAt: null }, { completedAt: { gte: completedSince } }],
        },
        include: { subject: true },
        orderBy: { dueDate: "asc" },
        take: 120,
      }),
      this.prisma.preparation.findFirst({
        where: { userId: user.userId, isPrimary: true },
      }),
    ]);

    let cycleSuggestion: {
      preparationId: string;
      cyclePosition: number;
      cycleStep: number;
      subjectId: string;
      subjectName: string;
      plannedMinutes: number;
    } | null = null;

    if (primaryPrep && Array.isArray(primaryPrep.cycleSlotsJson) && primaryPrep.cycleSlotsJson.length > 0) {
      const slots = primaryPrep.cycleSlotsJson as Array<{
        subjectId: string;
        subjectName?: string;
        plannedMinutes: number;
      }>;
      const pos = primaryPrep.cyclePosition % slots.length;
      const slot = slots[pos];
      if (slot?.subjectId) {
        const subject = await this.prisma.subject.findFirst({
          where: { id: slot.subjectId, userId: user.userId, archivedAt: null },
        });
        if (subject) {
          cycleSuggestion = {
            preparationId: primaryPrep.id,
            cyclePosition: pos,
            cycleStep: pos + 1,
            subjectId: subject.id,
            subjectName: subject.name,
            plannedMinutes: slot.plannedMinutes || 45,
          };
        }
      }
    }

    return {
      date: targetDate,
      tasks: tasks.map(serializeTask),
      activeSession: activeSession ? serializeSession(activeSession) : null,
      activeTask: activeSession?.task ? serializeTask(activeSession.task) : null,
      reviews: reviews.map(serializeReview),
      cycleSuggestion,
    };
  }

  @Post("tasks")
  async createTask(@CurrentUser() user: AuthJwtUser, @Body() dto: CreateTaskDto) {
    const title = assertNonEmptyTrimmed(dto.title, "O título da tarefa");
    const scheduledFor = assertValidIsoDate(dto.scheduledFor, "A data agendada");
    const prep = await assertPreparationOwnership(this.prisma, user.userId, dto.preparationId);
    if (dto.subjectId) {
      await assertSubjectOwnership(this.prisma, user.userId, dto.subjectId, prep.id);
    }
    if (dto.materialId) {
      await assertMaterialOwnership(this.prisma, user.userId, dto.materialId);
    }

    const created = await this.prisma.studyTask.create({
      data: {
        userId: user.userId,
        preparationId: prep.id,
        subjectId: dto.subjectId || null,
        materialId: dto.materialId || null,
        title,
        objective: dto.objective?.trim() || null,
        scheduledFor,
        plannedMinutes: dto.plannedMinutes,
      },
      include: { subject: true, material: true },
    });
    return serializeTask(created);
  }

  @Post("tasks/:taskId/skip")
  async skipTask(@CurrentUser() user: AuthJwtUser, @Param("taskId") taskId: string) {
    const task = await this.prisma.studyTask.findFirst({
      where: { id: taskId, userId: user.userId },
    });
    if (!task) throw new NotFoundException("Tarefa não encontrada.");
    const updated = await this.prisma.studyTask.update({
      where: { id: task.id },
      data: { status: "skipped" },
      include: { subject: true, material: true },
    });
    return serializeTask(updated);
  }

  @Patch("tasks/:taskId/reschedule")
  async rescheduleTask(
    @CurrentUser() user: AuthJwtUser,
    @Param("taskId") taskId: string,
    @Body() dto: RescheduleTaskDto,
  ) {
    const scheduledFor = assertValidIsoDate(dto.scheduledFor, "A nova data");
    const task = await this.prisma.studyTask.findFirst({
      where: { id: taskId, userId: user.userId },
    });
    if (!task) throw new NotFoundException("Tarefa não encontrada.");
    const updated = await this.prisma.studyTask.update({
      where: { id: task.id },
      data: {
        scheduledFor,
        status: "pending",
        ...(dto.plannedMinutes !== undefined ? { plannedMinutes: dto.plannedMinutes } : {}),
      },
      include: { subject: true, material: true },
    });
    return serializeTask(updated);
  }

  @Post("cycle/accept")
  async acceptCycleAction(@CurrentUser() user: AuthJwtUser, @Body() dto: AcceptCycleActionDto) {
    const scheduledFor = assertValidIsoDate(dto.scheduledFor, "A data agendada");
    const prep = await assertPreparationOwnership(this.prisma, user.userId, dto.preparationId);
    const slots = Array.isArray(prep.cycleSlotsJson)
      ? (prep.cycleSlotsJson as Array<{ subjectId: string; subjectName?: string; plannedMinutes: number }>)
      : [];
    if (slots.length === 0) {
      throw new BadRequestException("Esta preparação não possui ciclo configurado.");
    }
    const slot = slots[dto.cyclePosition % slots.length];
    if (!slot?.subjectId) {
      throw new BadRequestException("Posição do ciclo inválida.");
    }
    const subject = await assertSubjectOwnership(this.prisma, user.userId, slot.subjectId, prep.id);
    const nextCyclePosition = (dto.cyclePosition + 1) % slots.length;

    const task = await this.prisma.$transaction(async (tx) => {
      const created = await tx.studyTask.create({
        data: {
          userId: user.userId,
          preparationId: prep.id,
          subjectId: subject.id,
          title: `Ciclo: ${subject.name}`,
          scheduledFor,
          plannedMinutes: slot.plannedMinutes || 45,
        },
        include: { subject: true, material: true },
      });
      await tx.preparation.update({
        where: { id: prep.id },
        data: { cyclePosition: nextCyclePosition },
      });
      return created;
    });

    return {
      task: serializeTask(task),
      nextCyclePosition,
      nextCycleStep: nextCyclePosition + 1,
    };
  }

  @Post("manual")
  async createManualStudy(@CurrentUser() user: AuthJwtUser, @Body() dto: CreateManualStudyDto) {
    const title = assertNonEmptyTrimmed(dto.title, "O título do estudo");
    const studiedOn = assertValidIsoDate(dto.studiedOn, "A data do estudo");
    const prep = await assertPreparationOwnership(this.prisma, user.userId, dto.preparationId);
    if (dto.subjectId) {
      await assertSubjectOwnership(this.prisma, user.userId, dto.subjectId, prep.id);
    }
    const xpGranted = Math.max(10, Math.min(120, Math.round(dto.effectiveSeconds / 60)));
    const studiedAt = new Date(`${studiedOn}T12:00:00Z`);

    const session = await this.prisma.$transaction(async (tx) => {
      const task = await tx.studyTask.create({
        data: {
          userId: user.userId,
          preparationId: prep.id,
          subjectId: dto.subjectId || null,
          title,
          scheduledFor: studiedOn,
          plannedMinutes: Math.max(5, Math.round(dto.effectiveSeconds / 60)),
          status: "completed",
        },
      });
      return tx.studySession.create({
        data: {
          userId: user.userId,
          taskId: task.id,
          status: "completed",
          effectiveSeconds: dto.effectiveSeconds,
          startedAt: studiedAt,
          endedAt: studiedAt,
          summaryMarkdown: dto.summaryMarkdown?.trim() || null,
          difficulty: dto.difficulty ?? null,
          nextSteps: dto.nextSteps?.trim() || null,
          xpGranted,
        },
        include: { task: true },
      });
    });

    return {
      session: serializeSession(session),
      xpGranted,
    };
  }

  @Patch("sessions/:sessionId/duration")
  async correctDuration(
    @CurrentUser() user: AuthJwtUser,
    @Param("sessionId") sessionId: string,
    @Body() dto: CorrectDurationDto,
  ) {
    const session = await this.prisma.studySession.findFirst({
      where: { id: sessionId, userId: user.userId },
      include: { task: true },
    });
    if (!session) throw new NotFoundException("Sessão não encontrada.");
    if (session.status !== "completed") {
      throw new BadRequestException("Apenas sessões concluídas podem ter a duração corrigida.");
    }
    const previousEffectiveSeconds = session.effectiveSeconds;
    const previousXp = session.xpGranted;
    const correctedXp =
      dto.effectiveSeconds >= 60 ? Math.max(10, Math.min(120, Math.round(dto.effectiveSeconds / 60))) : 0;

    const updated = await this.prisma.studySession.update({
      where: { id: session.id },
      data: { effectiveSeconds: dto.effectiveSeconds, xpGranted: correctedXp },
      include: { task: true },
    });
    return {
      session: serializeSession(updated),
      previousEffectiveSeconds,
      previousXp,
      correctedXp,
      xpDelta: correctedXp - previousXp,
    };
  }

  @Post("tasks/:taskId/start")
  async startSession(@CurrentUser() user: AuthJwtUser, @Param("taskId") taskId: string) {
    const task = await this.prisma.studyTask.findFirst({
      where: { id: taskId, userId: user.userId },
    });
    if (!task) throw new NotFoundException("Tarefa não encontrada.");
    try {
      const result = await this.prisma.$transaction(async (tx) => {
        const existingActive = await tx.studySession.findFirst({
          where: { userId: user.userId, status: { in: ["active", "paused", "interrupted"] } },
          include: { task: true },
        });
        if (existingActive) {
          return existingActive.taskId === task.id
            ? existingActive
            : null;
        }
        const now = new Date();
        return tx.studySession.create({
          data: {
            userId: user.userId,
            taskId: task.id,
            status: "active",
            startedAt: now,
            activeStartedAt: now,
          },
          include: { task: true },
        });
      });
      if (!result) {
        throw new ConflictException("Já existe uma sessão em andamento. Finalize ou pause antes de iniciar outra.");
      }
      return serializeSession(result);
    } catch (error) {
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") {
        throw new ConflictException("Já existe uma sessão em andamento. Finalize ou pause antes de iniciar outra.");
      }
      throw error;
    }
  }

  @Post("sessions/:sessionId/pause")
  async pauseSession(@CurrentUser() user: AuthJwtUser, @Param("sessionId") sessionId: string) {
    const session = await this.prisma.studySession.findFirst({
      where: { id: sessionId, userId: user.userId },
      include: { task: true },
    });
    if (!session) throw new NotFoundException("Sessão não encontrada.");
    if (session.status !== "active") {
      return serializeSession(session);
    }

    const now = new Date();
    const deltaSeconds = session.activeStartedAt
      ? Math.max(0, Math.floor((now.getTime() - session.activeStartedAt.getTime()) / 1000))
      : 0;

    const transitioned = await this.prisma.studySession.updateMany({
      where: { id: session.id, userId: user.userId, status: "active" },
      data: {
        status: "paused",
        effectiveSeconds: session.effectiveSeconds + deltaSeconds,
        activeStartedAt: null,
        pausedStartedAt: now,
      },
    });
    if (transitioned.count === 0) {
      const latest = await this.prisma.studySession.findFirst({
        where: { id: session.id, userId: user.userId },
        include: { task: true },
      });
      if (latest) return serializeSession(latest);
    }
    const updated = await this.prisma.studySession.findFirst({
      where: { id: session.id, userId: user.userId },
      include: { task: true },
    });
    if (!updated) throw new NotFoundException("Sessão não encontrada.");
    return serializeSession(updated);
  }

  @Post("sessions/:sessionId/resume")
  async resumeSession(@CurrentUser() user: AuthJwtUser, @Param("sessionId") sessionId: string) {
    const session = await this.prisma.studySession.findFirst({
      where: { id: sessionId, userId: user.userId },
      include: { task: true },
    });
    if (!session) throw new NotFoundException("Sessão não encontrada.");
    if (session.status === "completed") {
      throw new BadRequestException("A sessão já foi concluída.");
    }
    // Idempotent: do not reset activeStartedAt on duplicate resume calls
    if (session.status === "active") {
      return serializeSession(session);
    }

    const now = new Date();
    const pausedDelta =
      session.status === "paused" && session.pausedStartedAt
        ? Math.max(0, Math.floor((now.getTime() - session.pausedStartedAt.getTime()) / 1000))
        : 0;
    const transitioned = await this.prisma.studySession.updateMany({
      where: {
        id: session.id,
        userId: user.userId,
        status: { in: ["paused", "interrupted"] },
      },
      data: {
        status: "active",
        activeStartedAt: now,
        pausedStartedAt: null,
        pausedSeconds: session.pausedSeconds + pausedDelta,
      },
    });
    if (transitioned.count === 0) {
      const latest = await this.prisma.studySession.findFirst({
        where: { id: session.id, userId: user.userId },
        include: { task: true },
      });
      if (latest) return serializeSession(latest);
      throw new NotFoundException("Sessão não encontrada.");
    }
    const updated = await this.prisma.studySession.findFirst({
      where: { id: session.id, userId: user.userId },
      include: { task: true },
    });
    if (!updated) throw new NotFoundException("Sessão não encontrada.");
    return serializeSession(updated);
  }

  @Post("sessions/:sessionId/heartbeat")
  async heartbeatSession(@CurrentUser() user: AuthJwtUser, @Param("sessionId") sessionId: string) {
    const session = await this.prisma.studySession.findFirst({
      where: { id: sessionId, userId: user.userId },
      include: { task: true },
    });
    if (!session) throw new NotFoundException("Sessão não encontrada.");
    return serializeSession(session);
  }

  @Patch("sessions/:sessionId/reflection")
  async updateReflection(
    @CurrentUser() user: AuthJwtUser,
    @Param("sessionId") sessionId: string,
    @Body() dto: UpdateReflectionDto,
  ) {
    const session = await this.prisma.studySession.findFirst({
      where: { id: sessionId, userId: user.userId },
      include: { task: true },
    });
    if (!session) throw new NotFoundException("Sessão não encontrada.");
    const updated = await this.prisma.studySession.update({
      where: { id: session.id },
      data: {
        summaryMarkdown: dto.summaryMarkdown?.trim() || null,
        difficulty: dto.difficulty ?? null,
        nextSteps: dto.nextSteps?.trim() || null,
      },
      include: { task: true },
    });
    return serializeSession(updated);
  }

  @Post("sessions/:sessionId/finish")
  async finishSession(
    @CurrentUser() user: AuthJwtUser,
    @Param("sessionId") sessionId: string,
    @Body() dto: FinishSessionDto,
  ) {
    const resolvedOutcome = dto.taskStatus ?? dto.outcome;
    if (!resolvedOutcome) {
      throw new BadRequestException("Informe o status da tarefa (completed ou partial).");
    }
    const reviewDate = dto.reviewOn ? assertValidIsoDate(dto.reviewOn, "A data de revisão") : null;

    const session = await this.prisma.studySession.findFirst({
      where: { id: sessionId, userId: user.userId },
      include: { task: { include: { subject: true } } },
    });
    if (!session) throw new NotFoundException("Sessão não encontrada.");

    if (session.status === "completed") {
      return {
        session: serializeSession(session),
        xpGranted: 0,
        review: null,
      };
    }

    const now = new Date();
    const runningDelta =
      session.status === "active" && session.activeStartedAt
        ? Math.max(0, Math.floor((now.getTime() - session.activeStartedAt.getTime()) / 1000))
        : 0;
    const computedEffectiveSeconds =
      dto.effectiveSeconds !== undefined
        ? dto.effectiveSeconds
        : session.effectiveSeconds + runningDelta;
    const pausedDelta =
      session.status === "paused" && session.pausedStartedAt
        ? Math.max(0, Math.floor((now.getTime() - session.pausedStartedAt.getTime()) / 1000))
        : 0;
    const computedPausedSeconds = Math.max(
      session.pausedSeconds + pausedDelta,
      dto.pausedSeconds ?? 0,
    );
    const xpGranted =
      computedEffectiveSeconds >= 60 ? Math.max(10, Math.min(120, Math.round(computedEffectiveSeconds / 60))) : 0;

    const result = await this.prisma.$transaction(async (tx) => {
      // Atomic idempotency guard: only one concurrent finish call transitions status -> completed
      const claim = await tx.studySession.updateMany({
        where: { id: session.id, userId: user.userId, status: { not: "completed" } },
        data: {
          status: "completed",
          effectiveSeconds: computedEffectiveSeconds,
          pausedSeconds: computedPausedSeconds,
          activeStartedAt: null,
          pausedStartedAt: null,
          category: dto.category?.trim() || null,
          stopPoint: dto.stopPoint?.trim() || null,
          pagesRead: dto.pagesRead ?? null,
          videoLessonsCount: dto.videoLessonsCount ?? null,
          summaryMarkdown: dto.summaryMarkdown?.trim() || null,
          difficulty: dto.difficulty ?? null,
          nextSteps: dto.nextSteps?.trim() || null,
          xpGranted,
          endedAt: now,
        },
      });

      const currentSession = await tx.studySession.findFirst({
        where: { id: session.id, userId: user.userId },
        include: { task: true },
      });

      if (claim.count === 0) {
        return {
          alreadyCompleted: true,
          updatedSession: currentSession ?? session,
          createdReview: null,
        };
      }

      await tx.studyTask.update({
        where: { id: session.taskId },
        data: { status: resolvedOutcome },
      });

      let createdReview = null;
      let createdReviewsCount = 0;
      if (reviewDate && session.task.subjectId) {
        createdReview = await tx.studyReview.create({
          data: {
            userId: user.userId,
            subjectId: session.task.subjectId,
            dueDate: reviewDate,
          },
          include: { subject: true },
        });
        createdReviewsCount = 1;
      } else if (dto.autoScheduleReviews && session.task.subjectId) {
        const pref = await tx.userPreference.findUnique({
          where: { userId: user.userId },
          select: { reviewIntervalsDays: true },
        });
        const intervals =
          pref?.reviewIntervalsDays && pref.reviewIntervalsDays.length > 0
            ? pref.reviewIntervalsDays
            : [1, 7, 30];
        const baseIso = now.toISOString().slice(0, 10);
        for (let idx = 0; idx < intervals.length; idx += 1) {
          const days = intervals[idx];
          const due = new Date(`${baseIso}T00:00:00Z`);
          due.setUTCDate(due.getUTCDate() + days);
          const created = await tx.studyReview.create({
            data: {
              userId: user.userId,
              subjectId: session.task.subjectId,
              dueDate: due.toISOString().slice(0, 10),
              stage: idx + 1,
              totalStages: intervals.length,
            },
            include: { subject: true },
          });
          if (idx === 0) createdReview = created;
          createdReviewsCount += 1;
        }
      }

      return {
        alreadyCompleted: false,
        updatedSession: currentSession ?? session,
        createdReview,
        createdReviewsCount,
      };
    });

    return {
      session: serializeSession(result.updatedSession),
      xpGranted: result.alreadyCompleted ? 0 : xpGranted,
      review: result.createdReview ? serializeReview(result.createdReview) : null,
      createdReviewsCount: result.alreadyCompleted ? 0 : (result.createdReviewsCount ?? 0),
    };
  }

  @Post("reviews/:reviewId/complete")
  async completeReview(@CurrentUser() user: AuthJwtUser, @Param("reviewId") reviewId: string) {
    const existing = await this.prisma.studyReview.findFirst({
      where: { id: reviewId, userId: user.userId },
      include: { subject: true },
    });
    if (!existing) throw new NotFoundException("Revisão não encontrada.");

    // Atomic guard prevents duplicate XP on concurrent completeReview calls
    const claim = await this.prisma.studyReview.updateMany({
      where: { id: existing.id, userId: user.userId, completedAt: null },
      data: { completedAt: new Date() },
    });
    const latest = await this.prisma.studyReview.findFirst({
      where: { id: existing.id, userId: user.userId },
      include: { subject: true },
    });
    return {
      review: serializeReview(latest ?? existing),
      xpGranted: claim.count === 1 ? 5 : 0,
    };
  }

  @Patch("reviews/:reviewId/reschedule")
  async rescheduleReview(
    @CurrentUser() user: AuthJwtUser,
    @Param("reviewId") reviewId: string,
    @Body() dto: RescheduleReviewDto,
  ) {
    const dueDate = assertValidIsoDate(dto.dueDate, "A nova data de revisão");
    const review = await this.prisma.studyReview.findFirst({
      where: { id: reviewId, userId: user.userId },
    });
    if (!review) throw new NotFoundException("Revisão não encontrada.");
    if (review.completedAt) {
      throw new BadRequestException("Revisões já concluídas não podem ser reagendadas.");
    }
    const updated = await this.prisma.studyReview.update({
      where: { id: review.id },
      data: { dueDate },
      include: { subject: true },
    });
    return serializeReview(updated);
  }
}

@Module({
  controllers: [StudiesController],
})
export class StudiesModule {}
