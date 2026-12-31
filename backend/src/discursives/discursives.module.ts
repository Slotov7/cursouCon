import { BadRequestException, Body, Controller, Delete, Get, Module, NotFoundException, Param, Patch, Post, UseGuards } from "@nestjs/common";
import { IsIn, IsInt, IsNotEmpty, IsOptional, IsString, Max, MaxLength, Min } from "class-validator";
import { CurrentUser, type AuthJwtUser } from "../auth/current-user.decorator";
import { JwtAuthGuard } from "../auth/jwt-auth.guard";
import { assertSubjectOwnership } from "../common/validation";
import { PrismaService } from "../prisma/prisma.service";

function assertSafeMarkdown(value: string, label: string): string {
  const trimmed = value.trim();
  if (!trimmed) throw new BadRequestException(`${label} é obrigatório.`);
  // Allow \n, \r, \t for multi-paragraph discursive texts; reject other control chars
  if (/[\x00-\x08\x0B\x0C\x0E-\x1F\x7F]/.test(trimmed)) {
    throw new BadRequestException(`${label} contém caracteres de controle inválidos.`);
  }
  return trimmed;
}

class SaveDiscursiveDto {
  @IsString()
  @IsNotEmpty()
  @MaxLength(50000)
  statementMarkdown!: string;

  @IsOptional()
  @IsString()
  @MaxLength(50000)
  referenceMarkdown?: string | null;

  @IsOptional()
  @IsString()
  @MaxLength(50000)
  rubricMarkdown?: string | null;

  @IsOptional()
  @IsString()
  sourceName?: string | null;

  @IsOptional()
  @IsString()
  board?: string | null;

  @IsOptional()
  @IsString()
  organization?: string | null;

  @IsOptional()
  @IsString()
  role?: string | null;

  @IsOptional()
  @IsInt()
  examYear?: number | null;

  @IsOptional()
  @IsString()
  subjectId?: string | null;
}

class AnswerDiscursiveDto {
  @IsString()
  @IsNotEmpty()
  @MaxLength(50000)
  responseMarkdown!: string;

  @IsIn(["weak", "partial", "strong"])
  selfAssessment!: "weak" | "partial" | "strong";

  @IsInt()
  @Min(0)
  @Max(86400)
  elapsedSeconds!: number;
}

function serializeDiscursive(item: {
  id: string;
  statementMarkdown: string;
  referenceMarkdown: string | null;
  rubricMarkdown: string | null;
  sourceName: string | null;
  board: string | null;
  organization: string | null;
  role: string | null;
  examYear: number | null;
  subjectId: string | null;
  subject?: { name: string } | null;
  attempts?: Array<{
    id: string;
    responseMarkdown: string;
    selfAssessment: string;
    elapsedSeconds: number;
    answeredAt: Date;
  }>;
  _count?: { attempts: number };
}) {
  const latest = item.attempts?.[0] ?? null;
  return {
    id: item.id,
    statementMarkdown: item.statementMarkdown,
    referenceMarkdown: item.referenceMarkdown,
    rubricMarkdown: item.rubricMarkdown,
    sourceName: item.sourceName,
    board: item.board,
    organization: item.organization,
    role: item.role,
    examYear: item.examYear,
    subjectId: item.subjectId,
    subjectName: item.subject?.name ?? null,
    attemptsCount: item._count?.attempts ?? item.attempts?.length ?? 0,
    latestAttempt: latest
      ? {
          id: latest.id,
          responseMarkdown: latest.responseMarkdown,
          selfAssessment: latest.selfAssessment,
          elapsedSeconds: latest.elapsedSeconds,
          answeredAt: latest.answeredAt.toISOString(),
        }
      : null,
  };
}

@Controller("discursives")
@UseGuards(JwtAuthGuard)
export class DiscursivesController {
  constructor(private readonly prisma: PrismaService) {}

  @Get()
  async list(@CurrentUser() user: AuthJwtUser) {
    const items = await this.prisma.discursiveQuestion.findMany({
      where: { userId: user.userId },
      include: {
        subject: true,
        attempts: { orderBy: { answeredAt: "desc" }, take: 1 },
        _count: { select: { attempts: true } },
      },
      orderBy: { updatedAt: "desc" },
    });
    return items.map(serializeDiscursive);
  }

