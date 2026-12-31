import { BadRequestException, Body, Controller, Get, Module, NotFoundException, Param, Patch, Post, Put, UseGuards } from "@nestjs/common";
import { IsArray, IsBoolean, IsIn, IsNotEmpty, IsOptional, IsString } from "class-validator";
import { CurrentUser, type AuthJwtUser } from "../auth/current-user.decorator";
import { JwtAuthGuard } from "../auth/jwt-auth.guard";
import { assertNonEmptyTrimmed, assertSafeHttpUrl, assertValidIsoDate } from "../common/validation";
import { PrismaService } from "../prisma/prisma.service";

const VALID_TIMEZONES = [
  "system",
  "America/Sao_Paulo",
  "America/Manaus",
  "America/Rio_Branco",
  "America/Noronha",
  "UTC",
  "America/New_York",
  "Europe/Lisbon",
] as const;

class SavePreferencesDto {
  @IsIn(["light", "dark"])
  theme!: "light" | "dark";

  @IsBoolean()
  reducedMotion!: boolean;

  @IsBoolean()
  highContrast!: boolean;

  @IsString()
  timezone!: string;

  @IsBoolean()
  gamificationVisible!: boolean;
}

const VALID_IT_SPECIALTIES = [
  "development",
  "data",
  "security",
  "networks",
  "infrastructure",
  "support",
  "governance",
] as const;

class SaveInterestProfileDto {
  @IsArray()
  @IsString({ each: true })
  areas!: string[];

  @IsArray()
  @IsIn([...VALID_IT_SPECIALTIES], { each: true })
  itSpecialties!: string[];

  @IsOptional()
  @IsString()
  education?: string | null;

  @IsArray()
  @IsString({ each: true })
  preferredLocations!: string[];
}

class SaveManualContestDto {
  @IsOptional()
  @IsString()
  id?: string | null;

  @IsString()
  @IsNotEmpty()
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
  @IsIn(["expected", "authorized", "notice_published", "registration_open", "registration_closed", "completed"])
  status?: "expected" | "authorized" | "notice_published" | "registration_open" | "registration_closed" | "completed";

  @IsOptional()
  @IsString()
  registrationEnd?: string | null;

  @IsOptional()
  @IsString()
  registrationStartsOn?: string | null;

  @IsOptional()
  @IsString()
  registrationEndsOn?: string | null;

  @IsOptional()
  @IsString()
  feeDeadline?: string | null;

  @IsOptional()
  @IsString()
  sourceUrl?: string | null;

  @IsOptional()
  @IsString()
  notes?: string | null;

  @IsOptional()
  @IsString()
  examDate?: string | null;
}

class SetContestFavoriteDto {
  @IsBoolean()
  isFavorite!: boolean;
}

function serializeManualContest(c: {
  id: string;
  name: string;
  organization: string | null;
  role: string | null;
  board: string | null;
  status: string;
  sourceUrl: string | null;
  registrationStartsOn: string | null;
  registrationEnd: string | null;
  feeDeadline: string | null;
  examDate: string | null;
  notes: string | null;
  isFavorite: boolean;
  createdAt: Date;
  updatedAt: Date;
}) {
  return {
    id: c.id,
    name: c.name,
    organization: c.organization,
    role: c.role,
    board: c.board,
    status: c.status,
    sourceUrl: c.sourceUrl,
    registrationStartsOn: c.registrationStartsOn,
    registrationEndsOn: c.registrationEnd,
    registrationEnd: c.registrationEnd,
    feeDeadline: c.feeDeadline,
    examDate: c.examDate,
    notes: c.notes,
    isFavorite: c.isFavorite,
    noticeMaterialId: null,
    noticeMaterialName: null,
    createdAt: c.createdAt.toISOString(),
    updatedAt: c.updatedAt.toISOString(),
  };
}

@Controller()
@UseGuards(JwtAuthGuard)
export class WorkspacesController {
  constructor(private readonly prisma: PrismaService) {}

