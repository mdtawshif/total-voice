import { CustomIsBoolean, CustomIsString } from "@/common/validators/field-validators";
import { ApiProperty, ApiPropertyOptional } from "@nestjs/swagger";
import { Transform, Type } from "class-transformer";
import { IsArray, IsDateString, IsEmail, IsEnum, IsNotEmpty, IsNumber, IsOptional, ValidateNested } from "class-validator";

export class GetCallReportsDto {
  @ApiProperty({ example: '2025-03-15' })
  @IsDateString()
  from_date: string;

  @ApiProperty({ example: '2025-04-15' })
  @IsDateString()
  to_date: string;
}

export enum CallDurationComparator {
  GREATER_THAN = '>',
  GREATER_THAN_EQUAL = '>=',
  LESS_THAN = '<',
  LESS_THAN_EQUAL = '<=',
  EQUAL = '='
}

export enum LastCallReceivedComparator {
  GREATER_THAN = '>',
  LESS_THAN = '<',
  GREATER_THAN_EQUAL = '>=',
  LESS_THAN_EQUAL = '<=',
  EQUAL = '='
}

export class LastCallReceivedFilter {
  @ApiProperty({ enum: LastCallReceivedComparator, example: '<' })
  @IsEnum(LastCallReceivedComparator)
  @IsOptional() // ✅ Add this
  comparator?: LastCallReceivedComparator;

  @ApiProperty({ example: 3, description: 'Number of days for comparison (e.g., last call received within X days)' })
  @IsNumber()
  @IsOptional() // ✅ Add this
  @Transform(({ value }) => Number(value))
  value?: number;
}

export class CallDurationFilter {
  @ApiProperty({ enum: CallDurationComparator, example: '>' })
  @IsEnum(CallDurationComparator)
  @IsOptional() // ✅ Add this
  comparator?: CallDurationComparator;

  @ApiProperty({ example: 45 })
  @IsNumber()
  @Transform(({ value }) => Number(value))
  @IsOptional() // ✅ Add this
  value?: number;
}

export class GetCallReportHistoryDto {

  @ApiProperty({ example: '2025-03-15' })
  @IsDateString()
  from_date: string;

  @ApiProperty({ example: '2025-04-15' })
  @IsDateString()
  to_date: string;

  @CustomIsString({ message: "SEARCH_KEY_MUST_BE_STRING" })
  @IsOptional()
  @ApiProperty({ required: false })
  query?: string; // SearchKey

  @IsOptional()
  @ApiProperty({ required: false })
  @Transform(({ value }) => {
    if (typeof value === "string") {
      return Number(value);
    }
    return value;
  })
  perPage?: number;

  @IsOptional()
  @ApiProperty({ required: false })
  @Transform(({ value }) => {
    if (typeof value === "string") {
      return Number(value);
    }
    return value;
  })
  page?: number;

  @CustomIsBoolean()
  @CustomIsBoolean()
  @IsOptional()
  @ApiProperty({ required: false })
  @Transform(({ value }) => value === "true" || value === true)
  needPagination?: boolean;


}

export class ContactCallReportsDto {

  @ApiProperty()
  @IsNumber()
  @IsNotEmpty()
  @Type(() => Number)
  contactId: number
}

export class VirtualNumberCallReportFilterDto {

  @ApiProperty()
  @IsNumber()
  @IsNotEmpty()
  @Type(() => Number)
  virtualNumberId: number

  @ApiProperty({ example: '2025-03-15' })
  @IsDateString()
  from_date: string;

  @ApiProperty({ example: '2025-04-15' })
  @IsDateString()
  to_date: string;

  @CustomIsString({ message: "SEARCH_KEY_MUST_BE_STRING" })
  @IsOptional()
  @ApiProperty({ required: false })
  query?: string; // SearchKey

  @IsOptional()
  @ApiProperty({ required: false })
  @Transform(({ value }) => {
    if (typeof value === "string") {
      return Number(value);
    }
    return value;
  })
  perPage?: number;

  @IsOptional()
  @ApiProperty({ required: false })
  @Transform(({ value }) => {
    if (typeof value === "string") {
      return Number(value);
    }
    return value;
  })
  page?: number;

