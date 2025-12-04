import { ApiProperty } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import {
    IsString,
    IsOptional,
    IsNotEmpty,
    IsPhoneNumber,
    IsNumber,
    Min,
    Max,
    IsEnum,
    IsArray,
    ArrayNotEmpty,
  } from 'class-validator';
  
 export enum ThresholdUnit {
  MINUTE,
  HOUR,
  DAY,
  MONTH,
  }
  /*
    userId: user.id,
    teamId: user.teamId,
    name: data.name,
    forwardNumber: data.forward_number,
    maturityThresholdValue: data.call_pricing,
    duplicateThresholdValue: data.threshold_value ? (data.threshold_value) : undefined,
    duplicateThresholdUnit: ThresholdUnit[data.threshold_unit],
    totalCalls: 0,
    totalRevenue: 0,
    totalCost: 0,
    revenue: 0,
    cost: 0
  */
  export class CreateCallFlowDto {
    @ApiProperty()
    @IsString()
    @IsNotEmpty()
    name: string;
  
    @ApiProperty()
    @IsPhoneNumber('US')
    @IsNotEmpty()
    forwardNumber: string;
  
    @ApiProperty()
    @IsNumber({ maxDecimalPlaces: 4 })
    @Min(0)
    @IsNotEmpty()
    revenue: number;
  
    @ApiProperty()
    @IsNumber()
    @Min(0)
    @IsNotEmpty()
    maturityThresholdValue: number;
  
    @ApiProperty()
    @IsNotEmpty()
    @IsNumber()
    @Min(0)
    duplicateThresholdValue?: number;
  
    @ApiProperty()
    @IsNotEmpty()
    @IsEnum(ThresholdUnit)
    duplicateThresholdUnit?: string;
  }

  export class AssignVirtualNumberDto {
    @ApiProperty()
    @IsNotEmpty()
    @IsNumber()
    virtualNumberId: number

    @ApiProperty()
    @IsNotEmpty()
    @IsNumber()
    callFlowId: number
  }


export class AssignVirtualNumbersDto {
    @ApiProperty({
      type: [Number],
      description: "Array of Virtual Number IDs to assign"
    })
    @IsArray()
    @ArrayNotEmpty({ message: "At least one virtual number ID is required" })
    @IsNumber({}, { each: true }) // Validate each item is a number
    virtualNumberIds: number[];

    @ApiProperty()
    @IsNotEmpty()
    @IsNumber()
    callFlowId: number
  }

  export class UpdateCallFlowDto {
    @ApiProperty()
    @IsNotEmpty()
    @IsNumber()
    id: number

    @ApiProperty()
    @IsString()
    @IsNotEmpty()
    name: string;
  
    @ApiProperty()
    @IsPhoneNumber('US')
    forwardNumber: string;
  
    @ApiProperty()
    @IsNumber({ maxDecimalPlaces: 4 })
    @Min(0)
    revenue: number;
  
    @ApiProperty()
    @IsNumber()
    @Min(0)
    maturityThresholdValue: number;
  
    @ApiProperty()
    @IsOptional()
    @IsNumber()
    @Min(0)
    duplicateThresholdValue?: number;
  
    @ApiProperty()
    @IsOptional()
    @IsEnum(ThresholdUnit)
    duplicateThresholdUnit?: string;
  }
  
  export class DeleteCallFlowDto {
    @IsNotEmpty()
    @IsNumber()
    @ApiProperty()
    @Type(() => Number)
    id: number
  }