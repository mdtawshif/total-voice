import { ApiProperty } from "@nestjs/swagger";
import { IsNotEmpty, IsString } from "class-validator";

export enum S3SubFolderEnum {
  BULK_PURCHASE = "bulk_purchase",
}

export class S3PutSignedUrlDto {
  @ApiProperty({ description: "Type of extension" })
  @IsString()
  @IsNotEmpty()
  extensionType: string;

  @ApiProperty({ description: "Name of the file" })
  @IsString()
  @IsNotEmpty()
  filename: string;

  @ApiProperty({
    description: "Optional action name",
    required: false,
    default: S3SubFolderEnum.BULK_PURCHASE,
    enum: S3SubFolderEnum
  })
  actionName?: S3SubFolderEnum;
}
