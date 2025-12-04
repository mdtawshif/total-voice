-- AlterTable
ALTER TABLE `user_request_logs` ADD COLUMN `campaign_name` VARCHAR(191) NULL,
    ADD COLUMN `file_name` VARCHAR(191) NULL,
    ADD COLUMN `virtual_number` VARCHAR(191) NULL;
