import { IsArray, ArrayNotEmpty, IsNumber, IsPositive, IsNotEmpty, IsString, IsOptional, IsPhoneNumber } from 'class-validator';
import { Type } from 'class-transformer';
import { ApiProperty } from '@nestjs/swagger';

export class AssignVirtualNumbersDto {
  @ApiProperty()
  @IsArray()
  @ArrayNotEmpty()
  @Type(() => Number)
  @IsNumber({}, { each: true })
  virtualNumberIds: number[];

  @ApiProperty()
  @IsNumber()
  @IsNotEmpty()
  @Type(() => Number)
  callFlowId: number;
}

export class SaveS3FilePathDto {
  @ApiProperty({ required: false })
  @IsOptional()
  @IsNumber()
  @Type(() => Number)
  callFlowId?: number;

  @ApiProperty({ required: false })
  @IsOptional()
  @IsPhoneNumber('US')
  forwardNumber?: string;

  @ApiProperty()
  @IsString()
  @IsNotEmpty()
  filePath: string;

  @ApiProperty({ description: "Name of the file" })
  @IsString()
  @IsNotEmpty()
  fileName: string;
}

export class bownloadDto {
  @ApiProperty()
  @IsString()
  @IsNotEmpty()
  filePath: string;
}