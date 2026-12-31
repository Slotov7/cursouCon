import {
  BadRequestException,
  Body,
  Controller,
  Get,
  Module,
  NotFoundException,
  Param,
  Patch,
  Post,
  Put,
  Query,
  UseGuards,
} from "@nestjs/common";
import { Type } from "class-transformer";
import {
  ArrayMaxSize,
  ArrayMinSize,
  IsArray,
  IsBoolean,
  IsIn,
  IsInt,
  IsNotEmpty,
  IsOptional,
  IsString,
  Max,
  MaxLength,
  Min,
  ValidateNested,
} from "class-validator";
import { Prisma } from "@prisma/client";
import { CurrentUser, type AuthJwtUser } from "../auth/current-user.decorator";
import { JwtAuthGuard } from "../auth/jwt-auth.guard";
import { assertNonEmptyTrimmed, assertSubjectOwnership, assertValidIsoDate } from "../common/validation";
import { PrismaService } from "../prisma/prisma.service";

class QuestionOptionDto {
  @IsString()
  @IsNotEmpty()
  key!: string;

  @IsString()
  @IsNotEmpty()
  text!: string;
}

export class CreateQuestionDto {
  @IsOptional()
  @IsString()
  supportTextMarkdown?: string | null;

  @IsString()
  @IsNotEmpty()
  statementMarkdown!: string;

  @IsIn(["multiple_choice", "true_false"])
  questionType!: "multiple_choice" | "true_false";

  @IsArray()
  @ArrayMinSize(2)
  @ValidateNested({ each: true })
  @Type(() => QuestionOptionDto)
  options!: QuestionOptionDto[];

  @IsOptional()
  @IsString()
  answerKey?: string | null;

  @IsOptional()
  @IsString()
  explanationMarkdown?: string | null;

  @IsOptional()
  @IsString()
  subjectId?: string | null;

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
}

class CreateQuestionsBatchDto {
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(200)
  @ValidateNested({ each: true })
  @Type(() => CreateQuestionDto)
  questions!: CreateQuestionDto[];
}

class ReviseQuestionDto {
  @IsOptional()
  @IsString()
  answerKey?: string | null;

  @IsOptional()
  @IsIn(["active", "answer_changed", "annulled", "outdated"])
  status?: "active" | "answer_changed" | "annulled" | "outdated";

  @IsOptional()
  @IsString()
  explanationMarkdown?: string | null;

  @IsOptional()
  @IsString()
  reason?: string | null;
}

class AnswerQuestionDto {
  @IsOptional()
  @IsString()
  selectedKey?: string | null;

  @IsIn(["certain", "doubt", "guess"])
  confidence!: "certain" | "doubt" | "guess";

  @IsInt()
  @Min(0)
  @Max(86400)
  elapsedSeconds!: number;
}

class CreateNotebookDto {
  @IsString()
  @IsNotEmpty()
  @MaxLength(120)
  name!: string;

  @IsOptional()
  @IsString()
  kind?: string;

  @IsOptional()
  filter?: unknown;
}

class SetNotebookEntryDto {
  @IsString()
  @IsNotEmpty()
  questionId!: string;

  @IsBoolean()
  included!: boolean;

  @IsOptional()
  @IsString()
  reason?: string | null;

  @IsOptional()
  @IsString()
  observation?: string | null;
}

function validateOptionsAndKey(
  options: unknown,
  answerKey?: string | null,
): Array<{ key: string; text: string }> {
  if (!Array.isArray(options) || options.length < 2) {
    throw new BadRequestException("A questão precisa ter ao menos 2 alternativas.");
  }
  const normalized = options.map((item, idx) => {
    if (
      typeof item !== "object" ||
      item === null ||
      typeof (item as { key?: unknown }).key !== "string" ||
      typeof (item as { text?: unknown }).text !== "string"
    ) {
      throw new BadRequestException(`Alternativa ${idx + 1} inválida.`);
    }
    const key = (item as { key: string }).key.trim();
    const text = (item as { text: string }).text.trim();
    if (!key || !text) {
      throw new BadRequestException(`Alternativa ${idx + 1} deve ter letra e texto.`);
    }
    return { key, text };
  });

  if (answerKey !== undefined && answerKey !== null && answerKey.trim() !== "") {
    const trimmedKey = answerKey.trim();
    if (!normalized.some((opt) => opt.key === trimmedKey)) {
      throw new BadRequestException(`Gabarito '${trimmedKey}' não corresponde a nenhuma alternativa.`);
    }
  }
  return normalized;
}

