import {
  CustomIsEmail,
  CustomIsLowercase,
  CustomIsNotEmpty,
  CustomMinLength
} from "@/common/validators/field-validators";
import { ApiProperty } from "@nestjs/swagger";
import { IsOptional } from "class-validator";

export class templateCreatorRegisterUserDto {
  @ApiProperty()
  @CustomIsNotEmpty()
  @CustomIsEmail()
  @CustomIsLowercase()
  email: string;

  @ApiProperty()
  @IsOptional()
  @CustomMinLength(6)
  password: string;

  @ApiProperty()
  @CustomIsNotEmpty()
  agency_id: string;

  @CustomIsNotEmpty()
  @ApiProperty()
  username?: string; // Remove later

  @IsOptional()
  @ApiProperty()
  firstName?: string;

  @IsOptional()
  @ApiProperty()
  lastName?: string;
}
