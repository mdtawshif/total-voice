-- AlterTable
ALTER TABLE `users` ADD COLUMN `is_mail_verified` ENUM('YES', 'NO') NOT NULL DEFAULT 'NO';
