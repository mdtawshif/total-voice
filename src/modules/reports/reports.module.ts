import { Module } from "@nestjs/common";
import { RedisModule } from "../redis/redis.module";
import { PrismaService } from "nestjs-prisma";
import { HttpModule, HttpService } from "@nestjs/axios";
import { ConfigModule, ConfigService } from "@nestjs/config";
import { ReportController } from "./reports.controller";
import { ReportService } from "./reports.service";
import { EmailService } from "../email/email.service";

@Module({
  imports: [RedisModule, ConfigModule, HttpModule],
  controllers: [ReportController],
  providers: [ReportService, PrismaService, EmailService],
  exports: [ReportService]
})
export class ReportModule {}
