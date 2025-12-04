-- DropIndex
DROP INDEX `fk_vn_purchase_request` ON `virtual_numbers`;

-- AlterTable
ALTER TABLE `user_auto_recharge_histories` ADD COLUMN `charge_amount` BIGINT NULL;

-- AlterTable
ALTER TABLE `user_request_logs` MODIFY `type` ENUM('BulkPurchase', 'BulkDelete', 'BulkVNAddToCallFlow', 'CancelSubscription', 'BulkPurchaseFromFile') NULL;

-- AlterTable
ALTER TABLE `user_requests` MODIFY `type` ENUM('BulkPurchase', 'BulkDelete', 'BulkVNAddToCallFlow', 'CancelSubscription', 'BulkPurchaseFromFile') NULL;

-- CreateTable
CREATE TABLE `user_package_renew_histories` (
    `id` BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
    `user_id` BIGINT UNSIGNED NOT NULL,
    `team_id` BIGINT UNSIGNED NULL,
    `card_info_id` BIGINT UNSIGNED NOT NULL,
    `package_id` BIGINT UNSIGNED NOT NULL,
    `charge_amount` BIGINT NULL,
    `status` ENUM('SUCCESS', 'FAILED', 'PENDING') NOT NULL DEFAULT 'SUCCESS',
    `fail_reason` VARCHAR(255) NULL,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updated_at` DATETIME(3) NOT NULL,

    INDEX `idx_uarh_user`(`user_id`),
    INDEX `idx_uarh_team`(`team_id`),
    INDEX `idx_uarh_card_info`(`card_info_id`),
    INDEX `idx_uarh_package`(`package_id`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- AddForeignKey
ALTER TABLE `user_package_renew_histories` ADD CONSTRAINT `fk_uprh_user` FOREIGN KEY (`user_id`) REFERENCES `users`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `user_package_renew_histories` ADD CONSTRAINT `fk_uprh_team` FOREIGN KEY (`team_id`) REFERENCES `teams`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `user_package_renew_histories` ADD CONSTRAINT `fk_uprh_card_info` FOREIGN KEY (`card_info_id`) REFERENCES `user_card_infos`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `user_package_renew_histories` ADD CONSTRAINT `fk_uprh_package` FOREIGN KEY (`package_id`) REFERENCES `billing_packages`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;
