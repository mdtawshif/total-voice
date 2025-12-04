/*
  Warnings:

  - The values [CardRenew] on the enum `user_request_logs_type` will be removed. If these variants are still used in the database, this will fail.
  - The values [CardRenew] on the enum `user_request_logs_type` will be removed. If these variants are still used in the database, this will fail.

*/
-- AlterTable
ALTER TABLE `user_request_logs` MODIFY `type` ENUM('BulkPurchase', 'BulkDelete', 'BulkVNAddToCallFlow', 'CancelSubscription', 'BulkPurchaseFromFile', 'DeactivateUser', 'ChangePackagePlan') NOT NULL DEFAULT 'CancelSubscription';

-- AlterTable
ALTER TABLE `user_requests` MODIFY `type` ENUM('BulkPurchase', 'BulkDelete', 'BulkVNAddToCallFlow', 'CancelSubscription', 'BulkPurchaseFromFile', 'DeactivateUser', 'ChangePackagePlan') NOT NULL DEFAULT 'CancelSubscription';
