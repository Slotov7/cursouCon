import {
  BadRequestException,
  Body,
  Controller,
  Delete,
  Get,
  Module,
  NotFoundException,
  Param,
  Patch,
  Post,
  Put,
  UseGuards,
} from "@nestjs/common";
import { Type } from "class-transformer";
import { IsArray, IsBoolean, IsIn, IsInt, IsNotEmpty, IsNumber, IsOptional, IsString, Max, MaxLength, Min, ValidateNested } from "class-validator";
import { Prisma } from "@prisma/client";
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

const DEFAULT_AVAILABILITY = [
  { weekday: 0, availableMinutes: 0, isRest: true },
  { weekday: 1, availableMinutes: 60, isRest: false },
  { weekday: 2, availableMinutes: 60, isRest: false },
  { weekday: 3, availableMinutes: 60, isRest: false },
  { weekday: 4, availableMinutes: 60, isRest: false },
  { weekday: 5, availableMinutes: 60, isRest: false },
  { weekday: 6, availableMinutes: 0, isRest: true },
];

class CreatePreparationDto {
  @IsString()
  @IsNotEmpty()
  @MaxLength(160)
  name!: string;

  @IsOptional()
  @IsString()
  organization?: string | null;

  @IsOptional()
  @IsString()
  role?: string | null;

  @IsOptional()
  @IsString()
  board?: string | null;

  @IsOptional()
  @IsString()
  examDate?: string | null;

  @IsOptional()
  @IsBoolean()
  makePrimary?: boolean;

  @IsOptional()
  @IsString()
  referenceMaterialId?: string | null;

  @IsOptional()
  @IsIn(["reference", "current"])
  referenceDocumentStatus?: "reference" | "current";
}

class SaveExamConfigDto {
  @IsOptional()
  @IsString()
  referenceMaterialId?: string | null;

  @IsOptional()
  @IsIn(["reference", "current"])
  referenceDocumentStatus?: "reference" | "current";

  @IsOptional()
  @IsString()
  examRulesMarkdown?: string | null;

  @IsOptional()
  @IsArray()
  subjectWeights?: Array<{ subjectId: string; examWeight: number | null }>;
}

class CreateSubjectDto {
  @IsString()
  @IsNotEmpty()
  preparationId!: string;

  @IsString()
  @IsNotEmpty()
  @MaxLength(160)
  name!: string;

  @IsOptional()
  @IsString()
  parentId?: string | null;
}

class UpdateSubjectDto {
  @IsOptional()
  @IsString()
  @MaxLength(160)
  name?: string;

  @IsOptional()
  @IsString()
  parentId?: string | null;

  @IsOptional()
  @IsIn(["not_started", "in_progress", "theory_completed"])
  studyStatus?: "not_started" | "in_progress" | "theory_completed";

  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(5)
  priority?: number;

  @IsOptional()
  @IsNumber()
  examWeight?: number | null;

  @IsOptional()
  @IsBoolean()
  reviewDone?: boolean;

  @IsOptional()
  @IsBoolean()
  questionsDone?: boolean;
}

class MoveSubjectDto {
  @IsIn(["up", "down"])
  direction!: "up" | "down";
}

class ReuseSubjectDto {
  @IsString()
  @IsNotEmpty()
  sourceSubjectId!: string;

  @IsString()
  @IsNotEmpty()
  targetPreparationId!: string;

  @IsOptional()
  @IsString()
  targetParentId?: string | null;
}

class SavePlanningDto {
  @IsArray()
  availability!: Array<{ weekday: number; availableMinutes: number; isRest: boolean }>;

  @IsArray()
  subjectPriorities!: Array<{ subjectId: string; priority: number }>;

  @IsInt()
  @Min(0)
  @Max(80)
  reviewReservePercent!: number;

  @IsOptional()
  @IsArray()
  cycleSlots?: Array<{ subjectId: string; plannedMinutes: number }>;
}

