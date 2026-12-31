import { BadRequestException, Body, Controller, Delete, Get, Module, NotFoundException, Param, Patch, Post, UseGuards } from "@nestjs/common";
import { IsArray, IsInt, IsNotEmpty, IsOptional, IsString, MaxLength, Min } from "class-validator";
import { CurrentUser, type AuthJwtUser } from "../auth/current-user.decorator";
import { JwtAuthGuard } from "../auth/jwt-auth.guard";
import {
  assertMaterialOwnership,
  assertNonEmptyTrimmed,
  assertSafeHttpUrl,
  assertSubjectOwnership,
} from "../common/validation";
import { PrismaService } from "../prisma/prisma.service";

class RegisterLinkDto {
  @IsString()
  @IsNotEmpty()
  url!: string;

  @IsOptional()
  @IsString()
  title?: string | null;

  @IsOptional()
  @IsString()
  subjectId?: string | null;
}

class UpdateMaterialPageDto {
  @IsInt()
  @Min(1)
  currentPage!: number;
}

class SetMaterialTagsDto {
  @IsArray()
  tags!: string[];
}

class SetMaterialSubjectsDto {
  @IsArray()
  subjectIds!: string[];
}

class SaveNoteDto {
  @IsOptional()
  @IsString()
  id?: string | null;

  @IsString()
  @IsNotEmpty()
  @MaxLength(160)
  title!: string;

  @IsString()
  @MaxLength(100000)
  contentMarkdown!: string;

  @IsOptional()
  @IsString()
  materialId?: string | null;

  @IsOptional()
  @IsString()
  subjectId?: string | null;
}

function serializeMaterial(
  item: {
    id: string;
    originalName: string;
    mimeType: string;
    byteSize: number;
    sourceUrl: string | null;
    currentPage: number | null;
    tags: string[];
    subjectIds: string[];
    createdAt: Date;
  },
  subjectNameById: Map<string, string>,
) {
  return {
    id: item.id,
    originalName: item.originalName,
    mimeType: item.mimeType,
    byteSize: item.byteSize,
    contentHash: "",
    sourceUrl: item.sourceUrl,
    currentPage: item.currentPage,
    tags: item.tags,
    subjects: item.subjectIds
      .filter((id) => subjectNameById.has(id))
      .map((id) => ({ id, name: subjectNameById.get(id)! })),
    importedAt: item.createdAt.toISOString(),
  };
}

function serializeNote(note: {
  id: string;
  title: string;
  contentMarkdown: string;
  materialId: string | null;
  subjectId: string | null;
  material?: { originalName: string } | null;
  subject?: { name: string } | null;
  createdAt: Date;
  updatedAt: Date;
}) {
  return {
    id: note.id,
    title: note.title,
    contentMarkdown: note.contentMarkdown,
    materialId: note.materialId,
    subjectId: note.subjectId,
    materialName: note.material?.originalName ?? null,
    subjectName: note.subject?.name ?? null,
    createdAt: note.createdAt.toISOString(),
    updatedAt: note.updatedAt.toISOString(),
  };
}

@Controller()
@UseGuards(JwtAuthGuard)
export class MaterialsAndNotesController {
  constructor(private readonly prisma: PrismaService) {}

  private async getSubjectMap(userId: string) {
    const subjects = await this.prisma.subject.findMany({
      where: { userId, archivedAt: null },
      select: { id: true, name: true },
    });
    return new Map(subjects.map((s) => [s.id, s.name]));
  }

  @Get("materials")
  async listMaterials(@CurrentUser() user: AuthJwtUser) {
    const [rows, subjectMap] = await Promise.all([
      this.prisma.material.findMany({
        where: { userId: user.userId },
        orderBy: { createdAt: "desc" },
      }),
      this.getSubjectMap(user.userId),
    ]);
    return rows.map((item) => serializeMaterial(item, subjectMap));
  }

  @Post("materials/links")
  async registerLink(@CurrentUser() user: AuthJwtUser, @Body() dto: RegisterLinkDto) {
    const safeUrl = assertSafeHttpUrl(dto.url, "A URL do link");
    const subjectIds: string[] = [];
    if (dto.subjectId) {
      await assertSubjectOwnership(this.prisma, user.userId, dto.subjectId);
      subjectIds.push(dto.subjectId);
    }
    const [created, subjectMap] = await Promise.all([
      this.prisma.material.create({
        data: {
          userId: user.userId,
          originalName: dto.title?.trim() || safeUrl,
          mimeType: "text/uri-list",
          sourceUrl: safeUrl,
          subjectIds,
        },
      }),
      this.getSubjectMap(user.userId),
    ]);
    return serializeMaterial(created, subjectMap);
  }

