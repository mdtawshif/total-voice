-- AlterTable
ALTER TABLE `user_request_logs` MODIFY `status` ENUM('QUEUE', 'SUCCESS', 'FAILED', 'INVALID', 'PROCESSING') NOT NULL;
