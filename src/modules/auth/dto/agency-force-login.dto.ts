import { ApiProperty } from "@nestjs/swagger";
import {
  IsNotEmpty,
  IsNumber,
  IsSemVer,
  IsString,
  MinLength
} from "class-validator";

export class AgencyForceLoginDto {
  @ApiProperty()
  @IsNotEmpty()
  @IsNumber()
  agency_id: number;

  @ApiProperty()
  @IsNotEmpty()
  @IsString()
  api_key: string;
}
