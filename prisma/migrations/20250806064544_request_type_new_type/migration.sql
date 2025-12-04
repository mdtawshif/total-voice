-- DropIndex
-- DROP INDEX `city_area` ON `area_code_city_states`;

-- AlterTable
ALTER TABLE `user_request_logs` MODIFY `type` ENUM('BulkPurchase', 'BulkDelete', 'BulkVNAddToCallFlow', 'CancelSubscription', 'BulkPurchaseFromFile', 'DeactivateUser', 'ChangePackagePlan', 'SinglePurchase') NOT NULL DEFAULT 'CancelSubscription';

-- AlterTable
ALTER TABLE `user_requests` MODIFY `type` ENUM('BulkPurchase', 'BulkDelete', 'BulkVNAddToCallFlow', 'CancelSubscription', 'BulkPurchaseFromFile', 'DeactivateUser', 'ChangePackagePlan', 'SinglePurchase') NOT NULL DEFAULT 'CancelSubscription';
