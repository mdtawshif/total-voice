import {
  CustomIsEmail,
  CustomIsNotEmpty,
  CustomIsString
} from "@/common/validators/field-validators";
import { ApiProperty } from "@nestjs/swagger";
import { IsEmail, IsNotEmpty, IsOptional, IsString } from "class-validator";

export class VerifyRegistrationDto {
  @ApiProperty()
  @CustomIsNotEmpty()
  @CustomIsEmail()
  email: string;

  @CustomIsString()
  @CustomIsNotEmpty()
  @ApiProperty()
  code: string;

  @ApiProperty()
  @CustomIsNotEmpty()
  agency_id: string;

  @CustomIsString()
  @IsOptional()
  @ApiProperty({ required: false })
  team_uid: string;
}

export class SendVerificationCodeDto{
  @ApiProperty()
  @CustomIsNotEmpty()
  @IsEmail()
  email: string
}

export class VerifyVerificationCodeDto{
  @ApiProperty()
  @CustomIsNotEmpty()
  @CustomIsString()
  code: string
}
