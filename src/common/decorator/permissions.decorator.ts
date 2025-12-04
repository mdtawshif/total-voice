import { SetMetadata } from "@nestjs/common";

export const PERMISSION_KEY = "permissions";
export const PermissionsDecor = (permissions: {
  module_for: string;
  permission: string;
  requiredPermissionValue: number;
}) => SetMetadata(PERMISSION_KEY, permissions);
