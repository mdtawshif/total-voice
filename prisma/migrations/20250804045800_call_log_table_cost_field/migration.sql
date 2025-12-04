-- AlterTable
ALTER TABLE `call_logs` ADD COLUMN `call_cost` DECIMAL(12, 2) NOT NULL DEFAULT 0.00;

-- AlterTable
ALTER TABLE `user_transactions` ADD COLUMN `call_log_id` BIGINT UNSIGNED NULL;
