import { fastifyMultipart } from "@fastify/multipart";
import { ValidationPipe, VersioningType } from "@nestjs/common";
import { ConfigService } from "@nestjs/config";
import { NestFactory } from "@nestjs/core";
import {
  FastifyAdapter,
  NestFastifyApplication
} from "@nestjs/platform-fastify";
import { DocumentBuilder, SwaggerModule } from "@nestjs/swagger";
import type { IncomingMessage } from "http";

import hyperid from "hyperid";
import { Logger } from "nestjs-pino";

import "@/utils/bigint-patch";

import { AppModule } from "./app.module";

function getFastifyAdapter() {
  // universally unique id for request context
  const getUniqueId = hyperid({ urlSafe: true });

  const fastifyAdapter = new FastifyAdapter({
    genReqId(req: IncomingMessage): string {
      let requestId: string = req.headers["request-id"] as string;
      if (!requestId) {
        requestId = getUniqueId();
      }

      return requestId;
    }
  });

  return fastifyAdapter;
}

// staging swagger setup
function setupSwagger(app: NestFastifyApplication) {
  const APP_MODE =
    process.env.NODE_ENV || process.env.APP_ENVIRONMENT || "development";
  console.log("App running on ==> ", APP_MODE);

  if (APP_MODE !== "prod") {
    const config = new DocumentBuilder()
      .setTitle("TOTAL VOICE")
      .addBearerAuth({ type: "http", scheme: "bearer", bearerFormat: "JWT" })
      .setDescription(`TOTAL VOICE ${APP_MODE} API Documentation`)
      .setVersion("0.0.1")
      .build();

    const document = SwaggerModule.createDocument(app, config);
    SwaggerModule.setup("api/total-voice", app, document);
  }
}

async function bootstrap() {
  // create nestjs app with fastify ::
  const app = await NestFactory.create<NestFastifyApplication>(
    AppModule,

    getFastifyAdapter(),
    // disable if app crashes without any output
    { bufferLogs: true, rawBody: true, bodyParser: true }
  );
  app.register(fastifyMultipart as any, {
    limits: {
      fileSize: 25 * 1024 * 1024 // 25MB file size limit
    }
  });
  // setup logging
  const logger = app.get(Logger);
  app.useLogger(logger);
  app.flushLogs();

  // listener for unhandled promise rejections
  process.on("unhandledRejection", (reason, promise) => {
    console.error("Unhandled Rejection at:", promise, "reason:", reason);
    // Ensure the process doesn't exit
  });

  // get port, api version from configService
  const configService = app.get<ConfigService>(ConfigService);
  const port = configService.get<number>("api.port");
  const version = configService.get<string>("api.version");
  const apiPrefix = configService.get<string>("api.apiPrefix");

  // Redis adapter for socket.io
  // const redisIoAdapter = new RedisIoAdapter(app, configService);
  // await redisIoAdapter.connectToRedis();
  // app.useWebSocketAdapter(redisIoAdapter);

  // app.enableCors();
  app.enableCors({
    //origin: "http://localhost:8081",
    origin: process.env.CLIENT_ORIGIN,
    credentials: true
  });
  
  app.useGlobalPipes(new ValidationPipe({ whitelist: true, transform: true }));
  app.setGlobalPrefix(apiPrefix);
  app.enableVersioning({
    defaultVersion: version,
    type: VersioningType.URI
  });

  setupSwagger(app);

  await app.listen(port, "0.0.0.0");
}

bootstrap();
