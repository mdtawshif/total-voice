import {
  CustomIsEmail,
  CustomIsNotEmpty,
  CustomMinLength
} from "@/common/validators/field-validators";
import { ApiProperty } from "@nestjs/swagger";
import {
  IsEmail,
  IsNotEmpty,
  IsOptional,
  IsString,
  MinLength
} from "class-validator";

export class MobileloginUserDto {
  @ApiProperty()
  @CustomIsNotEmpty()
  @CustomIsEmail()
  email: string;

  @ApiProperty()
  @CustomIsNotEmpty()
  @CustomMinLength(6)
  password: string;
}
