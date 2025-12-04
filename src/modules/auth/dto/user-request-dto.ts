import {
  CustomIsBoolean,
  CustomIsNotEmpty,
  CustomIsNumber,
  CustomIsString
} from "@/common/validators/field-validators";
import { IsNumber, IsOptional, IsString } from "class-validator";

class FeatureDto {
  @IsString()
  service: string;

  @IsNumber()
  current_balance: number;
}

export class UserDto {
  @CustomIsNumber({ message: "AGENCY_ID_MUST_BE_A_NUMBER" })
  @IsOptional()
  agency_id: bigint;

  @CustomIsNotEmpty({ message: "UID_REQUIRED" })
  uid?: Buffer;

  @CustomIsNumber({ message: "USER_ID_MUST_BE_A_NUMBER" })
  @IsOptional()
  id?: bigint;

  @CustomIsString({ message: "STATUS_MUST_BE_STRING" })
  @IsOptional()
  status?: string;

  @CustomIsString({ message: "API_KEY_MUST_BE_STRING" })
  @IsOptional()
  api_key?: string;

  @CustomIsNumber({ message: "WORKSPACE_ID_MUST_BE_A_NUMBER" })
  @IsOptional()
  workspace_id?: bigint;

  @CustomIsNumber({ message: "TEAM_ID_MUST_BE_A_NUMBER" })
  @IsOptional()
  team_id?: bigint;

  @CustomIsNumber({ message: "PARENT_ID_MUST_BE_A_NUMBER" })
  @IsOptional()
  parent_id?: bigint;

  @CustomIsBoolean()
  @IsOptional()
  has_package?: boolean;

  @CustomIsString()
  @IsOptional()
  type?: string;
}