  @Patch("materials/:id/page")
  async updatePage(
    @CurrentUser() user: AuthJwtUser,
    @Param("id") id: string,
    @Body() dto: UpdateMaterialPageDto,
  ) {
    await assertMaterialOwnership(this.prisma, user.userId, id);
    const [updated, subjectMap] = await Promise.all([
      this.prisma.material.update({ where: { id }, data: { currentPage: dto.currentPage } }),
      this.getSubjectMap(user.userId),
    ]);
    return serializeMaterial(updated, subjectMap);
  }

  @Patch("materials/:id/tags")
  async setTags(
    @CurrentUser() user: AuthJwtUser,
    @Param("id") id: string,
    @Body() dto: SetMaterialTagsDto,
  ) {
    await assertMaterialOwnership(this.prisma, user.userId, id);
    const cleanTags = Array.from(
      new Set((dto.tags ?? []).map((t) => String(t).trim()).filter(Boolean)),
    ).slice(0, 20);
    const [updated, subjectMap] = await Promise.all([
      this.prisma.material.update({ where: { id }, data: { tags: cleanTags } }),
      this.getSubjectMap(user.userId),
    ]);
    return serializeMaterial(updated, subjectMap);
  }

  @Patch("materials/:id/subjects")
  async setSubjects(
    @CurrentUser() user: AuthJwtUser,
    @Param("id") id: string,
    @Body() dto: SetMaterialSubjectsDto,
  ) {
    await assertMaterialOwnership(this.prisma, user.userId, id);
    const uniqueIds = Array.from(new Set((dto.subjectIds ?? []).map((s) => String(s).trim()).filter(Boolean)));
    for (const subjId of uniqueIds) {
      await assertSubjectOwnership(this.prisma, user.userId, subjId);
    }
    const [updated, subjectMap] = await Promise.all([
      this.prisma.material.update({ where: { id }, data: { subjectIds: uniqueIds } }),
      this.getSubjectMap(user.userId),
    ]);
    return serializeMaterial(updated, subjectMap);
  }

  @Delete("materials/:id")
  async deleteMaterial(@CurrentUser() user: AuthJwtUser, @Param("id") id: string) {
    const existing = await this.prisma.material.findFirst({
      where: { id, userId: user.userId },
    });
    if (!existing) throw new NotFoundException("Material não encontrado.");
    const deletedCount = await this.prisma.$transaction(async (tx) => {
      const deletedNotes = await tx.note.deleteMany({
        where: { userId: user.userId, materialId: id },
      });
      await tx.material.delete({ where: { id } });
      return deletedNotes.count;
    });
    return deletedCount;
  }

  @Get("notes")
  async listNotes(@CurrentUser() user: AuthJwtUser) {
    const notes = await this.prisma.note.findMany({
      where: { userId: user.userId },
      include: { material: true, subject: true },
      orderBy: { updatedAt: "desc" },
    });
    return notes.map(serializeNote);
  }

  @Post("notes")
  async saveNote(@CurrentUser() user: AuthJwtUser, @Body() dto: SaveNoteDto) {
    if (!dto.materialId && !dto.subjectId) {
      throw new BadRequestException("Vincule a nota a um material ou assunto.");
    }
    const title = assertNonEmptyTrimmed(dto.title, "O título da nota");
    if (dto.materialId) {
      await assertMaterialOwnership(this.prisma, user.userId, dto.materialId);
    }
    if (dto.subjectId) {
      await assertSubjectOwnership(this.prisma, user.userId, dto.subjectId);
    }

    if (dto.id) {
      const existing = await this.prisma.note.findFirst({
        where: { id: dto.id, userId: user.userId },
      });
      if (!existing) throw new NotFoundException("A nota escolhida não existe mais.");
      const updated = await this.prisma.note.update({
        where: { id: dto.id },
        data: {
          title,
          contentMarkdown: dto.contentMarkdown,
          materialId: dto.materialId || null,
          subjectId: dto.subjectId || null,
        },
        include: { material: true, subject: true },
      });
      return serializeNote(updated);
    }

    const created = await this.prisma.note.create({
      data: {
        userId: user.userId,
        title,
        contentMarkdown: dto.contentMarkdown,
        materialId: dto.materialId || null,
        subjectId: dto.subjectId || null,
      },
      include: { material: true, subject: true },
    });
    return serializeNote(created);
  }

  @Delete("notes/:id")
  async deleteNote(@CurrentUser() user: AuthJwtUser, @Param("id") id: string) {
    const existing = await this.prisma.note.findFirst({
      where: { id, userId: user.userId },
    });
    if (!existing) throw new NotFoundException("A nota escolhida não existe mais.");
    await this.prisma.note.delete({ where: { id } });
    return { deleted: true };
  }
}

@Module({
  controllers: [MaterialsAndNotesController],
})
export class MaterialsModule {}
