ALTER TABLE `outbound_import` ADD COLUMN `facilityId` CHAR(36) NULL;

UPDATE `outbound_import` AS i
JOIN (
    SELECT `organizationId`, `importId`, MIN(`facilityId`) AS `facilityId`
    FROM `outbound_order`
    WHERE `importId` IS NOT NULL
    GROUP BY `organizationId`, `importId`
) AS o ON o.`organizationId` = i.`organizationId` AND o.`importId` = i.`id`
SET i.`facilityId` = o.`facilityId`
WHERE i.`facilityId` IS NULL;

CREATE INDEX `outbound_import_organizationId_facilityId_createdAt_idx` ON `outbound_import`(`organizationId`, `facilityId`, `createdAt`);

ALTER TABLE `outbound_import` ADD CONSTRAINT `outbound_import_organizationId_facilityId_fkey` FOREIGN KEY (`organizationId`, `facilityId`) REFERENCES `facility`(`organizationId`, `id`) ON DELETE RESTRICT ON UPDATE RESTRICT;
