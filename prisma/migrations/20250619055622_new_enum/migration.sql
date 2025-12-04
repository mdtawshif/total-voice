-- AlterTable
ALTER TABLE `user_transactions` MODIFY `transaction_for` ENUM('VirtualNumberPurchase', 'VirtualNumberRenew', 'Call', 'PackagePurchase', 'PackageRenew', 'AutoRecharge', 'ManualTopUp', 'VirtualNumberDelete', 'PackageTrailPeriod') NULL;
