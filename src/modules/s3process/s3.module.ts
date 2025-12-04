import { Module } from "@nestjs/common";
import { s3Controller } from "./s3.controller";
import { S3Service } from "./s3.service";

@Module({
  controllers: [s3Controller],
  providers: [S3Service],
  imports: []
})
export class S3Module {}
