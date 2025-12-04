import { HttpModule } from "@nestjs/axios";
import { Module } from "@nestjs/common";
import { ConfigModule } from "@nestjs/config";
import { PrismaService } from "nestjs-prisma";
import { RedisModule } from "../redis/redis.module";
import { MonitisationController } from "./monitisation.controller";
import { MonitisationService } from "./monitisation.service";

@Module({
  imports: [RedisModule, ConfigModule, HttpModule],
  controllers: [MonitisationController],
  providers: [MonitisationService, PrismaService],
  exports: [MonitisationService]
})
export class MonitisationModule {}
