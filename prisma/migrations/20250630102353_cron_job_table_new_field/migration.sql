/*
  Warnings:

  - Added the required column `pattern` to the `CronJob` table without a default value. This is not possible if the table is not empty.

*/
-- AlterTable
ALTER TABLE `CronJob` ADD COLUMN `pattern` VARCHAR(191) NOT NULL;
