import { QUEUE_NAMES } from "@/common/constants/queues.constants";
import { BullModule } from "@nestjs/bullmq";
import { Module } from "@nestjs/common";
import { TokenService } from "../auth/token.service";
import { VerificationCodeService } from "../auth/verification.service";
import { CommonService } from "../common/common.service";
import { RedisModule } from "../redis/redis.module";
import { UserService } from "./user.service";
import { UserController } from "./user.controller";
import { PrismaService } from "nestjs-prisma";
import { ConfigModule } from "@nestjs/config";
import { HttpModule } from "@nestjs/axios";
import { EmailService } from "../email/email.service";

@Module({
  controllers: [
    UserController
  ],
  providers: [
    UserService, PrismaService, EmailService
  ],
  imports: [
    RedisModule,HttpModule,ConfigModule
  ],
  exports: [UserService]
})
export class UserModule {}
