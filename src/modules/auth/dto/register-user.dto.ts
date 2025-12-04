import {
  CustomIsBoolean,
  CustomIsEmail,
  CustomIsLowercase,
  CustomIsNotEmpty,
  CustomMinLength
} from "@/common/validators/field-validators";
import { ApiProperty } from "@nestjs/swagger";
import { IsNotEmpty, IsNumber, IsOptional, IsString } from "class-validator";

export class registerUserDto {
  @ApiProperty()
  @CustomIsNotEmpty()
  @CustomIsEmail()
  @CustomIsLowercase()
  email: string;

  @ApiProperty()
  @CustomIsNotEmpty()
  @CustomMinLength(6)
  password: string;

  @IsOptional()
  @ApiProperty()
  firstName?: string;

  @IsOptional()
  @ApiProperty()
  lastName?: string;

  @IsOptional()
  @ApiProperty()
  @IsString()
  team_name?: string;

  @IsOptional()
  @ApiProperty()
  @IsString()
  phone_number?: string;

  @ApiProperty()
  @IsNumber()
  @IsNotEmpty()
  package_id?: number;
}

export class hashPasswordDto {
  @ApiProperty()
  @CustomIsNotEmpty()
  @CustomMinLength(6)
  password: string;
}
