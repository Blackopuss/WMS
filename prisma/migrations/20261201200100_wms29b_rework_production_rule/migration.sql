DROP TRIGGER `stock_movement_line_production_rule`;

CREATE TRIGGER `stock_movement_line_production_rule` BEFORE INSERT ON `stock_movement_line` FOR EACH ROW
BEGIN
  IF (SELECT `type` FROM `stock_movement` WHERE `organizationId` = NEW.`organizationId` AND `id` = NEW.`movementId`) = 'PRODUCTION'
     AND NOT ((NEW.`direction` = 'OUT' AND NEW.`status` IN ('AVAILABLE', 'REPAIR', 'DAMAGED', 'REJECTED'))
              OR (NEW.`direction` = 'IN' AND NEW.`status` = 'INSPECTION')) THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'a production report takes available materials and makes stock in inspection';
  END IF;
END;