  @Get("workspaces/active")
  async getActiveWorkspace(@CurrentUser() user: AuthJwtUser) {
    let workspace = await this.prisma.workspace.findFirst({
      where: { userId: user.userId },
      orderBy: { createdAt: "asc" },
    });
    if (!workspace) {
      workspace = await this.prisma.workspace.create({
        data: { userId: user.userId, name: "Meu espaço de estudos" },
      });
    }
    return {
      workspaceId: workspace.id,
      name: workspace.name,
      path: "cloud://cursoucon",
      formatVersion: 1,
      schemaVersion: 1,
      storageStatus: "local" as const,
      status: "ready",
    };
  }

  @Get("diagnostic")
  async getDiagnostic(@CurrentUser() user: AuthJwtUser) {
    const [preparations, subjects, materials, notes, questions, questionAttempts, studySessions] =
      await Promise.all([
        this.prisma.preparation.count({ where: { userId: user.userId } }),
        this.prisma.subject.count({ where: { userId: user.userId, archivedAt: null } }),
        this.prisma.material.count({ where: { userId: user.userId } }),
        this.prisma.note.count({ where: { userId: user.userId } }),
        this.prisma.question.count({ where: { userId: user.userId } }),
        this.prisma.questionAttempt.count({ where: { userId: user.userId } }),
        this.prisma.studySession.count({ where: { userId: user.userId } }),
      ]);

    return {
      appVersion: "0.2.0-web",
      platform: "web-pwa",
      architecture: process.arch || "x64",
      workspaceFormatVersion: 1,
      schemaVersion: 1,
      counts: {
        preparations,
        subjects,
        materials,
        notes,
        questions,
        questionAttempts,
        studySessions,
      },
    };
  }

  @Get("preferences")
  async getPreferences(@CurrentUser() user: AuthJwtUser) {
    const pref = await this.prisma.userPreference.findUnique({
      where: { userId: user.userId },
    });
    return {
      theme: pref?.theme === "light" ? "light" : "dark",
      reducedMotion: pref?.reducedMotion ?? false,
      highContrast: pref?.highContrast ?? false,
      timezone: pref?.timezone ?? "system",
      gamificationVisible: pref?.gamificationVisible ?? false,
    };
  }

  @Put("preferences")
  async savePreferences(@CurrentUser() user: AuthJwtUser, @Body() dto: SavePreferencesDto) {
    const timezone = dto.timezone.trim();
    if (!VALID_TIMEZONES.includes(timezone as (typeof VALID_TIMEZONES)[number])) {
      throw new BadRequestException("O fuso horário informado é inválido.");
    }
    const saved = await this.prisma.userPreference.upsert({
      where: { userId: user.userId },
      update: {
        theme: dto.theme,
        reducedMotion: dto.reducedMotion,
        highContrast: dto.highContrast,
        timezone,
        gamificationVisible: dto.gamificationVisible,
      },
      create: {
        userId: user.userId,
        theme: dto.theme,
        reducedMotion: dto.reducedMotion,
        highContrast: dto.highContrast,
        timezone,
        gamificationVisible: dto.gamificationVisible,
      },
    });
    return {
      theme: saved.theme,
      reducedMotion: saved.reducedMotion,
      highContrast: saved.highContrast,
      timezone: saved.timezone,
      gamificationVisible: saved.gamificationVisible,
    };
  }

  @Get("interest-profile")
  async getInterestProfile(@CurrentUser() user: AuthJwtUser) {
    const profile = await this.prisma.interestProfile.findUnique({
      where: { userId: user.userId },
    });
    return {
      areas: profile?.areas ?? [],
      itSpecialties: profile?.itSpecialties ?? [],
      education: profile?.education ?? null,
      preferredLocations: profile?.preferredLocations ?? [],
      updatedAt: profile?.updatedAt.toISOString() ?? null,
    };
  }

