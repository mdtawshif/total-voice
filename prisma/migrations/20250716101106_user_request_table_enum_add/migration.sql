-- AlterTable
ALTER TABLE `user_request_logs` MODIFY `type` ENUM('BulkPurchase', 'BulkDelete', 'BulkVNAddToCallFlow', 'CancelSubscription', 'BulkPurchaseFromFile', 'DeactivateUser', 'CardRenew') NOT NULL DEFAULT 'CancelSubscription';

-- AlterTable
ALTER TABLE `user_requests` MODIFY `type` ENUM('BulkPurchase', 'BulkDelete', 'BulkVNAddToCallFlow', 'CancelSubscription', 'BulkPurchaseFromFile', 'DeactivateUser', 'CardRenew') NOT NULL DEFAULT 'CancelSubscription';
