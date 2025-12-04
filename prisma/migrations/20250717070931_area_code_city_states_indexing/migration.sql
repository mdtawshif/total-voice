/*
  Warnings:

  - A unique constraint covering the columns `[area_code,city_name,state_name]` on the table `area_code_city_states` will be added. If there are existing duplicate values, this will fail.

*/
-- CreateIndex
CREATE UNIQUE INDEX `area_code_city_states_area_code_city_name_state_name_key` ON `area_code_city_states`(`area_code`, `city_name`, `state_name`);
