import { Injectable } from "@nestjs/common";
import { InjectPinoLogger, PinoLogger } from "nestjs-pino";

import S3Multipart, {
  getS3MultipartClient
} from "@/utils/custom-s3-multipart-utility";

import {
  returnError,
  returnSuccess
} from "../../common/helpers/response-handler.helper";

import { getPutS3PreSignedURL } from "@/utils/s3-utility";
import { CompleteMultipartDto } from "./dto/complete-multipart.dto";
import { CreateMultipartDto } from "./dto/create-multipart.dto";
import { MediaUploadSignedUrlDto } from "./dto/media-upload-signed-url.dto";
import { PartSignedUrlDto } from "./dto/part-signed-url.dto";
import { S3PutSignedUrlDto } from "./dto/put-signed-url.dto";
import { UserDto } from "../user/dto/user.dto";

@Injectable()
export class S3Service {
  s3MultipartClient: S3Multipart;

  constructor(
    @InjectPinoLogger(S3Service.name)
    private readonly logger: PinoLogger
  ) {
    this.s3MultipartClient = getS3MultipartClient();
  }

  async getPutS3SignedURL(user: UserDto, s3PutSigned: S3PutSignedUrlDto) {
    try {
      const folderName = s3PutSigned?.actionName
        ? s3PutSigned?.actionName
        : "bulk_purchase";
      const subFolder = `${user.teamId}/${folderName?.toLocaleLowerCase()}`;

      const data = await getPutS3PreSignedURL(
        s3PutSigned?.extensionType, 
        s3PutSigned?.filename,
        subFolder
      );
      return returnSuccess(200, "Success", data);
    } catch (error) {
      this.logger.error(error);
      return returnError(400, error);
    }
  }

  async mediaUploadSignedUrl(mediaUploadSignedUrlDto: MediaUploadSignedUrlDto) {
    try {
      const data = await this.s3MultipartClient.mediaUploadSignedUrl(
        mediaUploadSignedUrlDto.filename
      );
      return returnSuccess(200, "upload url created", data);
    } catch (error) {
      this.logger.error(error);
      return returnError(500, "failed to create upload url");
    }
  }

  async createMultipart(createMultipartDto: CreateMultipartDto) {
    try {
      const data = await this.s3MultipartClient.createMultipartUpload(
        createMultipartDto.filename
      );

      return returnSuccess(200, "multipart upload url created", data);
    } catch (error) {
      this.logger.error(error);
      return returnError(500, "failed to create upload url");
    }
  }

  async partUploadSignedUrl(partSignedUrlDto: PartSignedUrlDto) {
    try {
      const data = await this.s3MultipartClient.getPartUploadUrl(
        partSignedUrlDto.uploadId,
        partSignedUrlDto.filePath,
        partSignedUrlDto.partNumber
      );
      return returnSuccess(200, "part upload url created", data);
    } catch (error) {
      this.logger.error(error);
      return returnError(500, "failed to create part upload url");
    }
  }

  async completeMultipart(completeMultipartDto: CompleteMultipartDto) {
    try {
      const data = await this.s3MultipartClient.completeUpload(
        completeMultipartDto.filePath,
        completeMultipartDto.uploadId,
        completeMultipartDto.completedParts
      );

      return returnSuccess(200, "upload created", data);
    } catch (error) {
      this.logger.error(error);
      return returnError(500, "failed to complete multipart upload");
    }
  }
}
