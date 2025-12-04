import { Module } from "@nestjs/common";
import { ConfigModule, ConfigService } from "@nestjs/config";
import { LoggerModule } from "nestjs-pino";
import { PrismaModule } from "nestjs-prisma";

// config
import apiConfig from "@/config/api.config";
import appConfig from "@/config/app.config";

// logger
import { logger } from "@/logger/pino.logger";

// modules

import { BullModule } from "@nestjs/bullmq";
import { APP_FILTER, APP_GUARD, APP_INTERCEPTOR } from "@nestjs/core";
import { ThrottlerGuard, ThrottlerModule } from "@nestjs/throttler";
import { AppController } from "./app.controller";
import { AppService } from "./app.service";
import { CustomExceptionFilter } from "./common/filters/error-format.filter";
import { ResponseFormatInterceptor } from "./common/interceptors/response.interceptor";
import { TranslationService } from "./common/translation.service";
import { AuthModule } from "./modules/auth/auth.module";
import { RedisModule } from "./modules/redis/redis.module";
import { S3Module } from "./modules/s3process/s3.module";
import { TasksModule } from "./modules/tasks/tasks.module";
import { NumbersModule } from "./modules/numbers/numbers.module";
import { CallFlowModule } from "./modules/call-flow/call-flow.module";
import { ReportModule } from "./modules/reports/reports.module";
import { ContactsModule } from "./modules/contacts/contacts.module";
import { TeamModule } from "./modules/team/team.module";
import { BillingPackageModule } from "./modules/billing-package/billing-package.module";
import { UserModule } from "./modules/user/user.module";
import { PaymentModule } from "./modules/payment/payment.module";
import { MonitisationModule } from "./modules/user-settings/monitisation.module";
import { NotificationModule } from "./modules/notification/notification.module";

@Module({
  imports: [
    ConfigModule.forRoot({
      load: [appConfig, apiConfig],
      isGlobal: true,
      cache: true
    }),

    LoggerModule.forRoot({
      pinoHttp: {
        logger
      }
    }),

    // ScheduleModule.forRoot(), Using Bull MQ Reputable jobs

    ThrottlerModule.forRootAsync({
      imports: [ConfigModule],
      useFactory: (config: ConfigService) => {
        return {
          throttlers: [
            {
              ttl: config.get<number>("app.throttleTime"),
              limit: config.get<number>("app.throttleLimit")
            }
          ],
          errorMessage: "Too many requests. Please try again later."
        };
      },
      inject: [ConfigService]
    }),

    PrismaModule.forRoot({
      isGlobal: true
    }),

    BullModule.forRootAsync({
      imports: [ConfigModule],
      useFactory: async (configService: ConfigService) => {
        let password: string;
        const useRedisPassword = configService.get<string>(
          "app.useRedisPassword"
        );
        if (useRedisPassword) {
          password = configService.get<string>("app.redisPassword");
        }
        const bullPruneAgeSeconds = configService.get<number>(
          "app.bullPruneAgeSeconds"
        );
        const bullPruneKeepCount = configService.get<number>(
          "app.bullPruneKeepCount"
        );
        const bullPruneFailedAgeSeconds = configService.get<number>(
          "app.bullPruneFailedAgeSeconds"
        );
        const bullPruneFailedKeepCount = configService.get<number>(
          "app.bullPruneFailedKeepCount"
        );

        return {
          defaultJobOptions: {
            removeOnComplete: {
              age: bullPruneAgeSeconds,
              count: bullPruneKeepCount
            },
            removeOnFail: {
              age: bullPruneFailedAgeSeconds,
              count: bullPruneFailedKeepCount
            },
            attempts: 2,
            backoff: {
              type: "exponential",
              delay: 10 * 1000
            }
          },
          connection: {
            host: configService.get<string>("app.redisHost"),
            port: configService.get<number>("app.redisPort"),
            password
          }
        };
      },
      inject: [ConfigService]
    }),

    AuthModule,
    S3Module,
    RedisModule,
    TasksModule,
    NumbersModule,
    CallFlowModule,
    ReportModule,
    ContactsModule,
    TeamModule,
    BillingPackageModule,
    UserModule,
    PaymentModule,
    MonitisationModule,
    NotificationModule
  ],
  controllers: [AppController],
  providers: [
    AppService,
    TranslationService,
    {
      provide: APP_GUARD,
      useClass: ThrottlerGuard
    },
    {
      provide: APP_INTERCEPTOR,
      useFactory: (translationService: TranslationService) =>
        new ResponseFormatInterceptor(translationService),
      inject: [TranslationService]
    },
    {
      provide: APP_FILTER,
      useClass: CustomExceptionFilter
    }
  ]
})
export class AppModule {}
