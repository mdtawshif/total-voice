-- AlterTable
ALTER TABLE `billing_packages` MODIFY `cycle_period` ENUM('MONTH', 'YEAR', 'LIFETIME') NOT NULL;
