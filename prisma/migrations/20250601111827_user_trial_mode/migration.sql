-- AlterTable
ALTER TABLE `user_packages` ADD COLUMN `trial_mode` ENUM('YES', 'NO') NOT NULL DEFAULT 'NO';
