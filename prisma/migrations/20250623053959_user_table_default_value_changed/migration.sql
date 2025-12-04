-- AlterTable
ALTER TABLE `users` MODIFY `autoRecharge` ENUM('YES', 'NO') NOT NULL DEFAULT 'YES',
    MODIFY `autoRechargeAmount` DOUBLE NOT NULL DEFAULT 25.00,
    MODIFY `minimumCreditThreshold` BIGINT NULL DEFAULT 10;
