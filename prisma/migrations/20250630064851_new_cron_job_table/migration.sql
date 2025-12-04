-- CreateTable
CREATE TABLE `CronJob` (
    `id` BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
    `name` VARCHAR(191) NOT NULL,
    `job_id` BIGINT NOT NULL,
    `status` ENUM('QUEUE', 'PROCESSING', 'PROCESSED', 'INVALID') NOT NULL,
    `last_processed_at` DATETIME(3) NOT NULL,
    `next_process_at` DATETIME(3) NOT NULL,
    `message` VARCHAR(191) NOT NULL,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updated_at` DATETIME(3) NOT NULL,

    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
