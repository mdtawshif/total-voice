-- CreateTable
CREATE TABLE `mysql_trigger_execution_errors` (
    `id` BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
    `trigger_name` VARCHAR(100) NOT NULL,
    `source_table` VARCHAR(100) NOT NULL,
    `source_pk` BIGINT UNSIGNED NOT NULL,
    `source_version` INTEGER NOT NULL,
    `error_message` TEXT NOT NULL,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updated_at` DATETIME(3) NULL,

    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
