import { Module } from "@nestjs/common";
import { RedisModule } from "../redis/redis.module";
import { NumbersController } from "./numbers.controller";
import { NumbersService } from "./numbers.service";
import { PrismaService } from "nestjs-prisma";
import { HttpModule, HttpService } from "@nestjs/axios";
import { ConfigModule, ConfigService } from "@nestjs/config";
import { EmailService } from "../email/email.service";
import { MonitisationService } from "../user-settings/monitisation.service";
import { NumbersOrderService } from "./numbers-order.service";

@Module({
  imports: [RedisModule, ConfigModule, HttpModule],
  controllers: [NumbersController],
  providers: [NumbersService, NumbersOrderService, PrismaService, EmailService, MonitisationService],
  exports: [NumbersService, NumbersOrderService, MonitisationService]
})
export class NumbersModule {}
