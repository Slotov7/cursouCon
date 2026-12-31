import { PrismaClient } from "@prisma/client";
import * as bcrypt from "bcryptjs";

const prisma = new PrismaClient();

async function main() {
  const email = "demo@cursoucon.local";
  const existing = await prisma.user.findUnique({ where: { email } });
  if (existing) {
    console.log("Seed já aplicado para", email);
    return;
  }

  const passwordHash = await bcrypt.hash("123456", 10);
  const user = await prisma.user.create({
    data: {
      name: "Estudante Demo",
      email,
      passwordHash,
      preference: {
        create: {
          theme: "dark",
          timezone: "America/Sao_Paulo",
          gamificationVisible: false,
        },
      },
      workspaces: {
        create: {
          name: "Meu espaço de estudos",
        },
      },
    },
  });

  const preparation = await prisma.preparation.create({
    data: {
      userId: user.id,
      name: "Concurso Modelo",
      organization: "Órgão Público",
      role: "Analista",
      board: "Cebraspe",
      isPrimary: true,
    },
  });

  await prisma.subject.createMany({
    data: [
      { userId: user.id, preparationId: preparation.id, name: "Língua Portuguesa", position: 0, priority: 1 },
      { userId: user.id, preparationId: preparation.id, name: "Direito Constitucional", position: 1, priority: 2 },
      { userId: user.id, preparationId: preparation.id, name: "Direito Administrativo", position: 2, priority: 2 },
    ],
  });

  console.log("Seed criado com sucesso:", email, "(senha: 123456)");
}

main()
  .catch((error) => {
    console.error(error);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
