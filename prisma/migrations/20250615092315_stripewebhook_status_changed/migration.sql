/*
  Warnings:

  - The values [queue,processing,processed,invalid] on the enum `stripe_webhook_events_status` will be removed. If these variants are still used in the database, this will fail.

*/
-- AlterTable
ALTER TABLE `stripe_webhook_events` MODIFY `status` ENUM('QUEUE', 'PROCESSING', 'PROCESSED', 'INVALID') NOT NULL;
