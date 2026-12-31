import { ConflictException, Injectable, UnauthorizedException } from "@nestjs/common";
import { JwtService } from "@nestjs/jwt";
import { Prisma } from "@prisma/client";
import * as bcrypt from "bcryptjs";
import { PrismaService } from "../prisma/prisma.service";
import { LoginDto, RegisterDto } from "./dto/auth.dto";

@Injectable()
export class AuthService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly jwtService: JwtService,
  ) {}

  async register(dto: RegisterDto) {
    const email = dto.email.trim().toLowerCase();
    const existing = await this.prisma.user.findUnique({ where: { email } });
    if (existing) {
      throw new ConflictException("Já existe uma conta cadastrada com este e-mail.");
    }

    const passwordHash = await bcrypt.hash(dto.password, 10);
    let user: { id: string; name: string; email: string; createdAt: Date };
    try {
      user = await this.prisma.user.create({
        data: {
          name: dto.name.trim(),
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
            create: { name: "Meu espaço de estudos" },
          },
        },
        select: { id: true, name: true, email: true, createdAt: true },
      });
    } catch (error) {
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") {
        throw new ConflictException("Já existe uma conta cadastrada com este e-mail.");
      }
      throw error;
    }

    const accessToken = await this.jwtService.signAsync({ sub: user.id, email: user.email });
    return {
      user: { ...user, createdAt: user.createdAt.toISOString() },
      accessToken,
    };
  }

  async login(dto: LoginDto) {
    const email = dto.email.trim().toLowerCase();
    const user = await this.prisma.user.findUnique({ where: { email } });
    if (!user) {
      throw new UnauthorizedException("E-mail ou senha inválidos.");
    }
    const valid = await bcrypt.compare(dto.password, user.passwordHash);
    if (!valid) {
      throw new UnauthorizedException("E-mail ou senha inválidos.");
    }

    const accessToken = await this.jwtService.signAsync({ sub: user.id, email: user.email });
    return {
      user: {
        id: user.id,
        name: user.name,
        email: user.email,
        createdAt: user.createdAt.toISOString(),
      },
      accessToken,
    };
  }

  async getMe(userId: string) {
    const user = await this.prisma.user.findUnique({
      where: { id: userId },
      select: { id: true, name: true, email: true, createdAt: true },
    });
    if (!user) {
      throw new UnauthorizedException("Usuário não encontrado.");
    }
    return { ...user, createdAt: user.createdAt.toISOString() };
  }
}
