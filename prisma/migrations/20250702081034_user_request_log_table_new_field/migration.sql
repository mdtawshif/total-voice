/*
  Warnings:

  - Added the required column `type` to the `user_request_logs` table without a default value. This is not possible if the table is not empty.

*/
-- AlterTable
ALTER TABLE `user_request_logs` ADD COLUMN `type` ENUM('BulkPurchase', 'BulkDelete', 'BulkVNAddToCallFlow', 'CancelSubscription') NOT NULL;