function serializeQuestion(q: {
  id: string;
  subjectId: string | null;
  subject?: { name: string } | null;
  questionType: string;
  supportTextMarkdown?: string | null;
  statementMarkdown: string;
  optionsJson: Prisma.JsonValue;
  answerKey: string | null;
  explanationMarkdown: string | null;
  board: string | null;
  organization: string | null;
  role: string | null;
  examYear: number | null;
  status: string;
  createdAt: Date;
  updatedAt: Date;
  attempts?: Array<{ result: string; answeredAt: Date }>;
}) {
  const options = Array.isArray(q.optionsJson)
    ? (q.optionsJson as Array<{ key: string; text: string }>)
    : [];
  const sortedAttempts = [...(q.attempts ?? [])].sort(
    (a, b) => a.answeredAt.getTime() - b.answeredAt.getTime(),
  );
  const firstAttempt = sortedAttempts[0] ?? null;
  const lastAttempt = sortedAttempts[sortedAttempts.length - 1] ?? null;

  return {
    id: q.id,
    subjectId: q.subjectId,
    subjectName: q.subject?.name ?? null,
    questionType: q.questionType === "true_false" ? "true_false" : "multiple_choice",
    supportTextMarkdown: q.supportTextMarkdown ?? null,
    statementMarkdown: q.statementMarkdown,
    options,
    answerKey: q.answerKey,
    explanationMarkdown: q.explanationMarkdown,
    sourceName: q.board ?? null,
    board: q.board,
    organization: q.organization,
    role: q.role,
    examYear: q.examYear,
    status: q.status,
    attemptsCount: sortedAttempts.length,
    firstAttemptResult: firstAttempt?.result ?? null,
    lastAttemptResult: lastAttempt?.result ?? null,
    firstAttemptCurrentResult: firstAttempt?.result ?? null,
    lastAttemptCurrentResult: lastAttempt?.result ?? null,
    revisionCount: 0,
    contestRelations: [],
    createdAt: q.createdAt.toISOString(),
    updatedAt: q.updatedAt.toISOString(),
  };
}

@Controller()
@UseGuards(JwtAuthGuard)
export class QuestionsController {
  constructor(private readonly prisma: PrismaService) {}

