-- AlterTable
ALTER TABLE `user_auto_recharge_histories` MODIFY `status` ENUM('SUCCESS', 'FAILED', 'PENDING') NOT NULL DEFAULT 'SUCCESS';
