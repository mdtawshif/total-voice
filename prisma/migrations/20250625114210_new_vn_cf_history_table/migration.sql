-- CreateTable
CREATE TABLE `virtual_number_histories` (
    `version_id` BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
    `id` BIGINT UNSIGNED NOT NULL,
    `user_id` BIGINT UNSIGNED NOT NULL,
    `team_id` BIGINT UNSIGNED NULL,
    `call_flow_id` BIGINT UNSIGNED NULL,
    `forward_number` VARCHAR(191) NULL,
    `campaign_name` VARCHAR(191) NOT NULL,
    `virtual_number` VARCHAR(191) NOT NULL,
    `maturity_threshold_value` DECIMAL(12, 2) NULL,
    `duplicate_threshold_value` DECIMAL(12, 2) NULL,
    `duplicate_threshold_unit` ENUM('MINUTE', 'HOUR', 'DAY', 'MONTH') NULL,
    `total_calls` INTEGER NOT NULL DEFAULT 0,
    `total_revenue` DECIMAL(12, 2) NOT NULL DEFAULT 0.00,
    `total_cost` DECIMAL(12, 2) NOT NULL DEFAULT 0.00,
    `revenue` DECIMAL(12, 2) NOT NULL DEFAULT 0.00,
    `cost` DECIMAL(12, 2) NOT NULL DEFAULT 0.00,
    `sid` VARCHAR(191) NOT NULL,
    `status` ENUM('ACTIVE', 'INACTIVE', 'DELETED', 'DELETE_REQUESTED') NOT NULL DEFAULT 'ACTIVE',
    `last_call_received` DATETIME(3) NULL,
    `unrent_status` ENUM('YES', 'NO') NOT NULL DEFAULT 'NO',
    `purchase_request_id` BIGINT UNSIGNED NULL,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updated_at` DATETIME(3) NOT NULL,
    `next_billing_at` DATETIME(3) NOT NULL,

    INDEX `idx_vnh_id`(`id`),
    PRIMARY KEY (`version_id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `call_flow_histories` (
    `version_id` BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
    `id` BIGINT UNSIGNED NOT NULL,
    `user_id` BIGINT UNSIGNED NOT NULL,
    `team_id` BIGINT UNSIGNED NULL,
    `name` VARCHAR(191) NULL,
    `forward_number` VARCHAR(191) NULL,
    `maturity_threshold_value` DECIMAL(12, 2) NULL,
    `duplicate_threshold_value` DECIMAL(12, 2) NULL,
    `duplicate_threshold_unit` VARCHAR(191) NULL,
    `total_calls` INTEGER NOT NULL DEFAULT 0,
    `total_revenue` DECIMAL(12, 2) NOT NULL DEFAULT 0.00,
    `total_cost` DECIMAL(12, 2) NOT NULL DEFAULT 0.00,
    `revenue` DECIMAL(12, 2) NOT NULL DEFAULT 0.00,
    `cost` DECIMAL(12, 2) NOT NULL DEFAULT 0.00,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updated_at` DATETIME(3) NOT NULL,

    INDEX `idx_cfh_id`(`id`),
    PRIMARY KEY (`version_id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
