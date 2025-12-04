-- AlterTable
ALTER TABLE `user_card_infos` ADD COLUMN `card_brand` VARCHAR(50) NULL,
    ADD COLUMN `card_exp_month` INTEGER NULL,
    ADD COLUMN `card_exp_year` INTEGER NULL;
