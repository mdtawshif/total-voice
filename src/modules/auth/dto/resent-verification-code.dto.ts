import {
  CustomIsEnum,
  CustomIsNotEmpty,
  CustomIsString
} from "@/common/validators/field-validators";
import { ApiProperty } from "@nestjs/swagger";
import {
  IsEmail,
  IsEnum,
  IsNotEmpty,
  IsOptional,
  IsString
} from "class-validator";

enum ResentType {
  "registration" = "registration",
  "forgetPassword" = "forgetPassword"
}

export class ResentVerificationCodeDto {
  @ApiProperty()
  @CustomIsNotEmpty()
  @IsEmail()
  email: string;

  @ApiProperty()
  @CustomIsEnum(ResentType)
  @IsNotEmpty()
  resent_type: string;

  @ApiProperty()
  @CustomIsNotEmpty()
  agency_uid: string;

  @CustomIsString()
  @IsOptional()
  @ApiProperty({ required: false })
  team_uid: string;
}