function serializePreparation(prep: {
  id: string;
  name: string;
  organization: string | null;
  role: string | null;
  board: string | null;
  examDate: string | null;
  isPrimary: boolean;
  referenceMaterialId: string | null;
  referenceDocumentStatus: string;
  examRulesMarkdown: string | null;
}) {
  return {
    id: prep.id,
    name: prep.name,
    organization: prep.organization,
    role: prep.role,
    board: prep.board,
    examDate: prep.examDate,
    isPrimary: prep.isPrimary,
    referenceMaterialId: prep.referenceMaterialId ?? null,
    referenceDocumentStatus: prep.referenceDocumentStatus === "current" ? "current" : "reference",
    examRulesMarkdown: prep.examRulesMarkdown,
  };
}

function serializeSubject(subject: {
  id: string;
  preparationId: string;
  parentId: string | null;
  name: string;
  position: number;
  priority: number;
  studyStatus: string;
  examWeight: number | null;
  reviewDone: boolean;
  questionsDone: boolean;
}) {
  return {
    id: subject.id,
    preparationId: subject.preparationId,
    parentId: subject.parentId,
    name: subject.name,
    position: subject.position,
    priority: subject.priority,
    studyStatus: subject.studyStatus,
    examWeight: subject.examWeight,
    reviewDone: subject.reviewDone,
    questionsDone: subject.questionsDone,
  };
}

@Controller("study-plans")
@UseGuards(JwtAuthGuard)
export class StudyPlansController {
  constructor(private readonly prisma: PrismaService) {}

  private async buildPlanningResponse(userId: string, preparationId: string) {
    const prep = await assertPreparationOwnership(this.prisma, userId, preparationId);
    const subjects = await this.prisma.subject.findMany({
      where: { userId, preparationId: prep.id, archivedAt: null },
      orderBy: [{ position: "asc" }, { name: "asc" }],
    });
    const availability = Array.isArray(prep.availabilityJson) && prep.availabilityJson.length === 7
      ? (prep.availabilityJson as Array<{ weekday: number; availableMinutes: number; isRest: boolean }>)
      : DEFAULT_AVAILABILITY;
    const weeklyMinutes = availability.reduce((sum, d) => sum + (d.isRest ? 0 : d.availableMinutes), 0);
    const weeklyStudyMinutes = Math.floor((weeklyMinutes * (100 - prep.reviewReservePercent)) / 100);
    const subjectById = new Map(subjects.map((s) => [s.id, s]));

    let cycleSlots: Array<{
      position: number;
      subjectId: string;
      subjectName: string;
      priority: number;
      plannedMinutes: number;
    }> = [];

    if (Array.isArray(prep.cycleSlotsJson) && prep.cycleSlotsJson.length > 0) {
      cycleSlots = (prep.cycleSlotsJson as Array<{ subjectId: string; plannedMinutes: number }>)
        .filter((slot) => subjectById.has(slot.subjectId))
        .map((slot, index) => {
          const subj = subjectById.get(slot.subjectId)!;
          return {
            position: index,
            subjectId: subj.id,
            subjectName: subj.name,
            priority: subj.priority,
            plannedMinutes: Math.max(15, slot.plannedMinutes || 45),
          };
        });
    } else if (subjects.length > 0 && weeklyStudyMinutes >= 30) {
      const weights = subjects.map((s) => Math.max(1, 6 - s.priority));
      const totalWeight = weights.reduce((a, b) => a + b, 0);
      cycleSlots = subjects.map((subj, idx) => ({
        position: idx,
        subjectId: subj.id,
        subjectName: subj.name,
        priority: subj.priority,
        plannedMinutes: Math.max(30, Math.round(((weeklyStudyMinutes * weights[idx]) / totalWeight) / 15) * 15),
      }));
    }

    const cyclePosition = cycleSlots.length > 0 ? prep.cyclePosition % cycleSlots.length : 0;
    return {
      preparationId: prep.id,
      availability,
      subjectPriorities: subjects.map((subj) => ({
        subjectId: subj.id,
        priority: subj.priority,
      })),
      reviewReservePercent: prep.reviewReservePercent,
      weeklyAvailableMinutes: weeklyMinutes,
      weeklyStudyMinutes,
      cyclePosition,
      cycleStep: cyclePosition + 1,
      cycleSlots,
      warning: null,
      updatedAt: prep.updatedAt.toISOString(),
    };
  }

