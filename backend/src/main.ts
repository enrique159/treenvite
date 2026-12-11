import { ValidationPipe } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { NestFactory } from '@nestjs/core';
import { IoAdapter } from '@nestjs/platform-socket.io';
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';
import cookieParser from 'cookie-parser';
import { NextFunction, Request, Response } from 'express';
import helmet from 'helmet';
import { Server, ServerOptions } from 'socket.io';
import { AppModule } from './app.module';
import { ApiExceptionFilter } from './common/api-exception.filter';

async function bootstrap() {
  const app = await NestFactory.create(AppModule);
  const config = app.get(ConfigService);
  const frontendOrigin = config.getOrThrow<string>('FRONTEND_ORIGIN');
  const frontendOrigins = Array.from(
    new Set(
      `${config.get<string>('FRONTEND_ORIGINS', '')},${frontendOrigin}`
        .split(',')
        .map((origin) => origin.trim())
        .filter(Boolean),
    ),
  );

  app.setGlobalPrefix('api/v1');
  // Los sockets del plano comparten el CORS de la API: solo los origenes del
  // frontend pueden negociar con credenciales (cookies HttpOnly).
  app.useWebSocketAdapter(
    new (class extends IoAdapter {
      override createIOServer(
        port: number | undefined,
        options?: ServerOptions,
      ) {
        const base: Partial<ServerOptions> = { ...options };
        base.cors = { origin: frontendOrigins, credentials: true };
        // El adaptador anida su propia copia de socket.io y su retorno se
        // resuelve como `any`: lo acotamos al tipo `Server` del API publica.
        // eslint-disable-next-line @typescript-eslint/no-unsafe-assignment
        const server: Server = super.createIOServer(port, base);
        return server;
      }
    })(app),
  );
  const apiHeaders = helmet();
  const documentationHeaders = helmet({ contentSecurityPolicy: false });
  app.use((request: Request, response: Response, next: NextFunction) => {
    const isDocumentation = request.path.startsWith('/api/internal-docs');
    const headers = isDocumentation ? documentationHeaders : apiHeaders;
    headers(request, response, next);
  });
  app.use(cookieParser());
  app.enableCors({
    origin: frontendOrigins,
    credentials: true,
    allowedHeaders: ['Content-Type', 'X-CSRF-Token'],
  });
  app.use((request: Request, response: Response, next: NextFunction) => {
    const isIntegrationRequest =
      request.path === '/api/v1/integrations' ||
      request.path.startsWith('/api/v1/integrations/');
    if (
      !isIntegrationRequest &&
      !['GET', 'HEAD', 'OPTIONS'].includes(request.method)
    ) {
      const origin = request.header('origin');
      if (!origin || !frontendOrigins.includes(origin)) {
        response.status(403).json({
          statusCode: 403,
          code: 'ORIGIN_NOT_ALLOWED',
          message: 'Origen no permitido',
          details: null,
        });
        return;
      }
    }
    next();
  });
  app.useGlobalPipes(
    new ValidationPipe({
      whitelist: true,
      forbidNonWhitelisted: true,
      transform: true,
    }),
  );
  app.useGlobalFilters(new ApiExceptionFilter());

  if (config.get<string>('NODE_ENV') !== 'production') {
    const internalSwagger = new DocumentBuilder()
      .setTitle('Treenvite API interna')
      .setVersion('1.0')
      .addCookieAuth('tv_access')
      .addBearerAuth({ type: 'http', scheme: 'bearer' }, 'api-token')
      .build();
    SwaggerModule.setup(
      'api/internal-docs',
      app,
      SwaggerModule.createDocument(app, internalSwagger),
    );
  }

  await app.listen(config.get<number>('PORT', 3000));
}
void bootstrap();
