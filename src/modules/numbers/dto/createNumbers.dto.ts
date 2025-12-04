import { ApiProperty } from "@nestjs/swagger";
import { Type } from "class-transformer";
import {
  ArrayNotEmpty,
  IsArray,
  IsBoolean,
  IsDateString,
  IsEnum,
  IsIn,
  IsNotEmpty,
  IsNumber,
  IsNumberString,
  IsOptional,
  IsPhoneNumber,
  IsString,
  Min
} from "class-validator";

export enum addNumbersStatus {
  PENDING = "PENDING",
  PROCESSING = "PROCESSING",
  PROCESSED = "PROCESSED"
}

export class AddNumbersDto {
  @ApiProperty()
  @IsNotEmpty()
  @IsString()
  campaign_name: string;

  @ApiProperty()
  @IsString()
  @IsOptional()
  forward_number?: string;

  @ApiProperty()
  @IsNumber()
  @IsOptional()
  call_flow_id?: number;

  @ApiProperty()
  @IsNotEmpty()
  @IsNumber()
  max_number: number;

  @ApiProperty()
  @IsNumber()
  @IsOptional()
  total_number_buy?: number; // Made optional to allow defaulting to 0

  @ApiProperty()
  @IsEnum(addNumbersStatus)
  @IsOptional()
  status?: addNumbersStatus;

  @ApiProperty()
  @IsString()
  @IsOptional()
  log?: string;
}

export class NumberPurchaseResponseDto {

  message?: string;
  statusCode?: number;
  sid?: string;

}

export class SearchNumbersDto {

  @ApiProperty({ required: true })
  @IsString()
  @IsNotEmpty()
  areaCode?: string;

  @ApiProperty({ required: true, enum: ['true', 'false'] })
  @IsOptional()
  @IsIn(['true', 'false'])
  local?: string;

  @ApiProperty({ required: true, enum: ['true', 'false'] })
  @IsOptional()
  @IsIn(['true', 'false'])
  tollfree?: string;

  @ApiProperty({ required: false })
  @IsOptional()
  @IsString()
  exchangeCode?: string;

  @ApiProperty({ required: true })
  @IsOptional()
  @IsNumberString()
  limit?: string;
}

// dto/order-tn.dto.ts
export class OrderTnDto {
  @ApiProperty()
  @IsString()
  virtual_number: string;

  @ApiProperty({ required: false })
  @IsOptional()
  @IsString()
  @IsPhoneNumber('US')
  forward_number?: string;

  @ApiProperty()
  @IsString()
  campaign_name: string;

  @ApiProperty()
  @IsNumber()
  @IsOptional()
  call_flow_id: number;
}

export class SetCallForwardingDto {
  @ApiProperty()
  @IsString()
  tn: string; // virtual number

  @ApiProperty()
  @IsString()
  forwardNumber: string; // number to forward calls to
}

export class DeleteNumberDto {
  @IsString()
  @ApiProperty()
  @IsNotEmpty()
  telephoneNumber: string;
}

export class DeleteBulkNumberDto {
  @ApiProperty({ type: [String], example: ['+15555550123', '+15555550124'] })
  @IsArray()
  @ArrayNotEmpty()
  @IsString({ each: true })
  telephoneNumbers: string[];
}

export class GetCallerInformationDto {
  @IsString()
  @ApiProperty()
  @IsNotEmpty()
  Number: string;
}

export class FetchCallRecordDto {
  @ApiProperty()
  @IsString()
  @IsNotEmpty()
  startTimestamp: string;

  @ApiProperty()
  @IsString()
  @IsNotEmpty()
  endTimestamp: string;

  @ApiProperty({ required: false })
  @IsOptional()
  @IsString()
  type?: string;
}

export class UpdateForwardNumberDto {
  @ApiProperty()
  @IsNumber()
  virtualNumberId: number;

  @ApiProperty()
  @IsString()
  virtualNumber: string;

  @ApiProperty()
  @IsString()
  forwardNumber: string;

  @ApiProperty()
  @IsString()
  campaignName: string;

}

export class UpdateVirtualNumberCallFlowDto {
  @ApiProperty()
  @IsNumber()
  virtualNumberId: number;

  @ApiProperty()
  @IsNumber()
  callFlowId: number;

  @ApiProperty()
  @IsString()
  campaignName: string;

}


export class VirtualNumberDetailDto {

  @ApiProperty()
  @IsNumber()
  @IsNotEmpty()
  @Type(() => Number) // 👈 This converts query string to number
  virtualNumberId: number;

}

export class CallLogDetails {

  @ApiProperty()
  @IsNumber()
  @IsNotEmpty()
  @Type(() => Number) // 👈 This converts query string to number
  virtualNumberId: number;

  @ApiProperty({ example: '2025-03-15', required: false })
  @IsDateString()
  @IsOptional()
  from_date?: string;

  @ApiProperty({ example: '2025-04-15', required: false })
  @IsDateString()
  @IsOptional()
  to_date?: string;
}

export class UpdateVirtualNumberMonitizationDto {

  @ApiProperty()
  @IsNumber()
  @IsNotEmpty()
  @Type(() => Number) // 👈 This converts query string to number
  virtualNumberId: number;

  @ApiProperty()
  @IsNumber()
  @Type(() => Number) // 👈 This converts query string to number
  revenue: number;

  @ApiProperty()
  @IsNumber()
  @Type(() => Number) // 👈 This converts query string to number
  maturityThresholdValue: number;

}

export class GetPerformanceReportOfVirtualNumber {

  @ApiProperty()
  @IsNumber()
  @IsNotEmpty()
  @Type(() => Number) // 👈 This converts query string to number
  virtualNumberId: number;
}

export class BulkOrderVirtualNumbersDto {
  @ApiProperty()
  @IsString()
  @IsNotEmpty()
  campaign_name: string;

  @ApiProperty({ required: false })
  @IsOptional()
  @IsPhoneNumber('US')
  forward_number?: string;

  @ApiProperty({ required: false })
  @IsOptional()
  @IsNumber()
  call_flow_id?: number;

  @ApiProperty()
  @IsNumber()
  @Min(1)
  max_numbers: number;

  @ApiProperty()
  @IsString()
  @IsNotEmpty()
  area_code: string;
}

export class SingleNumberPurchaseRequestData {
  @IsString()
  virtualNumber?: string;

  @IsString()
  forwardNumber?: string;

  @IsString()
  campaignName?: string;

  @IsString()
  areaCode?: string;

  @IsNumber()
  callFlowId?: number;
}