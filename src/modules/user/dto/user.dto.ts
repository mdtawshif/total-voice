import {
  CustomIsEmail,
  CustomIsLowercase,
  CustomIsNotEmpty,
  CustomIsString
} from "@/common/validators/field-validators";
import { ApiProperty } from "@nestjs/swagger";
import { YesNo } from "@prisma/client";
import { Transform, Type } from "class-transformer";
import { IsEnum, IsNotEmpty, IsNumber, IsOptional, IsString } from "class-validator";

export interface UsersSummary {
  incompleteUsers: number;
  trialUsers: number;
  paidUsers: number;
  inactiveUsers: number;
  totalUsers: number;
  totalCredit: number;
}

export type TopUserSummary = {
  userId: number;
  packageName: string | null;
  nextBillingDate: string | null; // or Date if you plan to parse
  topupAmount: number;
  currentCreditAmount: number;
  firstName: string;
  lastName: string | null;
  email: string;
  totalCalls: number;
  totalRevenue: number;
};

export class UserDto {

  @IsNumber()
  @IsNotEmpty()
  @ApiProperty()
  id: number;

  @IsNumber()
  @IsNotEmpty()
  @ApiProperty()
  currentCreditAmount: number;

  @ApiProperty()
  @CustomIsNotEmpty()
  @CustomIsEmail()
  @CustomIsLowercase()
  email: string;

  @ApiProperty()
  @IsNumber()
  @IsNotEmpty()
  @ApiProperty()
  teamId: number;

  @IsNumber()
  @IsNotEmpty()
  @ApiProperty()
  parentId: number;

  @IsNumber()
  @IsNotEmpty()
  @ApiProperty()
  roleId: number;

  @IsString()
  @IsNotEmpty()
  @ApiProperty()
  roleName: string;

  @IsString()
  @ApiProperty()
  @IsOptional()
  packageStatus: string;

  @ApiProperty()
  minimumCreditThreshold?: number | null;

  @ApiProperty()
  @IsNotEmpty()
  isEmailVerified: YesNo;
}

export enum UserStatusFilter {
  All = 'all',
  Paid = 'paid',
  Trial = 'trial',
  IncompleteRegisterUser = 'incomplete',
}

export class UserQueryFilterDto {
  @ApiProperty()
  @IsEnum(UserStatusFilter, { message: 'Status must be one of: all, paid, trial, incomplete' })
  status: UserStatusFilter;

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

}

export class ActivateUserDto {

  @IsNumber()
  @IsNotEmpty()
  @ApiProperty({ required: true })
  userId: number;

}

