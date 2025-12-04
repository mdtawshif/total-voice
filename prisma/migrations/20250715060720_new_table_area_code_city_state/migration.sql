-- CreateTable
CREATE TABLE `area_code_city_states` (
    `id` BIGINT NOT NULL AUTO_INCREMENT,
    `area_code` BIGINT NOT NULL,
    `city_name` VARCHAR(50) NOT NULL,
    `state_name` VARCHAR(100) NOT NULL,
    `postal_code` VARCHAR(20) NULL,
    `latitude` VARCHAR(191) NULL,
    `longitude` VARCHAR(191) NULL,
    `country_name` VARCHAR(191) NULL,

    INDEX `city_area`(`city_name`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
