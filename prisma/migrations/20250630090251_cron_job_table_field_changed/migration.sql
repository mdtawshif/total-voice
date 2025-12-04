/*
  Warnings:

  - A unique constraint covering the columns `[job_id]` on the table `CronJob` will be added. If there are existing duplicate values, this will fail.

*/
-- AlterTable
ALTER TABLE `CronJob` MODIFY `job_id` VARCHAR(191) NOT NULL;

-- CreateIndex
CREATE UNIQUE INDEX `CronJob_job_id_key` ON `CronJob`(`job_id`);
