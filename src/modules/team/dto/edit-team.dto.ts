import { ApiProperty } from "@nestjs/swagger";
import {
  ArrayMinSize,
  ArrayNotEmpty,
  IsArray,
  IsEmail,
  IsEnum,
  IsNotEmpty,
  IsNumber,
  IsOptional,
  IsString
} from "class-validator";
import { UserStatus } from "./create-team.dto";
import { Type } from "class-transformer";

export enum UserRole {
  ADMIN = "ADMINISTRATOR",
  MANAGER = "MANAGER"
}
export class EditTeamMemberDto {
  @ApiProperty()
  @IsNotEmpty()
  @IsNumber()
  id: Number;

  @ApiProperty({ required: false })
  @IsOptional()
  @IsString()
  first_name?: string;

  @ApiProperty({ required: false })
  @IsOptional()
  @IsString()
  last_name?: string;

  @ApiProperty({ required: false })
  @IsOptional()
  @IsEmail()
  email?: string;

  @ApiProperty({ required: false })
  @IsOptional()
  @IsString()
  phone?: string;

  @ApiProperty({ required: false })
  @IsOptional()
  @IsString()
  @IsEnum(UserRole)
  role?: UserRole;

  @ApiProperty({ required: false, enum: UserStatus })
  @IsOptional()
  @IsEnum(UserStatus)
  status?: UserStatus;
}

export class AdminTeamMemberQueryDto {
  @IsNumber()
  @IsNotEmpty()
  @ApiProperty()
  @Type(() => Number)
  userId: Number;
}

export class DeleteTeamMemberDto {
  @ApiProperty()
  @IsNotEmpty()
  @IsNumber()
  @Type(() => Number)
  id: Number;
}

export class MemberAssingVirtualNumberDto {
  @ApiProperty()
  @IsNotEmpty()
  @Type(() => Number)
  @IsNumber()
  memberId: Number;

  @ApiProperty()
  @IsNotEmpty()
  @Type(() => Number)
  @IsNumber()
  virtualNumberId : Number;
}

export class BulkMemberAssignVirtualNumbersDto {
  @ApiProperty()
  @IsNotEmpty()
  @Type(() => Number)
  @IsNumber()
  memberId: number;

  @ApiProperty({ type: [Number] })
  @IsArray()
  @ArrayNotEmpty()
  @ArrayMinSize(1)
  @IsNumber({}, { each: true })
  virtualNumberIds: number[];
}

export class MemberUnAssignVirtualNumberDto {
  @ApiProperty()
  @IsNotEmpty()
  @Type(() => Number)
  @IsNumber()
  memberId: number;

  @ApiProperty()
  @IsNotEmpty()
  @Type(() => Number)
  @IsNumber()
  virtualNumberId: number;
}


export class GetVirtualNumbersQueryDto {
  @ApiProperty()
  @IsNotEmpty()
  @IsString()
  memberId?: string;
}