  @Put("interest-profile")
  async saveInterestProfile(@CurrentUser() user: AuthJwtUser, @Body() dto: SaveInterestProfileDto) {
    const areas = [...new Set(dto.areas.map((value) => value.trim()).filter(Boolean))];
    const itSpecialties = [...new Set(dto.itSpecialties)];
    const preferredLocations = [
      ...new Set(dto.preferredLocations.map((value) => value.trim()).filter(Boolean)),
    ];
    const education = dto.education?.trim() || null;
    const saved = await this.prisma.interestProfile.upsert({
      where: { userId: user.userId },
      update: { areas, itSpecialties, education, preferredLocations },
      create: {
        userId: user.userId,
        areas,
        itSpecialties,
        education,
        preferredLocations,
      },
    });
    return {
      areas: saved.areas,
      itSpecialties: saved.itSpecialties,
      education: saved.education,
      preferredLocations: saved.preferredLocations,
      updatedAt: saved.updatedAt.toISOString(),
    };
  }

  @Get("contests/manual")
  async listManualContests(@CurrentUser() user: AuthJwtUser) {
    const rows = await this.prisma.manualContest.findMany({
      where: { userId: user.userId },
      orderBy: [{ isFavorite: "desc" }, { createdAt: "desc" }],
    });
    return rows.map(serializeManualContest);
  }

  @Post("contests/manual")
  async saveManualContest(@CurrentUser() user: AuthJwtUser, @Body() dto: SaveManualContestDto) {
    const name = assertNonEmptyTrimmed(dto.name, "O nome do concurso");
    const sourceUrl = dto.sourceUrl?.trim() ? assertSafeHttpUrl(dto.sourceUrl, "A URL do concurso") : null;
    const registrationStartsOn = dto.registrationStartsOn?.trim()
      ? assertValidIsoDate(dto.registrationStartsOn, "O início das inscrições")
      : null;
    const rawRegistrationEnd = dto.registrationEndsOn?.trim() || dto.registrationEnd?.trim() || "";
    const registrationEnd = rawRegistrationEnd
      ? assertValidIsoDate(rawRegistrationEnd, "A data de inscrição")
      : null;
    const feeDeadline = dto.feeDeadline?.trim()
      ? assertValidIsoDate(dto.feeDeadline, "O prazo da taxa")
      : null;
    const examDate = dto.examDate?.trim() ? assertValidIsoDate(dto.examDate, "A data da prova") : null;
    const notes = dto.notes?.trim() || null;

    const saved = dto.id
      ? await (async () => {
          const existing = await this.prisma.manualContest.findFirst({
            where: { id: dto.id!, userId: user.userId },
          });
          if (!existing) throw new NotFoundException("Concurso não encontrado.");
          return this.prisma.manualContest.update({
            where: { id: existing.id },
            data: {
              name,
              organization: dto.organization?.trim() || null,
              role: dto.role?.trim() || null,
              board: dto.board?.trim() || null,
              status: dto.status ?? existing.status,
              sourceUrl,
              registrationStartsOn,
              registrationEnd,
              feeDeadline,
              examDate,
              notes,
            },
          });
        })()
      : await this.prisma.manualContest.create({
          data: {
            userId: user.userId,
            name,
            organization: dto.organization?.trim() || null,
            role: dto.role?.trim() || null,
            board: dto.board?.trim() || null,
            status: dto.status ?? "expected",
            sourceUrl,
            registrationStartsOn,
            registrationEnd,
            feeDeadline,
            examDate,
            notes,
          },
        });

    return serializeManualContest(saved);
  }

  @Patch("contests/manual/:id/favorite")
  async setContestFavorite(
    @CurrentUser() user: AuthJwtUser,
    @Param("id") id: string,
    @Body() dto: SetContestFavoriteDto,
  ) {
    const existing = await this.prisma.manualContest.findFirst({
      where: { id, userId: user.userId },
    });
    if (!existing) throw new NotFoundException("Concurso não encontrado.");
    const updated = await this.prisma.manualContest.update({
      where: { id },
      data: { isFavorite: dto.isFavorite },
    });
    return serializeManualContest(updated);
  }
}

@Module({
  controllers: [WorkspacesController],
})
export class WorkspacesModule {}