  @Get()
  async getPlan(@CurrentUser() user: AuthJwtUser) {
    const [preparations, subjects] = await Promise.all([
      this.prisma.preparation.findMany({
        where: { userId: user.userId },
        orderBy: [{ isPrimary: "desc" }, { createdAt: "asc" }],
      }),
      this.prisma.subject.findMany({
        where: { userId: user.userId, archivedAt: null },
        orderBy: [{ position: "asc" }, { name: "asc" }],
      }),
    ]);

    const subjectCoverage = preparations.map((prep) => {
      const prepSubjects = subjects.filter((s) => s.preparationId === prep.id);
      const completedSubjects = prepSubjects.filter((s) => s.studyStatus === "theory_completed").length;
      const startedSubjects = prepSubjects.filter((s) => s.studyStatus !== "not_started").length;
      return {
        preparationId: prep.id,
        totalSubjects: prepSubjects.length,
        startedSubjects,
        completedSubjects,
      };
    });

    return {
      preparations: preparations.map(serializePreparation),
      subjects: subjects.map(serializeSubject),
      subjectCoverage,
    };
  }

  @Post("preparations")
  async createPreparation(@CurrentUser() user: AuthJwtUser, @Body() dto: CreatePreparationDto) {
    const name = assertNonEmptyTrimmed(dto.name, "O nome da preparação");
    const examDate = dto.examDate?.trim() ? assertValidIsoDate(dto.examDate, "A data da prova") : null;
    if (dto.referenceMaterialId) {
      await assertMaterialOwnership(this.prisma, user.userId, dto.referenceMaterialId);
    }
    const created = await this.prisma.$transaction(async (tx) => {
      if (dto.makePrimary) {
        await tx.preparation.updateMany({
          where: { userId: user.userId },
          data: { isPrimary: false },
        });
      }
      return tx.preparation.create({
        data: {
          userId: user.userId,
          name,
          organization: dto.organization?.trim() || null,
          role: dto.role?.trim() || null,
          board: dto.board?.trim() || null,
          examDate,
          isPrimary: dto.makePrimary ?? false,
          referenceMaterialId: dto.referenceMaterialId || null,
          referenceDocumentStatus: dto.referenceDocumentStatus ?? "reference",
        },
      });
    });
    return serializePreparation(created);
  }

  @Patch("preparations/:id/primary")
  async setPrimaryPreparation(@CurrentUser() user: AuthJwtUser, @Param("id") id: string) {
    await assertPreparationOwnership(this.prisma, user.userId, id);
    const updated = await this.prisma.$transaction(async (tx) => {
      await tx.preparation.updateMany({
        where: { userId: user.userId },
        data: { isPrimary: false },
      });
      return tx.preparation.update({
        where: { id },
        data: { isPrimary: true },
      });
    });
    return serializePreparation(updated);
  }

  @Patch("preparations/:id/exam-config")
  async saveExamConfig(
    @CurrentUser() user: AuthJwtUser,
    @Param("id") id: string,
    @Body() dto: SaveExamConfigDto,
  ) {
    await assertPreparationOwnership(this.prisma, user.userId, id);
    if (dto.referenceMaterialId) {
      await assertMaterialOwnership(this.prisma, user.userId, dto.referenceMaterialId);
    }

    const updated = await this.prisma.$transaction(async (tx) => {
      const prep = await tx.preparation.update({
        where: { id },
        data: {
          ...(dto.referenceMaterialId !== undefined ? { referenceMaterialId: dto.referenceMaterialId || null } : {}),
          ...(dto.referenceDocumentStatus !== undefined
            ? { referenceDocumentStatus: dto.referenceDocumentStatus }
            : {}),
          ...(dto.examRulesMarkdown !== undefined
            ? { examRulesMarkdown: dto.examRulesMarkdown?.trim() || null }
            : {}),
        },
      });
      if (dto.subjectWeights?.length) {
        for (const item of dto.subjectWeights) {
          await tx.subject.updateMany({
            where: { id: item.subjectId, userId: user.userId, preparationId: id },
            data: { examWeight: item.examWeight },
          });
        }
      }
      return prep;
    });
    return serializePreparation(updated);
  }

  @Get("preparations/:id/planning")
  getPlanning(@CurrentUser() user: AuthJwtUser, @Param("id") id: string) {
    return this.buildPlanningResponse(user.userId, id);
  }

