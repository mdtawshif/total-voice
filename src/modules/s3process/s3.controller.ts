import {
  Body,
  Controller,
  Get,
  Post,
  Query,
  Request,
  UseGuards
} from "@nestjs/common";
import { ApiBearerAuth, ApiTags } from "@nestjs/swagger";
import { CompleteMultipartDto } from "./dto/complete-multipart.dto";
import { CreateMultipartDto } from "./dto/create-multipart.dto";
import { MediaUploadSignedUrlDto } from "./dto/media-upload-signed-url.dto";
import { PartSignedUrlDto } from "./dto/part-signed-url.dto";
import { S3PutSignedUrlDto } from "./dto/put-signed-url.dto";
import { S3Service } from "./s3.service";
import { UserDto } from "../user/dto/user.dto";
import { AuthGuardWithoutPermission } from "@/common/guard/auth.guard-without-permission";

@ApiTags("S3")
@Controller("")
export class s3Controller {
  constructor(private readonly s3Service: S3Service) {}

  @ApiBearerAuth()
  @UseGuards(AuthGuardWithoutPermission)
  @Get("s3/put-signed-url")
  async getSignedUrl(
    @Query() s3PutSigned: S3PutSignedUrlDto,
    @Request() request: { user: UserDto }
  ) {
    const response = await this.s3Service.getPutS3SignedURL(
      request?.user,
      s3PutSigned
    );
    return response;
  }

  @Post("s3/media-upload-signed-url")
  async mediaUploadSignedUrl(
    @Body() mediaUploadSignedUrlDto: MediaUploadSignedUrlDto
  ) {
    const response = await this.s3Service.mediaUploadSignedUrl(
      mediaUploadSignedUrlDto
    );
    return response;
  }

  @Post("s3/create-multipart")
  createMultiPart(@Body() createMultipartDto: CreateMultipartDto) {
    return this.s3Service.createMultipart(createMultipartDto);
  }

  @Post("s3/part-upload-signed-url")
  partUploadSignedUrl(@Body() partSignedUrlDto: PartSignedUrlDto) {
    return this.s3Service.partUploadSignedUrl(partSignedUrlDto);
  }

  @Post("s3/complete-multipart")
  completeMultipart(@Body() completeMultipartDto: CompleteMultipartDto) {
    return this.s3Service.completeMultipart(completeMultipartDto);
  }
}
