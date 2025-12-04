/*
  Warnings:

  - Made the column `type` on table `user_request_logs` required. This step will fail if there are existing NULL values in that column.
  - Made the column `type` on table `user_requests` required. This step will fail if there are existing NULL values in that column.

*/
-- AlterTable
ALTER TABLE `user_request_logs` MODIFY `type` ENUM('BulkPurchase', 'BulkDelete', 'BulkVNAddToCallFlow', 'CancelSubscription', 'BulkPurchaseFromFile', 'DeactivateUser') NOT NULL DEFAULT 'CancelSubscription';

-- AlterTable
ALTER TABLE `user_requests` MODIFY `type` ENUM('BulkPurchase', 'BulkDelete', 'BulkVNAddToCallFlow', 'CancelSubscription', 'BulkPurchaseFromFile', 'DeactivateUser') NOT NULL DEFAULT 'CancelSubscription';
