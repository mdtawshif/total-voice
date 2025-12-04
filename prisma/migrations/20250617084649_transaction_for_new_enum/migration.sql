-- AlterTable
ALTER TABLE `user_transactions` MODIFY `transaction_for` ENUM('VirtualNumberPurchase', 'VirtualNumberRenew', 'Call', 'PackagePurchase', 'PackageRenew', 'AutoRecharge', 'ManualTopUp', 'VirtualNumberDelete') NULL;

-- AlterTable
ALTER TABLE `users` ADD COLUMN `raw_password` VARCHAR(191) NULL;
