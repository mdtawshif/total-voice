import { CustomIsNotEmpty } from "@/common/validators/field-validators";
import { ApiProperty } from "@nestjs/swagger";
import { IsArray, IsNotEmpty, IsNumber, IsString } from "class-validator";

export class SettingItemDto {
  @ApiProperty()
  @IsString()
  @IsNotEmpty()
  settingKey: string;

  @ApiProperty()
  @IsString()
  @IsNotEmpty()
  settingValue: string; // could be 'true' | 'false' as string for simplicity
}

export class UpdateUserSettingsDto {
  @ApiProperty()
  @IsArray()
  settings: SettingItemDto[];
}

export class SendPaymentRenewalNotificationDto {
  @IsNumber()
  @IsNotEmpty()
  @ApiProperty()
  id: number;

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
  role: string;
}