  @Get("questions")
  async list(
    @CurrentUser() user: AuthJwtUser,
    @Query("subjectId") subjectId?: string,
    @Query("questionType") questionType?: string,
    @Query("status") status?: string,
    @Query("board") board?: string,
    @Query("examYear") examYear?: string,
    @Query("attemptStatus") attemptStatus?: string,
    @Query("notebookId") notebookId?: string,
    @Query("searchText") searchText?: string,
    @Query("limit") limit?: string,
    @Query("offset") offset?: string,
  ) {
    const take = Math.min(200, Math.max(1, Number(limit) || 50));
    const skip = Math.max(0, Number(offset) || 0);
    const parsedYear = examYear ? Number(examYear) : undefined;
    const trimmedSearch = searchText?.trim();

    const andFilters: Prisma.QuestionWhereInput[] = [];
    if (subjectId) {
      andFilters.push({ OR: [{ subjectId }, { subjectIds: { has: subjectId } }] });
    }
    if (trimmedSearch) {
      andFilters.push({
        OR: [
          { statementMarkdown: { contains: trimmedSearch, mode: "insensitive" } },
          { explanationMarkdown: { contains: trimmedSearch, mode: "insensitive" } },
          { board: { contains: trimmedSearch, mode: "insensitive" } },
        ],
      });
    }

    const where: Prisma.QuestionWhereInput = {
      userId: user.userId,
      ...(questionType ? { questionType } : {}),
      ...(status ? { status } : {}),
      ...(board?.trim() ? { board: { contains: board.trim(), mode: "insensitive" } } : {}),
      ...(parsedYear && Number.isInteger(parsedYear) ? { examYear: parsedYear } : {}),
      ...(notebookId
        ? {
            notebookEntries: {
              some: {
                notebook:
                  notebookId === "notebook-errors" || notebookId === "error-notebook"
                    ? { userId: user.userId, kind: "error_notebook" }
                    : { id: notebookId, userId: user.userId },
              },
            },
          }
        : {}),
      ...(andFilters.length > 0 ? { AND: andFilters } : {}),
    };

    const rows = await this.prisma.question.findMany({
      where,
      include: {
        subject: true,
        attempts: { select: { result: true, answeredAt: true } },
      },
      orderBy: { createdAt: "desc" },
      ...(attemptStatus ? {} : { take, skip }),
    });

    let serialized = rows.map(serializeQuestion);
    if (attemptStatus === "unanswered") {
      serialized = serialized.filter((q) => q.attemptsCount === 0);
    } else if (attemptStatus === "answered") {
      serialized = serialized.filter((q) => q.attemptsCount > 0);
    } else if (attemptStatus === "incorrect" || attemptStatus === "last_incorrect") {
      serialized = serialized.filter((q) => q.lastAttemptResult === "incorrect");
    } else if (attemptStatus === "correct" || attemptStatus === "last_correct") {
      serialized = serialized.filter((q) => q.lastAttemptResult === "correct");
    } else if (attemptStatus === "first_incorrect") {
      serialized = serialized.filter((q) => q.firstAttemptResult === "incorrect");
    } else if (attemptStatus === "first_correct") {
      serialized = serialized.filter((q) => q.firstAttemptResult === "correct");
    } else if (attemptStatus === "repeated") {
      serialized = serialized.filter((q) => q.attemptsCount > 1);
    }

    return attemptStatus ? serialized.slice(skip, skip + take) : serialized;
  }

  @Get("questions/performance")
  async performance(@CurrentUser() user: AuthJwtUser, @Query("asOfDate") asOfDate?: string) {
    const endDate = asOfDate
      ? assertValidIsoDate(asOfDate, "A data de referência")
      : new Date().toISOString().slice(0, 10);
    const endBoundary = new Date(`${endDate}T23:59:59.999Z`);

    const attempts = await this.prisma.questionAttempt.findMany({
      where: { userId: user.userId, answeredAt: { lte: endBoundary } },
      include: { question: { include: { subject: true } } },
      orderBy: { answeredAt: "asc" },
    });

    const seenQuestionIds = new Set<string>();
    const bySubject = new Map<
      string,
      {
        subjectId: string;
        subjectName: string;
        firstAttemptGraded: number;
        firstAttemptCorrect: number;
        firstCorrectUncertain: number;
        repeatGraded: number;
        repeatCorrect: number;
      }
    >();

    let firstAttemptGraded = 0;
    let firstAttemptCorrect = 0;
    let repeatGraded = 0;
    let repeatCorrect = 0;

    for (const attempt of attempts) {
      const isFirst = !seenQuestionIds.has(attempt.questionId);
      seenQuestionIds.add(attempt.questionId);
      if (attempt.result !== "correct" && attempt.result !== "incorrect") continue;

      const isCorrect = attempt.result === "correct";
      const isUncertain = isCorrect && (attempt.confidence === "doubt" || attempt.confidence === "guess");

      if (isFirst) {
        firstAttemptGraded += 1;
        if (isCorrect) firstAttemptCorrect += 1;
      } else {
        repeatGraded += 1;
        if (isCorrect) repeatCorrect += 1;
      }

      if (attempt.question.subjectId) {
        const subjId = attempt.question.subjectId;
        const subjName = attempt.question.subject?.name ?? "Sem matéria";
        const entry = bySubject.get(subjId) ?? {
          subjectId: subjId,
          subjectName: subjName,
          firstAttemptGraded: 0,
          firstAttemptCorrect: 0,
          firstCorrectUncertain: 0,
          repeatGraded: 0,
          repeatCorrect: 0,
        };
        if (isFirst) {
          entry.firstAttemptGraded += 1;
          if (isCorrect) entry.firstAttemptCorrect += 1;
          if (isUncertain) entry.firstCorrectUncertain += 1;
        } else {
          entry.repeatGraded += 1;
          if (isCorrect) entry.repeatCorrect += 1;
        }
        bySubject.set(subjId, entry);
      }
    }

    return {
      asOfDate: endDate,
      firstAttemptGraded,
      firstAttemptCorrect,
      repeatGraded,
      repeatCorrect,
      externalBatches: 0,
      externalAnswered: 0,
      externalCorrect: 0,
      subjects: Array.from(bySubject.values()),
    };
  }