  @Put("preparations/:id/planning")
  async savePlanning(
    @CurrentUser() user: AuthJwtUser,
    @Param("id") id: string,
    @Body() dto: SavePlanningDto,
  ) {
    await assertPreparationOwnership(this.prisma, user.userId, id);

    await this.prisma.$transaction(async (tx) => {
      for (const item of dto.subjectPriorities) {
        await tx.subject.updateMany({
          where: { id: item.subjectId, userId: user.userId, preparationId: id },
          data: { priority: Math.min(5, Math.max(1, Math.round(item.priority))) },
        });
      }
      await tx.preparation.update({
        where: { id },
        data: {
          availabilityJson: dto.availability as unknown as Prisma.InputJsonValue,
          reviewReservePercent: dto.reviewReservePercent,
          cycleSlotsJson: dto.cycleSlots
            ? (dto.cycleSlots as unknown as Prisma.InputJsonValue)
            : Prisma.JsonNull,
        },
      });
    });

    return this.buildPlanningResponse(user.userId, id);
  }

  @Post("preparations/:id/cycle/advance")
  async advanceCycle(@CurrentUser() user: AuthJwtUser, @Param("id") id: string) {
    await assertPreparationOwnership(this.prisma, user.userId, id);
    await this.prisma.preparation.update({
      where: { id },
      data: { cyclePosition: { increment: 1 } },
    });
    return this.buildPlanningResponse(user.userId, id);
  }

  @Post("subjects")
  async createSubject(@CurrentUser() user: AuthJwtUser, @Body() dto: CreateSubjectDto) {
    const name = assertNonEmptyTrimmed(dto.name, "O nome do assunto");
    const prep = await assertPreparationOwnership(this.prisma, user.userId, dto.preparationId);
    if (dto.parentId) {
      await assertSubjectOwnership(this.prisma, user.userId, dto.parentId, prep.id);
    }
    const count = await this.prisma.subject.count({
      where: { userId: user.userId, preparationId: prep.id, archivedAt: null },
    });
    const created = await this.prisma.subject.create({
      data: {
        userId: user.userId,
        preparationId: prep.id,
        parentId: dto.parentId || null,
        name,
        position: count,
      },
    });
    return serializeSubject(created);
  }

  @Patch("subjects/:id")
  async updateSubject(
    @CurrentUser() user: AuthJwtUser,
    @Param("id") id: string,
    @Body() dto: UpdateSubjectDto,
  ) {
    const existing = await this.prisma.subject.findFirst({
      where: { id, userId: user.userId, archivedAt: null },
    });
    if (!existing) throw new NotFoundException("Assunto não encontrado.");

    if (dto.parentId) {
      if (dto.parentId === id) {
        throw new BadRequestException("Um assunto não pode ser pai de si mesmo.");
      }
      await assertSubjectOwnership(this.prisma, user.userId, dto.parentId, existing.preparationId);
      // Detect cycles up the ancestor chain
      let cursor: string | null = dto.parentId;
      const visited = new Set<string>([id]);
      while (cursor) {
        if (visited.has(cursor)) {
          throw new BadRequestException("A hierarquia selecionada gera um ciclo entre assuntos.");
        }
        visited.add(cursor);
        const parentRow: { parentId: string | null } | null = await this.prisma.subject.findFirst({
          where: { id: cursor, userId: user.userId },
          select: { parentId: true },
        });
        cursor = parentRow?.parentId ?? null;
      }
    }

    const updated = await this.prisma.subject.update({
      where: { id },
      data: {
        ...(dto.name !== undefined ? { name: assertNonEmptyTrimmed(dto.name, "O nome do assunto") } : {}),
        ...(dto.parentId !== undefined ? { parentId: dto.parentId || null } : {}),
        ...(dto.studyStatus !== undefined ? { studyStatus: dto.studyStatus } : {}),
        ...(dto.priority !== undefined ? { priority: dto.priority } : {}),
        ...(dto.examWeight !== undefined ? { examWeight: dto.examWeight } : {}),
        ...(dto.reviewDone !== undefined ? { reviewDone: dto.reviewDone } : {}),
        ...(dto.questionsDone !== undefined ? { questionsDone: dto.questionsDone } : {}),
      },
    });
    return serializeSubject(updated);
  }

