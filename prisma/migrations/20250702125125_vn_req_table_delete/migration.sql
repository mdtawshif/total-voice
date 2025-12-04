/*
  Warnings:

  - You are about to drop the `virtual_number_purchase_requests` table. If the table is not empty, all the data it contains will be lost.

*/
-- DropForeignKey
ALTER TABLE `virtual_number_purchase_requests` DROP FOREIGN KEY `fk_preq_team`;

-- DropForeignKey
ALTER TABLE `virtual_number_purchase_requests` DROP FOREIGN KEY `fk_preq_user`;

-- DropForeignKey
ALTER TABLE `virtual_numbers` DROP FOREIGN KEY `fk_vn_purchase_request`;

-- DropTable
DROP TABLE `virtual_number_purchase_requests`;
