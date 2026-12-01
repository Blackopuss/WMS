CREATE TRIGGER `production_order_line_rework_source` BEFORE INSERT ON `production_order_line` FOR EACH ROW
BEGIN
  IF NEW.`sourceStatus` IS NOT NULL AND (SELECT o.`kind` FROM `production_order` o
      WHERE o.`organizationId` = NEW.`organizationId` AND o.`id` = NEW.`orderId`) <> 'REWORK' THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'only a rework order restores from a state';
  END IF;
END;