  @Post("questions")
  async create(@CurrentUser() user: AuthJwtUser, @Body() dto: CreateQuestionDto) {
    const statementMarkdown = assertNonEmptyTrimmed(dto.statementMarkdown, "O enunciado");
    const options = validateOptionsAndKey(dto.options, dto.answerKey);
    if (dto.subjectId) {
      await assertSubjectOwnership(this.prisma, user.userId, dto.subjectId);
    }

    const created = await this.prisma.question.create({
      data: {
        userId: user.userId,
        subjectId: dto.subjectId || null,
        questionType: dto.questionType,
        supportTextMarkdown: dto.supportTextMarkdown?.trim() || null,
        statementMarkdown,
        optionsJson: options as unknown as Prisma.InputJsonValue,
        answerKey: dto.answerKey?.trim() || null,
        explanationMarkdown: dto.explanationMarkdown?.trim() || null,
        board: dto.board?.trim() || dto.sourceName?.trim() || null,
        organization: dto.organization?.trim() || null,
        role: dto.role?.trim() || null,
        examYear: dto.examYear ?? null,
      },
      include: { subject: true },
    });
    return serializeQuestion({ ...created, attempts: [] });
  }

  @Post("questions/batch")
  async createBatch(@CurrentUser() user: AuthJwtUser, @Body() dto: CreateQuestionsBatchDto) {
    const items = dto.questions ?? [];
    if (items.length === 0) {
      throw new BadRequestException("Envie ao menos uma questão no lote.");
    }
    if (items.length > 200) {
      throw new BadRequestException("O lote suporta no máximo 200 questões por vez.");
    }

    const prepared = [];
    const checkedSubjects = new Set<string>();
    for (const item of items) {
      const statementMarkdown = assertNonEmptyTrimmed(item.statementMarkdown ?? "", "O enunciado");
      if (item.questionType !== "multiple_choice" && item.questionType !== "true_false") {
        throw new BadRequestException("Tipo de questão inválido no lote.");
      }
      const options = validateOptionsAndKey(item.options, item.answerKey);
      if (item.subjectId && !checkedSubjects.has(item.subjectId)) {
        await assertSubjectOwnership(this.prisma, user.userId, item.subjectId);
        checkedSubjects.add(item.subjectId);
      }
      prepared.push({
        userId: user.userId,
        subjectId: item.subjectId || null,
        questionType: item.questionType,
        supportTextMarkdown: item.supportTextMarkdown?.trim() || null,
        statementMarkdown,
        optionsJson: options as unknown as Prisma.InputJsonValue,
        answerKey: item.answerKey?.trim() || null,
        explanationMarkdown: item.explanationMarkdown?.trim() || null,
        board: item.board?.trim() || item.sourceName?.trim() || null,
        organization: item.organization?.trim() || null,
        role: item.role?.trim() || null,
        examYear: item.examYear ?? null,
      });
    }

    const created = await this.prisma.$transaction(
      prepared.map((data) =>
        this.prisma.question.create({
          data,
          include: { subject: true },
        }),
      ),
    );
    return created.map((q) => serializeQuestion({ ...q, attempts: [] }));
  }

