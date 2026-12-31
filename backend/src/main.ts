import "reflect-metadata";
import { ValidationPipe } from "@nestjs/common";
import { ConfigService } from "@nestjs/config";
import { NestFactory } from "@nestjs/core";
import * as cookieParser from "cookie-parser";
import type { NextFunction, Request, Response } from "express";
import { AppModule } from "./app.module";
import { isMutatingRequestAllowed } from "./common/request-origin";

async function bootstrap() {
  const app = await NestFactory.create(AppModule);
  const config = app.get(ConfigService);

  app.setGlobalPrefix("api");
  app.use(cookieParser());
  app.useGlobalPipes(
    new ValidationPipe({
      whitelist: true,
      transform: true,
      forbidNonWhitelisted: true,
    }),
  );

  const corsOrigins = (config.get<string>("CORS_ORIGIN") || "http://localhost:1420,http://127.0.0.1:1420,http://localhost:5173")
    .split(",")
    .map((origin) => origin.trim())
    .filter(Boolean);

  app.enableCors({
    origin: corsOrigins,
    credentials: true,
  });

  app.use((request: Request, response: Response, next: NextFunction) => {
    const allowed = isMutatingRequestAllowed(
      {
        method: request.method,
        origin: request.headers.origin,
        referer: typeof request.headers.referer === "string" ? request.headers.referer : undefined,
        secFetchSite: typeof request.headers["sec-fetch-site"] === "string"
          ? request.headers["sec-fetch-site"]
          : undefined,
        cookie: request.headers.cookie,
        hostOrigin: `${request.protocol}://${request.get("host")}`,
      },
      corsOrigins,
    );
    if (!allowed) {
      response.status(403).json({ statusCode: 403, message: "Origem da requisição não permitida." });
      return;
    }
    next();
  });

  const port = Number(config.get<string>("PORT") || 3001);
  await app.listen(port);
  console.log(`CursouCon API ouvindo em http://localhost:${port}/api`);
}

void bootstrap();
