/*
  Warnings:

  - You are about to drop the `cron_job` table. If the table is not empty, all the data it contains will be lost.

*/
-- DropTable
DROP TABLE `cron_job`;

-- CreateTable
CREATE TABLE `cron_jobs` (
    `id` BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
    `name` VARCHAR(191) NOT NULL,
    `job_id` VARCHAR(191) NOT NULL,
    `status` ENUM('QUEUE', 'PROCESSING', 'PROCESSED', 'INVALID') NOT NULL,
    `last_processed_at` DATETIME(3) NOT NULL,
    `next_process_at` DATETIME(3) NOT NULL,
    `message` VARCHAR(191) NOT NULL,
    `pattern` VARCHAR(191) NOT NULL,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updated_at` DATETIME(3) NOT NULL,

    UNIQUE INDEX `cron_jobs_job_id_key`(`job_id`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