  @CustomIsBoolean()
  @CustomIsBoolean()
  @IsOptional()
  @ApiProperty({ required: false })
  @Transform(({ value }) => value === "true" || value === true)
  needPagination?: boolean;

  @IsOptional()
  @ValidateNested()
  @Type(() => CallDurationFilter)
  @ApiPropertyOptional({ required: false, type: () => CallDurationFilter }) // ✅ fix here
  callDuration?: CallDurationFilter;

  @IsOptional()
  @ValidateNested()
  @Type(() => LastCallReceivedFilter)
  @ApiPropertyOptional({ required: false, type: () => LastCallReceivedFilter }) // ✅ fix here
  lastCallReceived?: LastCallReceivedFilter;

}

export class CallReportFilterDto {

  @ApiProperty({ example: '2025-03-15' })
  @IsDateString()
  from_date: string;

  @ApiProperty({ example: '2025-04-15' })
  @IsDateString()
  to_date: string;

  @CustomIsString({ message: "SEARCH_KEY_MUST_BE_STRING" })
  @IsOptional()
  @ApiProperty({ required: false })
  query?: string; // SearchKey

  @IsOptional()
  @ApiProperty({ required: false })
  @Transform(({ value }) => {
    if (typeof value === "string") {
      return Number(value);
    }
    return value;
  })
  perPage?: number;

  @IsOptional()
  @ApiProperty({ required: false })
  @Transform(({ value }) => {
    if (typeof value === "string") {
      return Number(value);
    }
    return value;
  })
  page?: number;

  @CustomIsBoolean()
  @CustomIsBoolean()
  @IsOptional()
  @ApiProperty({ required: false })
  @Transform(({ value }) => value === "true" || value === true)
  needPagination?: boolean;


  @IsOptional()
  @IsArray()
  @ApiProperty({ type: [String], required: false })
  @Transform(({ value }) => {
    if (typeof value === 'string') {
      return value.split(',').map(v => BigInt(v));
    }
    if (Array.isArray(value)) {
      return value.map(v => BigInt(v));
    }
    return [];
  })
  virtualNumberIds: bigint[] = [];

  @IsOptional()
  @IsArray()
  @ApiProperty({ type: [String], required: false })
  @Transform(({ value }) => {
    if (typeof value === 'string') {
      return value.split(',').map(v => BigInt(v));
    }
    if (Array.isArray(value)) {
      return value.map(v => BigInt(v));
    }
    return [];
  })
  callFlowIds: bigint[] = [];

  @IsOptional()
  @ValidateNested()
  @Type(() => CallDurationFilter)
  @ApiPropertyOptional({ type: CallDurationFilter, required: false })
  callDuration?: CallDurationFilter;

  @IsOptional()
  @ValidateNested()
  @Type(() => LastCallReceivedFilter)
  @ApiPropertyOptional({ type: LastCallReceivedFilter, required: false })
  lastCallReceived?: LastCallReceivedFilter;

}

export class GetVirtualNumberCallReportsDto {

  @ApiProperty()
  @IsNumber()
  @IsNotEmpty()
  @Type(() => Number)
  virtualNumberId: number

  @ApiProperty({ example: '2025-03-15' })
  @IsDateString()
  from_date: string;

  @ApiProperty({ example: '2025-04-15' })
  @IsDateString()
  to_date: string;
}

export class SendInvoiceDto {
  @ApiProperty()
  @IsEmail()
  to: string;
}

export class UserRequestReportDto {
  fileName: string;
  forwardNumber: string | null;
  totalNumber: number;
  status: string;
}

export class UserReportsDto {
  @ApiProperty()
  @IsNumber()
  @IsNotEmpty()
  @Type(() => Number)
  id: number
}

export class UserFlowReportEntryDto {
  @ApiProperty({ example: '2025-07-22' })
  date: string;

  @ApiProperty({ example: 'Starter Plan' })
  packageName: string;

  @ApiProperty({ example: 'TRIALING' })
  packageStatus: string;

  @ApiProperty({ example: 5 })
  count: number;
}

export class GetUserFlowReportFilterDto {

  @ApiProperty({ example: '2025-03-15', required: true })
  @IsDateString()
  from_date: string;

  @ApiProperty({ example: '2025-04-15', required: true })
  @IsDateString()
  to_date: string;

}
