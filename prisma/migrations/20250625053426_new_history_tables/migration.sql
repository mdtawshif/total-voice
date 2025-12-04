-- CreateTable
CREATE TABLE `user_requests` (
    `id` BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
    `user_id` BIGINT UNSIGNED NULL,
    `type` ENUM('BulkPurchase', 'BulkDelete', 'BulkVNAddToCallFlow', 'CancelSubscription') NOT NULL,
    `request_at` DATETIME(3) NOT NULL,
    `requestBody` JSON NULL,
    `status` ENUM('QUEUE', 'PROCESSING', 'PROCESSED', 'ACTIVE', 'DELETED') NOT NULL DEFAULT 'QUEUE',
    `message` VARCHAR(191) NULL,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updated_at` DATETIME(3) NOT NULL,

    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `user_request_logs` (
    `id` BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
    `user_request_id` BIGINT NOT NULL,
    `user_id` BIGINT UNSIGNED NULL,
    `request_data` JSON NULL,
    `message` VARCHAR(191) NULL,
    `status` ENUM('QUEUE', 'SUCCESS', 'FAILED', 'INVALID') NOT NULL,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updated_at` DATETIME(3) NOT NULL,

    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `user_histories` (
    `version_id` BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
    `id` BIGINT UNSIGNED NOT NULL,
    `parent_id` BIGINT UNSIGNED NULL,
    `team_id` BIGINT UNSIGNED NULL,
    `status` ENUM('ACTIVE', 'INACTIVE', 'DELETED', 'ARCHIVED', 'PENDING', 'NEED_TO_RESET_CREDENTIAL') NOT NULL DEFAULT 'ACTIVE',
    `first_name` VARCHAR(191) NOT NULL,
    `last_name` VARCHAR(191) NULL,
    `email` VARCHAR(191) NOT NULL,
    `password` VARCHAR(191) NOT NULL,
    `raw_password` VARCHAR(191) NULL,
    `phone` VARCHAR(191) NULL,
    `current_credit_amount` DECIMAL(12, 2) NOT NULL DEFAULT 0.00,
    `role_id` BIGINT UNSIGNED NOT NULL,
    `autoRecharge` ENUM('YES', 'NO') NOT NULL DEFAULT 'YES',
    `autoRechargeAmount` DOUBLE NOT NULL DEFAULT 25.00,
    `minimumCreditThreshold` BIGINT NULL DEFAULT 10,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updated_at` DATETIME(3) NOT NULL,

    INDEX `idx_user_histories_id`(`id`),
    INDEX `idx_user_histories_parent`(`parent_id`),
    INDEX `idx_user_histories_team`(`team_id`),
    INDEX `idx_user_histories_role`(`role_id`),
    PRIMARY KEY (`version_id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `billing_package_histories` (
    `version_id` BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
    `id` BIGINT UNSIGNED NOT NULL,
    `name` VARCHAR(191) NOT NULL,
    `status` ENUM('ACTIVE', 'INACTIVE', 'DELETED', 'TRIALING') NOT NULL DEFAULT 'ACTIVE',
    `cycle_period` ENUM('MONTH', 'YEAR', 'LIFETIME') NOT NULL,
    `charge_amount` DECIMAL(12, 2) NOT NULL,
    `cost_per_virtual_number` DECIMAL(12, 2) NOT NULL DEFAULT 0.00,
    `cost_per_call_minute` DECIMAL(12, 2) NOT NULL DEFAULT 0.00,
    `allow_negative_balance` INTEGER NOT NULL DEFAULT 0,
    `trial_free_credit` INTEGER NOT NULL DEFAULT 0,
    `max_users` INTEGER NULL DEFAULT 0,
    `description` TEXT NULL,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updated_at` DATETIME(3) NOT NULL,

    INDEX `idx_bph_id`(`id`),
    UNIQUE INDEX `billing_package_histories_name_key`(`name`),
    PRIMARY KEY (`version_id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `user_package_histories` (
    `version_id` BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
    `id` BIGINT UNSIGNED NOT NULL,
    `user_id` BIGINT UNSIGNED NOT NULL,
    `team_id` BIGINT UNSIGNED NULL,
    `package_id` BIGINT UNSIGNED NOT NULL,
    `status` ENUM('ACTIVE', 'INACTIVE', 'DELETED', 'TRIALING') NOT NULL DEFAULT 'ACTIVE',
    `start_date` DATETIME(3) NOT NULL,
    `next_billing_date` DATETIME(3) NOT NULL,
    `trial_mode` ENUM('YES', 'NO') NOT NULL DEFAULT 'NO',
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updated_at` DATETIME(3) NOT NULL,
    `message` VARCHAR(255) NULL,
    `provider_subscription_id` VARCHAR(191) NULL,
    `trial_start` DATETIME(3) NULL,
    `trial_end` DATETIME(3) NULL,

    INDEX `idx_uph_user_id`(`user_id`),
    INDEX `idx_uph_team_id`(`team_id`),
    INDEX `idx_uph_package_id`(`package_id`),
    INDEX `idx_uph_id`(`id`),
    PRIMARY KEY (`version_id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `user_card_info_histories` (
    `version_id` BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
    `id` BIGINT UNSIGNED NOT NULL,
    `user_id` BIGINT UNSIGNED NOT NULL,
    `team_id` BIGINT UNSIGNED NULL,
    `card_number` VARCHAR(191) NOT NULL,
    `customer_id` VARCHAR(191) NULL,
    `token` VARCHAR(191) NULL,
    `card_brand` VARCHAR(50) NULL,
    `card_exp_month` INTEGER NULL,
    `card_exp_year` INTEGER NULL,
    `status` ENUM('ACTIVE', 'INACTIVE', 'DELETED', 'TRIALING') NOT NULL DEFAULT 'ACTIVE',
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updated_at` DATETIME(3) NOT NULL,

    INDEX `idx_uchi_user_id`(`user_id`),
    INDEX `idx_uchi_team_id`(`team_id`),
    INDEX `idx_uchi_id`(`id`),
    PRIMARY KEY (`version_id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
