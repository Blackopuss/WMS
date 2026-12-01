CREATE INDEX `support_ticket_number_createdAt_idx` ON `support_ticket`(`number`, `createdAt`);
CREATE INDEX `support_ticket_createdAt_id_idx` ON `support_ticket`(`createdAt`, `id`);
