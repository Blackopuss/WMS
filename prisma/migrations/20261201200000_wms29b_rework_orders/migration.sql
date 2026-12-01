
ALTER TABLE `production_order` ADD COLUMN `kind` ENUM('PRODUCTION', 'REWORK') NOT NULL DEFAULT 'PRODUCTION',
    MODIFY `recipeVersionId` CHAR(36) NULL;

ALTER TABLE `production_order_line` ADD COLUMN `sourceLocationId` CHAR(36) NULL,
    ADD COLUMN `sourceLotId` CHAR(36) NULL,
    ADD COLUMN `sourceStatus` ENUM('AVAILABLE', 'RECEIVING', 'INSPECTION', 'QUARANTINE', 'DAMAGED', 'REJECTED', 'IN_TRANSIT', 'BLOCKED', 'REPAIR') NULL;

CREATE TABLE `production_order_line_unit` (
    `id` CHAR(36) NOT NULL,
    `organizationId` CHAR(36) NOT NULL,
    `orderLineId` CHAR(36) NOT NULL,
    `serialUnitId` CHAR(36) NOT NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    INDEX `production_order_line_unit_organizationId_serialUnitId_idx`(`organizationId`, `serialUnitId`),
    UNIQUE INDEX `production_order_line_unit_organizationId_id_key`(`organizationId`, `id`),
    UNIQUE INDEX `production_order_line_unit_organizationId_orderLineId_serial_key`(`organizationId`, `orderLineId`, `serialUnitId`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

CREATE INDEX `production_order_line_organizationId_sourceLocationId_idx` ON `production_order_line`(`organizationId`, `sourceLocationId`);

CREATE INDEX `production_order_line_organizationId_sourceLotId_idx` ON `production_order_line`(`organizationId`, `sourceLotId`);

ALTER TABLE `production_order_line` ADD CONSTRAINT `production_order_line_organizationId_sourceLocationId_fkey` FOREIGN KEY (`organizationId`, `sourceLocationId`) REFERENCES `location`(`organizationId`, `id`) ON DELETE RESTRICT ON UPDATE RESTRICT;

ALTER TABLE `production_order_line` ADD CONSTRAINT `production_order_line_organizationId_sourceLotId_fkey` FOREIGN KEY (`organizationId`, `sourceLotId`) REFERENCES `lot`(`organizationId`, `id`) ON DELETE RESTRICT ON UPDATE RESTRICT;

ALTER TABLE `production_order_line_unit` ADD CONSTRAINT `production_order_line_unit_organizationId_fkey` FOREIGN KEY (`organizationId`) REFERENCES `organization`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE `production_order_line_unit` ADD CONSTRAINT `production_order_line_unit_organizationId_orderLineId_fkey` FOREIGN KEY (`organizationId`, `orderLineId`) REFERENCES `production_order_line`(`organizationId`, `id`) ON DELETE RESTRICT ON UPDATE RESTRICT;

ALTER TABLE `production_order_line_unit` ADD CONSTRAINT `production_order_line_unit_organizationId_serialUnitId_fkey` FOREIGN KEY (`organizationId`, `serialUnitId`) REFERENCES `serial_unit`(`organizationId`, `id`) ON DELETE RESTRICT ON UPDATE RESTRICT;


ALTER TABLE `production_order`
  ADD CONSTRAINT `production_order_kind_recipe` CHECK (
    (`kind` = 'PRODUCTION' AND `recipeVersionId` IS NOT NULL)
    OR (`kind` = 'REWORK' AND `recipeVersionId` IS NULL));

ALTER TABLE `production_order_line`
  ADD CONSTRAINT `production_order_line_source` CHECK (
    (`sourceStatus` IS NULL AND `sourceLocationId` IS NULL AND `sourceLotId` IS NULL)
    OR (`sourceStatus` IN ('REPAIR', 'DAMAGED', 'REJECTED') AND `sourceLocationId` IS NOT NULL));

CREATE TRIGGER `production_order_kind_keep` BEFORE UPDATE ON `production_order` FOR EACH ROW
BEGIN
  IF NOT (NEW.`kind` <=> OLD.`kind`) THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'production_order kind is immutable';
  END IF;
END;

CREATE TRIGGER `production_order_line_unit_insert` BEFORE INSERT ON `production_order_line_unit` FOR EACH ROW
BEGIN
  IF (SELECT o.`status` FROM `production_order_line` l
      JOIN `production_order` o ON o.`organizationId` = l.`organizationId` AND o.`id` = l.`orderId`
      WHERE l.`organizationId` = NEW.`organizationId` AND l.`id` = NEW.`orderLineId`) <> 'DRAFT' THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'production_order_line_unit only changes in a draft';
  END IF;
END;

CREATE TRIGGER `production_order_line_unit_update` BEFORE UPDATE ON `production_order_line_unit` FOR EACH ROW
  SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'production_order_line_unit is immutable';

CREATE TRIGGER `production_order_line_unit_delete` BEFORE DELETE ON `production_order_line_unit` FOR EACH ROW
BEGIN
  IF (SELECT o.`status` FROM `production_order_line` l
      JOIN `production_order` o ON o.`organizationId` = l.`organizationId` AND o.`id` = l.`orderId`
      WHERE l.`organizationId` = OLD.`organizationId` AND l.`id` = OLD.`orderLineId`) <> 'DRAFT' THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'production_order_line_unit only changes in a draft';
  END IF;
END;