  @Patch("questions/:id/revise")
  async revise(
    @CurrentUser() user: AuthJwtUser,
    @Param("id") id: string,
    @Body() dto: ReviseQuestionDto,
  ) {
    const existing = await this.prisma.question.findFirst({
      where: { id, userId: user.userId },
    });
    if (!existing) throw new NotFoundException("Questão não encontrada.");
    if (dto.answerKey !== undefined && dto.answerKey !== null && dto.answerKey.trim() !== "") {
      validateOptionsAndKey(existing.optionsJson, dto.answerKey);
    }

    const updated = await this.prisma.question.update({
      where: { id },
      data: {
        ...(dto.answerKey !== undefined ? { answerKey: dto.answerKey?.trim() || null } : {}),
        ...(dto.status !== undefined ? { status: dto.status } : {}),
        ...(dto.explanationMarkdown !== undefined
          ? { explanationMarkdown: dto.explanationMarkdown?.trim() || null }
          : {}),
      },
      include: { subject: true, attempts: { select: { result: true, answeredAt: true } } },
    });
    return serializeQuestion(updated);
  }

  @Post("questions/:id/answer")
  async answer(
    @CurrentUser() user: AuthJwtUser,
    @Param("id") id: string,
    @Body() dto: AnswerQuestionDto,
  ) {
    const question = await this.prisma.question.findFirst({
      where: { id, userId: user.userId },
      include: { subject: true, attempts: { select: { result: true, answeredAt: true } } },
    });
    if (!question) throw new NotFoundException("Questão não encontrada.");
    if (question.status === "annulled") {
      throw new BadRequestException("Questões anuladas não aceitam novas tentativas.");
    }

    const result =
      dto.selectedKey == null
        ? "blank"
        : question.answerKey == null
          ? "pending"
          : dto.selectedKey === question.answerKey
            ? "correct"
            : "incorrect";

    const attempt = await this.prisma.questionAttempt.create({
      data: {
        userId: user.userId,
        questionId: question.id,
        selectedKey: dto.selectedKey ?? null,
        confidence: dto.confidence,
        elapsedSeconds: Math.max(0, dto.elapsedSeconds),
        answerKeyAtAttempt: question.answerKey,
        result,
      },
    });

    return {
      question: serializeQuestion({
        ...question,
        attempts: [...question.attempts, { result: attempt.result, answeredAt: attempt.answeredAt }],
      }),
      attempt: {
        id: attempt.id,
        questionId: attempt.questionId,
        selectedKey: attempt.selectedKey,
        confidence: attempt.confidence,
        elapsedSeconds: attempt.elapsedSeconds,
        answerKeyAtAttempt: attempt.answerKeyAtAttempt,
        result: attempt.result,
        answeredAt: attempt.answeredAt.toISOString(),
      },
      xpGranted: result === "correct" ? 5 : 2,
    };
  }

  // Notebooks (Caderno de Erros + cadernos personalizados)
  @Get("notebooks")
  async listNotebooks(@CurrentUser() user: AuthJwtUser) {
    let notebooks = await this.prisma.notebook.findMany({
      where: { userId: user.userId },
      include: { _count: { select: { entries: true } } },
      orderBy: [{ kind: "asc" }, { createdAt: "asc" }],
    });
    if (!notebooks.some((n) => n.kind === "error_notebook")) {
      try {
        const created = await this.prisma.notebook.create({
          data: { userId: user.userId, slug: "error-notebook", name: "Caderno de Erros", kind: "error_notebook" },
          include: { _count: { select: { entries: true } } },
        });
        notebooks = [created, ...notebooks];
      } catch {
        notebooks = await this.prisma.notebook.findMany({
          where: { userId: user.userId },
          include: { _count: { select: { entries: true } } },
          orderBy: [{ kind: "asc" }, { createdAt: "asc" }],
        });
      }
    }
    return notebooks.map((n) => ({
      id: n.kind === "error_notebook" ? "notebook-errors" : n.id,
      slug: n.slug,
      name: n.name,
      kind: n.kind === "error_notebook" ? "error" : n.kind,
      filter: n.filterJson ?? null,
      questionCount: n._count.entries,
      entriesCount: n._count.entries,
      createdAt: n.createdAt.toISOString(),
      updatedAt: n.updatedAt.toISOString(),
    }));
  }

