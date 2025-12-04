import { ApiProperty } from "@nestjs/swagger";
import { Type } from "class-transformer";
import { isEnum, IsEnum, IsNotEmpty, IsNumber, IsOptional, IsString } from "class-validator";


export enum BlockDuration {
    PERMANENT = "PERMANENT",
    DAYS_30 = "DAYS_30",
    DAYS_60 = "DAYS_60",
    DAYS_90 = "DAYS_90"
}
export class CreateBlockedNumberDto {
    @ApiProperty()
    @IsString()
    @IsNotEmpty()
    pattern: string;
  
    @ApiProperty()
    @IsOptional()
    @IsString()
    reason?: string;
  
    @ApiProperty()
    @IsEnum(BlockDuration)
    blockDuration: BlockDuration;
  }

  export class UnblockNumberDto {
    @ApiProperty()
    @IsNumber()
    @Type(() => Number)
    id: number;
  }