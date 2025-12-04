import { ApiProperty } from "@nestjs/swagger";
import {
  IsEmail,
  IsEnum,
  IsNotEmpty,
  IsOptional,
  IsString
} from "class-validator";

export enum UserStatus {
  ACTIVE = "ACTIVE",
  INACTIVE = "INACTIVE",
  DELETED = "DELETED",
  ARCHIVED = "ARCHIVED",
  PENDING = "PENDING",
  NEED_TO_RESET_CREDENTIAL = "NEED_TO_RESET_CREDENTIAL"
}

export enum UserRole {
  ADMIN = "ADMINISTRATOR",
  MANAGER = "MANAGER"
}

export class AddTeamMemberDto {
  @ApiProperty()
  @IsNotEmpty()
  @IsString()
  first_name: string;

  @ApiProperty()
  @IsNotEmpty()
  @IsString()
  last_name: string;

  @ApiProperty()
  @IsNotEmpty()
  @IsEmail()
  email: string;

  @ApiProperty()
  @IsOptional()
  @IsString()
  phone?: string;

  // @ApiProperty()
  // @IsNotEmpty()
  // @IsString()
  // @IsEnum(UserRole)
  // role: UserRole;

  @IsEnum(UserStatus)
  @IsOptional()
  status: UserStatus;
}
