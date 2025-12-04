import { ApiProperty } from "@nestjs/swagger";
import {
  IsEmail,
  IsLowercase,
  IsNotEmpty,
  IsOptional,
  IsString,
  MinLength
} from "class-validator";
import { registerUserDto } from "./register-user.dto";
import {
  CustomIsEmail,
  CustomIsLowercase,
  CustomIsNotEmpty,
  CustomIsString,
  CustomMinLength
} from "@/common/validators/field-validators";

export class LoginUserDto {
  @ApiProperty()
  @CustomIsNotEmpty()
  @CustomIsEmail()
  @CustomIsLowercase()
  email: string;

  @ApiProperty()
  @CustomIsNotEmpty()
  @CustomMinLength(6)
  password: string;
}

export class ForceLoginUserDto {
  @ApiProperty()
  @CustomIsNotEmpty()
  @CustomIsEmail()
  @CustomIsLowercase()
  email: string;
}

