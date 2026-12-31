import { BadRequestException, NotFoundException } from "@nestjs/common";
import type { PrismaService } from "../prisma/prisma.service";

const ISO_DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

export function assertValidIsoDate(value: string, label = "A data"): string {
  const trimmed = value.trim();
  if (!ISO_DATE_RE.test(trimmed)) {
    throw new BadRequestException(`${label} deve estar no formato AAAA-MM-DD.`);
  }
  const parsed = new Date(`${trimmed}T00:00:00Z`);
  if (Number.isNaN(parsed.getTime()) || parsed.toISOString().slice(0, 10) !== trimmed) {
    throw new BadRequestException(`${label} informada é inválida.`);
  }
  return trimmed;
}

export function assertNonEmptyTrimmed(value: string, label: string): string {
  const trimmed = value.trim();
  if (!trimmed) {
    throw new BadRequestException(`${label} é obrigatório.`);
  }
  return trimmed;
}

export function assertSafeHttpUrl(value: string, label = "A URL"): string {
  const trimmed = value.trim();
  if (!trimmed) {
    throw new BadRequestException(`${label} é obrigatória.`);
  }
  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    throw new BadRequestException(`${label} informada não é uma URL válida.`);
  }
  if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
    throw new BadRequestException(`${label} deve usar protocolo http:// ou https://.`);
  }
  return parsed.toString();
}

export async function assertPreparationOwnership(
  prisma: PrismaService,
  userId: string,
  preparationId: string,
) {
  const prep = await prisma.preparation.findFirst({
    where: { id: preparationId, userId },
  });
  if (!prep) {
    throw new NotFoundException("Preparação não encontrada.");
  }
  return prep;
}

export async function assertSubjectOwnership(
  prisma: PrismaService,
  userId: string,
  subjectId: string,
  preparationId?: string,
) {
  const subject = await prisma.subject.findFirst({
    where: {
      id: subjectId,
      userId,
      archivedAt: null,
      ...(preparationId ? { preparationId } : {}),
    },
  });
  if (!subject) {
    throw new NotFoundException("Assunto não encontrado.");
  }
  return subject;
}

export async function assertMaterialOwnership(
  prisma: PrismaService,
  userId: string,
  materialId: string,
) {
  const material = await prisma.material.findFirst({
    where: { id: materialId, userId },
  });
  if (!material) {
    throw new NotFoundException("Material não encontrado.");
  }
  return material;
}