  @Post("subjects/:id/move")
  async moveSubject(
    @CurrentUser() user: AuthJwtUser,
    @Param("id") id: string,
    @Body() dto: MoveSubjectDto,
  ) {
    const existing = await this.prisma.subject.findFirst({
      where: { id, userId: user.userId, archivedAt: null },
    });
    if (!existing) throw new NotFoundException("Assunto não encontrado.");

    const siblings = await this.prisma.subject.findMany({
      where: {
        userId: user.userId,
        preparationId: existing.preparationId,
        parentId: existing.parentId,
        archivedAt: null,
      },
      orderBy: [{ position: "asc" }, { name: "asc" }],
    });
    const idx = siblings.findIndex((s) => s.id === id);
    const swapIdx = dto.direction === "up" ? idx - 1 : idx + 1;
    if (idx < 0 || swapIdx < 0 || swapIdx >= siblings.length) {
      return serializeSubject(existing);
    }
    const ordered = [...siblings];
    [ordered[idx], ordered[swapIdx]] = [ordered[swapIdx], ordered[idx]];

    await this.prisma.$transaction(
      ordered.map((item, position) =>
        this.prisma.subject.update({ where: { id: item.id }, data: { position } }),
      ),
    );
    const refreshed = await this.prisma.subject.findFirst({ where: { id, userId: user.userId } });
    return serializeSubject(refreshed ?? existing);
  }

  @Post("subjects/reuse")
  async reuseSubject(@CurrentUser() user: AuthJwtUser, @Body() dto: ReuseSubjectDto) {
    const source = await assertSubjectOwnership(this.prisma, user.userId, dto.sourceSubjectId);
    const targetPrep = await assertPreparationOwnership(this.prisma, user.userId, dto.targetPreparationId);
    let targetParentId: string | null = null;
    if (dto.targetParentId) {
      const targetParent = await assertSubjectOwnership(this.prisma, user.userId, dto.targetParentId);
      if (targetParent.preparationId !== targetPrep.id) {
        throw new BadRequestException("O assunto pai deve pertencer à preparação de destino.");
      }
      targetParentId = targetParent.id;
    }
    const count = await this.prisma.subject.count({
      where: { userId: user.userId, preparationId: targetPrep.id, archivedAt: null },
    });
    const result = await this.prisma.$transaction(async (tx) => {
      const created = await tx.subject.create({
        data: {
          userId: user.userId,
          preparationId: targetPrep.id,
          parentId: targetParentId,
          name: source.name,
          priority: source.priority,
          position: count,
        },
      });
      const questions = await tx.question.findMany({
        where: {
          userId: user.userId,
          OR: [{ subjectId: source.id }, { subjectIds: { has: source.id } }],
        },
        select: { id: true, subjectIds: true },
      });
      await Promise.all(
        questions.map((question) =>
          tx.question.update({
            where: { id: question.id },
            data: { subjectIds: [...new Set([...question.subjectIds, created.id])] },
          }),
        ),
      );
      const materials = await tx.material.findMany({
        where: { userId: user.userId, subjectIds: { has: source.id } },
        select: { id: true, subjectIds: true },
      });
      await Promise.all(
        materials.map((material) =>
          tx.material.update({
            where: { id: material.id },
            data: { subjectIds: [...new Set([...material.subjectIds, created.id])] },
          }),
        ),
      );
      return { subject: created, linkedQuestionCount: questions.length, linkedMaterialCount: materials.length };
    });
    return {
      subject: serializeSubject(result.subject),
      linkedQuestionCount: result.linkedQuestionCount,
      linkedMaterialCount: result.linkedMaterialCount,
    };
  }

  @Delete("subjects/:id")
  async archiveSubject(@CurrentUser() user: AuthJwtUser, @Param("id") id: string) {
    const existing = await this.prisma.subject.findFirst({
      where: { id, userId: user.userId, archivedAt: null },
    });
    if (!existing) throw new NotFoundException("Assunto não encontrado.");
    await this.prisma.subject.update({
      where: { id },
      data: { archivedAt: new Date() },
    });
    return { archived: true };
  }
}

@Module({
  controllers: [StudyPlansController],
})
export class StudyPlansModule {}
