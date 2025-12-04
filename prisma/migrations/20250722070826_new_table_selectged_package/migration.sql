-- DropIndex
-- DROP INDEX `city_area` ON `area_code_city_states`;

-- CreateTable
CREATE TABLE `selected_package` (
    `id` BIGINT NOT NULL AUTO_INCREMENT,
    `user_id` BIGINT UNSIGNED NOT NULL,
    `team_id` BIGINT UNSIGNED NULL,
    `package_id` BIGINT UNSIGNED NOT NULL,
    `status` ENUM('ACTIVE', 'INACTIVE', 'DELETED', 'TRIALING') NOT NULL DEFAULT 'ACTIVE',
    `created_at` DATETIME(3) NULL,
    `updated_at` DATETIME(3) NULL,

    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
