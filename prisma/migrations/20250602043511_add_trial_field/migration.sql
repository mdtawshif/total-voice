-- AlterTable
ALTER TABLE `user_packages` ADD COLUMN `provider_subscription_id` VARCHAR(191) NULL,
    ADD COLUMN `trial_end` DATETIME(3) NULL,
    ADD COLUMN `trial_start` DATETIME(3) NULL;
