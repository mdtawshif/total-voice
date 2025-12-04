import { ApiProperty } from "@nestjs/swagger";
import { IsNotEmpty, IsOptional, IsString } from "class-validator";
import { ForgetPasswordDto } from "./forget-password.dto";
import {
  CustomIsEmail,
  CustomIsNotEmpty,
  CustomIsString
} from "@/common/validators/field-validators";

export class VerifyForgetPasswordCodeDto {
  @CustomIsString()
  @ApiProperty()
  code: string;

  @CustomIsEmail()
  @ApiProperty()
  email: string;
  
  @ApiProperty()
  @CustomIsNotEmpty({message: "PROVIDE_REQUIRED_FIELDS"})
  agency_id: string;

  @CustomIsString()
  @IsOptional()
  @ApiProperty({ required: false })
  team_uid: string;
}
