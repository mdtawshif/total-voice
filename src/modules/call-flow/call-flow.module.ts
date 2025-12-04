import { Module } from "@nestjs/common";
import { RedisModule } from "../redis/redis.module";
import { PrismaService } from "nestjs-prisma";
import { CallFlowController } from "./call-flow.controller";
import { CallFlowService } from "./call-flow.service";
import { HttpModule, HttpService } from "@nestjs/axios";
import { ConfigModule, ConfigService } from "@nestjs/config";

@Module({
  imports: [RedisModule,ConfigModule, HttpModule],
  controllers: [CallFlowController],
  providers: [CallFlowService, PrismaService],
  exports: [CallFlowService]
})
export class CallFlowModule {}