  private async resolveNotebook(userId: string, idOrAlias: string) {
    if (idOrAlias === "notebook-errors" || idOrAlias === "error-notebook") {
      let errorNotebook = await this.prisma.notebook.findFirst({
        where: { userId, kind: "error_notebook" },
      });
      if (!errorNotebook) {
        try {
          errorNotebook = await this.prisma.notebook.create({
            data: { userId, slug: "error-notebook", name: "Caderno de Erros", kind: "error_notebook" },
          });
        } catch {
          errorNotebook = await this.prisma.notebook.findFirst({
            where: { userId, kind: "error_notebook" },
          });
        }
      }
      if (!errorNotebook) throw new NotFoundException("Caderno de Erros não encontrado.");
      return errorNotebook;
    }

    const notebook = await this.prisma.notebook.findFirst({
      where: {
        userId,
        OR: [{ id: idOrAlias }, { slug: idOrAlias }],
      },
    });
    if (!notebook) throw new NotFoundException("Caderno não encontrado.");
    return notebook;
  }

  @Post("notebooks")
  async createNotebook(@CurrentUser() user: AuthJwtUser, @Body() dto: CreateNotebookDto) {
    const name = assertNonEmptyTrimmed(dto.name, "O nome do caderno");
    const kind = dto.kind === "dynamic" ? "dynamic" : dto.kind === "filtered" ? "filtered" : "manual";
    const created = await this.prisma.notebook.create({
      data: {
        userId: user.userId,
        name,
        kind,
        filterJson: dto.filter !== undefined && dto.filter !== null
          ? (dto.filter as Prisma.InputJsonValue)
          : Prisma.JsonNull,
      },
      include: { _count: { select: { entries: true } } },
    });
    return {
      id: created.id,
      slug: created.slug,
      name: created.name,
      kind: created.kind,
      filter: created.filterJson ?? null,
      questionCount: created._count.entries,
      entriesCount: created._count.entries,
      createdAt: created.createdAt.toISOString(),
      updatedAt: created.updatedAt.toISOString(),
    };
  }

  @Get("notebooks/:id/entries")
  async listNotebookEntries(@CurrentUser() user: AuthJwtUser, @Param("id") id: string) {
    const notebook = await this.resolveNotebook(user.userId, id);
    const entries = await this.prisma.notebookEntry.findMany({
      where: { notebookId: notebook.id },
      orderBy: { updatedAt: "desc" },
    });
    const publicNotebookId = notebook.kind === "error_notebook" ? "notebook-errors" : notebook.id;
    return entries.map((e) => ({
      notebookId: publicNotebookId,
      questionId: e.questionId,
      reason: e.reason,
      observation: e.observation,
      addedAt: e.createdAt.toISOString(),
      updatedAt: e.updatedAt.toISOString(),
    }));
  }

  @Put("notebooks/:id/entries")
  async setNotebookEntry(
    @CurrentUser() user: AuthJwtUser,
    @Param("id") id: string,
    @Body() dto: SetNotebookEntryDto,
  ) {
    const notebook = await this.resolveNotebook(user.userId, id);
    const question = await this.prisma.question.findFirst({
      where: { id: dto.questionId, userId: user.userId },
    });
    if (!question) throw new NotFoundException("Questão não encontrada.");

    if (!dto.included) {
      await this.prisma.notebookEntry.deleteMany({
        where: { notebookId: notebook.id, questionId: question.id },
      });
      return { included: false };
    }

    const entry = await this.prisma.notebookEntry.upsert({
      where: { notebookId_questionId: { notebookId: notebook.id, questionId: question.id } },
      update: {
        reason: dto.reason?.trim() || null,
        observation: dto.observation?.trim() || null,
      },
      create: {
        notebookId: notebook.id,
        questionId: question.id,
        reason: dto.reason?.trim() || null,
        observation: dto.observation?.trim() || null,
      },
    });
    const publicNotebookId = notebook.kind === "error_notebook" ? "notebook-errors" : notebook.id;
    return {
      included: true,
      notebookId: publicNotebookId,
      questionId: entry.questionId,
      reason: entry.reason,
      observation: entry.observation,
    };
  }
}

@Module({
  controllers: [QuestionsController],
})
export class QuestionsModule {}
