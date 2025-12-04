import { Module } from "@nestjs/common";
import { RedisModule } from "../redis/redis.module";
import { PrismaService } from "nestjs-prisma";
import { NotificationController } from "./notification.controller";
import { NotificationService } from "./notification.service";
import { EmailService } from "../email/email.service";

@Module({
  imports: [RedisModule],
  controllers: [NotificationController],
  providers: [NotificationService, PrismaService, EmailService],
  exports: [NotificationService]
})
export class NotificationModule {}
