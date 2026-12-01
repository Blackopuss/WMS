CREATE INDEX `stock_balance_organizationId_status_locationId_idx` ON `stock_balance`(`organizationId`, `status`, `locationId`);

CREATE INDEX `stock_movement_line_organizationId_createdAt_idx` ON `stock_movement_line`(`organizationId`, `createdAt`);
