import { ApiProperty } from "@nestjs/swagger";
import { IsNumber, IsOptional, IsPositive } from "class-validator";

export class UpdateMonetisationDto {
  @ApiProperty()
  @IsOptional()
  @IsNumber()
  @IsPositive()
  revenue_amount?: number;

  @ApiProperty()
  @IsOptional()
  @IsNumber()
  @IsPositive()
  maturity_threshold_value: number;
}