  @Post()
  async create(@CurrentUser() user: AuthJwtUser, @Body() dto: SaveDiscursiveDto) {
    if (dto.subjectId) {
      await assertSubjectOwnership(this.prisma, user.userId, dto.subjectId);
    }
    const created = await this.prisma.discursiveQuestion.create({
      data: {
        userId: user.userId,
        subjectId: dto.subjectId || null,
        statementMarkdown: assertSafeMarkdown(dto.statementMarkdown, "O enunciado"),
        referenceMarkdown: dto.referenceMarkdown?.trim() ? assertSafeMarkdown(dto.referenceMarkdown, "A referência") : null,
        rubricMarkdown: dto.rubricMarkdown?.trim() ? assertSafeMarkdown(dto.rubricMarkdown, "A rubrica") : null,
        sourceName: dto.sourceName?.trim() || null,
        board: dto.board?.trim() || null,
        organization: dto.organization?.trim() || null,
        role: dto.role?.trim() || null,
        examYear: dto.examYear ?? null,
      },
      include: { subject: true },
    });
    return serializeDiscursive({ ...created, attempts: [], _count: { attempts: 0 } });
  }

  @Patch(":id")
  async update(
    @CurrentUser() user: AuthJwtUser,
    @Param("id") id: string,
    @Body() dto: SaveDiscursiveDto,
  ) {
    const existing = await this.prisma.discursiveQuestion.findFirst({
      where: { id, userId: user.userId },
    });
    if (!existing) throw new NotFoundException("Questão discursiva não encontrada.");
    if (dto.subjectId) {
      await assertSubjectOwnership(this.prisma, user.userId, dto.subjectId);
    }
    const updated = await this.prisma.discursiveQuestion.update({
      where: { id },
      data: {
        subjectId: dto.subjectId || null,
        statementMarkdown: assertSafeMarkdown(dto.statementMarkdown, "O enunciado"),
        referenceMarkdown: dto.referenceMarkdown?.trim() ? assertSafeMarkdown(dto.referenceMarkdown, "A referência") : null,
        rubricMarkdown: dto.rubricMarkdown?.trim() ? assertSafeMarkdown(dto.rubricMarkdown, "A rubrica") : null,
        sourceName: dto.sourceName?.trim() || null,
        board: dto.board?.trim() || null,
        organization: dto.organization?.trim() || null,
        role: dto.role?.trim() || null,
        examYear: dto.examYear ?? null,
      },
      include: {
        subject: true,
        attempts: { orderBy: { answeredAt: "desc" }, take: 1 },
        _count: { select: { attempts: true } },
      },
    });
    return serializeDiscursive(updated);
  }

  @Delete(":id")
  async remove(@CurrentUser() user: AuthJwtUser, @Param("id") id: string) {
    const existing = await this.prisma.discursiveQuestion.findFirst({
      where: { id, userId: user.userId },
    });
    if (!existing) throw new NotFoundException("Questão discursiva não encontrada.");
    await this.prisma.discursiveQuestion.delete({ where: { id } });
    return { deleted: true };
  }

  @Post(":id/answer")
  async answer(
    @CurrentUser() user: AuthJwtUser,
    @Param("id") id: string,
    @Body() dto: AnswerDiscursiveDto,
  ) {
    const existing = await this.prisma.discursiveQuestion.findFirst({
      where: { id, userId: user.userId },
    });
    if (!existing) throw new NotFoundException("Questão discursiva não encontrada.");
    const attempt = await this.prisma.discursiveAttempt.create({
      data: {
        questionId: id,
        responseMarkdown: assertSafeMarkdown(dto.responseMarkdown, "A resposta"),
        selfAssessment: dto.selfAssessment,
        elapsedSeconds: dto.elapsedSeconds,
      },
    });
    const refreshed = await this.prisma.discursiveQuestion.findFirst({
      where: { id, userId: user.userId },
      include: {
        subject: true,
        attempts: { orderBy: { answeredAt: "desc" }, take: 1 },
        _count: { select: { attempts: true } },
      },
    });
    return {
      question: refreshed ? serializeDiscursive(refreshed) : null,
      attempt: {
        id: attempt.id,
        responseMarkdown: attempt.responseMarkdown,
        selfAssessment: attempt.selfAssessment,
        elapsedSeconds: attempt.elapsedSeconds,
        answeredAt: attempt.answeredAt.toISOString(),
      },
    };
  }
}

@Module({
  controllers: [DiscursivesController],
})
export class DiscursivesModule {}
