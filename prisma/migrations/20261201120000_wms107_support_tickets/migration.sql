
CREATE TABLE `support_ticket` (
    `id` CHAR(36) NOT NULL,
    `organizationId` CHAR(36) NOT NULL,
    `number` INTEGER NOT NULL,
    `subject` VARCHAR(120) NOT NULL,
    `category` ENUM('ACCESS', 'INVENTORY', 'PURCHASING', 'PRODUCTION', 'QUALITY', 'BILLING', 'OTHER') NOT NULL,
    `priority` ENUM('P1', 'P2', 'P3', 'P4') NOT NULL,
    `status` ENUM('OPEN', 'IN_REVIEW', 'IN_PROGRESS', 'WAITING_CUSTOMER', 'RESOLVED', 'CLOSED') NOT NULL DEFAULT 'OPEN',
    `createdByUserId` CHAR(36) NOT NULL,
    `assignedStaffUserId` CHAR(36) NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updatedAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `firstStaffResponseAt` DATETIME(3) NULL,
    `resolvedAt` DATETIME(3) NULL,
    `closedAt` DATETIME(3) NULL,

    INDEX `support_ticket_organizationId_status_number_idx`(`organizationId`, `status`, `number`),
    INDEX `support_ticket_status_priority_createdAt_id_idx`(`status`, `priority`, `createdAt`, `id`),
    INDEX `support_ticket_assignedStaffUserId_status_idx`(`assignedStaffUserId`, `status`),
    UNIQUE INDEX `support_ticket_organizationId_id_key`(`organizationId`, `id`),
    UNIQUE INDEX `support_ticket_organizationId_number_key`(`organizationId`, `number`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

CREATE TABLE `support_ticket_message` (
    `id` CHAR(36) NOT NULL,
    `organizationId` CHAR(36) NOT NULL,
    `ticketId` CHAR(36) NOT NULL,
    `authorUserId` CHAR(36) NOT NULL,
    `side` ENUM('CLIENT', 'STAFF') NOT NULL,
    `internal` BOOLEAN NOT NULL DEFAULT false,
    `body` TEXT NOT NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    INDEX `support_ticket_message_organizationId_ticketId_createdAt_id_idx`(`organizationId`, `ticketId`, `createdAt`, `id`),
    UNIQUE INDEX `support_ticket_message_organizationId_id_key`(`organizationId`, `id`),
    UNIQUE INDEX `support_ticket_message_organizationId_ticketId_id_key`(`organizationId`, `ticketId`, `id`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

CREATE TABLE `support_ticket_time_entry` (
    `id` CHAR(36) NOT NULL,
    `organizationId` CHAR(36) NOT NULL,
    `ticketId` CHAR(36) NOT NULL,
    `staffUserId` CHAR(36) NOT NULL,
    `minutes` INTEGER NOT NULL,
    `note` VARCHAR(200) NOT NULL DEFAULT '',
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    INDEX `support_ticket_time_entry_organizationId_ticketId_createdAt__idx`(`organizationId`, `ticketId`, `createdAt`, `id`),
    UNIQUE INDEX `support_ticket_time_entry_organizationId_id_key`(`organizationId`, `id`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

CREATE TABLE `support_ticket_attachment` (
    `id` CHAR(36) NOT NULL,
    `organizationId` CHAR(36) NOT NULL,
    `ticketId` CHAR(36) NOT NULL,
    `messageId` CHAR(36) NOT NULL,
    `fileId` CHAR(36) NOT NULL,
    `scanStatus` ENUM('PENDING', 'CLEAN', 'INFECTED', 'FAILED') NOT NULL DEFAULT 'PENDING',
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    INDEX `support_ticket_attachment_organizationId_ticketId_messageId_idx`(`organizationId`, `ticketId`, `messageId`),
    UNIQUE INDEX `support_ticket_attachment_organizationId_id_key`(`organizationId`, `id`),
    UNIQUE INDEX `support_ticket_attachment_organizationId_fileId_key`(`organizationId`, `fileId`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

ALTER TABLE `support_ticket` ADD CONSTRAINT `support_ticket_organizationId_fkey` FOREIGN KEY (`organizationId`) REFERENCES `organization`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE `support_ticket_message` ADD CONSTRAINT `support_ticket_message_organizationId_fkey` FOREIGN KEY (`organizationId`) REFERENCES `organization`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE `support_ticket_message` ADD CONSTRAINT `support_ticket_message_organizationId_ticketId_fkey` FOREIGN KEY (`organizationId`, `ticketId`) REFERENCES `support_ticket`(`organizationId`, `id`) ON DELETE RESTRICT ON UPDATE RESTRICT;

ALTER TABLE `support_ticket_time_entry` ADD CONSTRAINT `support_ticket_time_entry_organizationId_fkey` FOREIGN KEY (`organizationId`) REFERENCES `organization`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE `support_ticket_time_entry` ADD CONSTRAINT `support_ticket_time_entry_organizationId_ticketId_fkey` FOREIGN KEY (`organizationId`, `ticketId`) REFERENCES `support_ticket`(`organizationId`, `id`) ON DELETE RESTRICT ON UPDATE RESTRICT;

ALTER TABLE `support_ticket_attachment` ADD CONSTRAINT `support_ticket_attachment_organizationId_fkey` FOREIGN KEY (`organizationId`) REFERENCES `organization`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE `support_ticket_attachment` ADD CONSTRAINT `support_ticket_attachment_organizationId_ticketId_fkey` FOREIGN KEY (`organizationId`, `ticketId`) REFERENCES `support_ticket`(`organizationId`, `id`) ON DELETE RESTRICT ON UPDATE RESTRICT;

ALTER TABLE `support_ticket_attachment` ADD CONSTRAINT `support_ticket_attachment_organizationId_ticketId_messageId_fkey` FOREIGN KEY (`organizationId`, `ticketId`, `messageId`) REFERENCES `support_ticket_message`(`organizationId`, `ticketId`, `id`) ON DELETE RESTRICT ON UPDATE RESTRICT;

ALTER TABLE `support_ticket_attachment` ADD CONSTRAINT `support_ticket_attachment_organizationId_fileId_fkey` FOREIGN KEY (`organizationId`, `fileId`) REFERENCES `stored_file`(`organizationId`, `id`) ON DELETE RESTRICT ON UPDATE RESTRICT;


ALTER TABLE `support_ticket` ADD CONSTRAINT `support_ticket_number_check` CHECK (`number` >= 1);
ALTER TABLE `support_ticket` ADD CONSTRAINT `support_ticket_subject_check` CHECK (CHAR_LENGTH(TRIM(`subject`)) >= 3);
ALTER TABLE `support_ticket` ADD CONSTRAINT `support_ticket_state_check` CHECK (
    (`status` IN ('OPEN', 'IN_REVIEW', 'IN_PROGRESS', 'WAITING_CUSTOMER') AND `resolvedAt` IS NULL AND `closedAt` IS NULL)
    OR (`status` = 'RESOLVED' AND `resolvedAt` IS NOT NULL AND `closedAt` IS NULL)
    OR (`status` = 'CLOSED' AND `closedAt` IS NOT NULL)
);
ALTER TABLE `support_ticket_message` ADD CONSTRAINT `support_ticket_message_internal_check` CHECK (`side` = 'STAFF' OR `internal` = FALSE);
ALTER TABLE `support_ticket_message` ADD CONSTRAINT `support_ticket_message_body_check` CHECK (
    CHAR_LENGTH(TRIM(`body`)) >= 1 AND CHAR_LENGTH(`body`) <= 5000
);
ALTER TABLE `support_ticket_time_entry` ADD CONSTRAINT `support_ticket_time_entry_minutes_check` CHECK (`minutes` BETWEEN 1 AND 1440);

CREATE TRIGGER `support_ticket_transition` BEFORE UPDATE ON `support_ticket` FOR EACH ROW
BEGIN
    IF NEW.`status` <> OLD.`status` AND NOT (
        OLD.`status` IN ('OPEN', 'IN_REVIEW', 'IN_PROGRESS', 'WAITING_CUSTOMER', 'RESOLVED')
        AND NEW.`status` IN ('IN_REVIEW', 'IN_PROGRESS', 'WAITING_CUSTOMER', 'RESOLVED', 'CLOSED')
    ) THEN
        SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'support_ticket: invalid state transition';
    END IF;
    IF OLD.`status` = 'CLOSED' AND (
        NEW.`priority` <> OLD.`priority`
        OR NOT (NEW.`assignedStaffUserId` <=> OLD.`assignedStaffUserId`)
        OR NOT (NEW.`closedAt` <=> OLD.`closedAt`)
        OR NOT (NEW.`resolvedAt` <=> OLD.`resolvedAt`)
    ) THEN
        SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'support_ticket: a closed ticket does not change';
    END IF;
    IF NEW.`number` <> OLD.`number` OR NEW.`organizationId` <> OLD.`organizationId`
        OR NEW.`subject` <> OLD.`subject` OR NEW.`category` <> OLD.`category`
        OR NEW.`createdByUserId` <> OLD.`createdByUserId` OR NEW.`createdAt` <> OLD.`createdAt` THEN
        SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'support_ticket: what was reported cannot change';
    END IF;
    IF OLD.`firstStaffResponseAt` IS NOT NULL AND NOT (NEW.`firstStaffResponseAt` <=> OLD.`firstStaffResponseAt`) THEN
        SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'support_ticket: the first response is written once';
    END IF;
END;

CREATE TRIGGER `support_ticket_no_delete` BEFORE DELETE ON `support_ticket` FOR EACH ROW
BEGIN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'support_ticket: tickets are never deleted';
END;

CREATE TRIGGER `support_ticket_message_no_update` BEFORE UPDATE ON `support_ticket_message` FOR EACH ROW
BEGIN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'support_ticket_message: messages never change';
END;

CREATE TRIGGER `support_ticket_message_no_delete` BEFORE DELETE ON `support_ticket_message` FOR EACH ROW
BEGIN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'support_ticket_message: messages are never deleted';
END;

CREATE TRIGGER `support_ticket_time_entry_no_update` BEFORE UPDATE ON `support_ticket_time_entry` FOR EACH ROW
BEGIN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'support_ticket_time_entry: time entries never change';
END;

CREATE TRIGGER `support_ticket_time_entry_no_delete` BEFORE DELETE ON `support_ticket_time_entry` FOR EACH ROW
BEGIN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'support_ticket_time_entry: time entries are never deleted';
END;

CREATE TRIGGER `support_ticket_attachment_scan_only` BEFORE UPDATE ON `support_ticket_attachment` FOR EACH ROW
BEGIN
    IF NEW.`organizationId` <> OLD.`organizationId` OR NEW.`ticketId` <> OLD.`ticketId`
        OR NEW.`messageId` <> OLD.`messageId` OR NEW.`fileId` <> OLD.`fileId`
        OR NEW.`createdAt` <> OLD.`createdAt` THEN
        SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'support_ticket_attachment: only the scan status changes';
    END IF;
END;

CREATE TRIGGER `support_ticket_attachment_no_delete` BEFORE DELETE ON `support_ticket_attachment` FOR EACH ROW
BEGIN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'support_ticket_attachment: attachments are never deleted';
END;
