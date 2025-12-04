/*
  Warnings:

  - The values [PackagePurchase] on the enum `user_transactions_transaction_for` will be removed. If these variants are still used in the database, this will fail.

*/
-- AlterTable
ALTER TABLE `user_transactions` MODIFY `transaction_for` ENUM('VirtualNumberPurchase', 'Call', 'VirtualNumberRenew', 'PackageRenew', 'AutoRecharge') NOT NULL;
