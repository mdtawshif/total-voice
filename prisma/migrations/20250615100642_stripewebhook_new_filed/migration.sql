/*
  Warnings:

  - Added the required column `stripe_event_type` to the `stripe_webhook_events` table without a default value. This is not possible if the table is not empty.
  - Added the required column `stripe_sigature` to the `stripe_webhook_events` table without a default value. This is not possible if the table is not empty.

*/
-- AlterTable
ALTER TABLE `stripe_webhook_events` ADD COLUMN `stripe_event_type` VARCHAR(191) NOT NULL,
    ADD COLUMN `stripe_sigature` VARCHAR(191) NOT NULL;
