/*
  Warnings:

  - A unique constraint covering the columns `[setting_key]` on the table `global_user_settings` will be added. If there are existing duplicate values, this will fail.

*/
-- CreateIndex
CREATE UNIQUE INDEX `global_user_settings_setting_key_key` ON `global_user_settings`(`setting_key`);
