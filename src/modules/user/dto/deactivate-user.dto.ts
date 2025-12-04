import { ApiProperty } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import { IsIn, IsNotEmpty, IsNumber, IsOptional, IsString } from 'class-validator';

export class DeactivateUserDto {
  @ApiProperty()
  @IsNotEmpty()
  @IsNumber()
  @Type(() => Number)
  id: number;

  @ApiProperty({ enum: ['now', 'after_30_days'] })
  @IsString()
  @IsNotEmpty()
  @IsIn(['now', 'after_30_days'])
  cancelType: 'now' | 'after_30_days';

  @ApiProperty({ required: false })
  @IsString()
  @IsOptional()
  message?: string;
}

export class ReactivateUserDto {
  @ApiProperty()
  @IsNotEmpty()
  @IsNumber()
  @Type(() => Number)
  id: number;
}