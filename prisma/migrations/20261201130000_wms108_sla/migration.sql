CREATE TABLE `support_ticket_status_change` (
    `id` CHAR(36) NOT NULL,
    `organizationId` CHAR(36) NOT NULL,
    `ticketId` CHAR(36) NOT NULL,
    `fromStatus` ENUM('OPEN', 'IN_REVIEW', 'IN_PROGRESS', 'WAITING_CUSTOMER', 'RESOLVED', 'CLOSED') NULL,
    `toStatus` ENUM('OPEN', 'IN_REVIEW', 'IN_PROGRESS', 'WAITING_CUSTOMER', 'RESOLVED', 'CLOSED') NOT NULL,
    `changedAt` DATETIME(3) NOT NULL,

    INDEX `support_ticket_status_change_organizationId_ticketId_changed_idx`(`organizationId`, `ticketId`, `changedAt`),
    INDEX `support_ticket_status_change_ticketId_changedAt_idx`(`ticketId`, `changedAt`),
    UNIQUE INDEX `support_ticket_status_change_organizationId_id_key`(`organizationId`, `id`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

CREATE TABLE `support_sla_template` (
    `id` CHAR(36) NOT NULL,
    `name` VARCHAR(80) NOT NULL,
    `p1FirstResponseMinutes` INTEGER NOT NULL,
    `p1ResolutionMinutes` INTEGER NOT NULL,
    `p2FirstResponseMinutes` INTEGER NOT NULL,
    `p2ResolutionMinutes` INTEGER NOT NULL,
    `p3FirstResponseMinutes` INTEGER NOT NULL,
    `p3ResolutionMinutes` INTEGER NOT NULL,
    `p4FirstResponseMinutes` INTEGER NOT NULL,
    `p4ResolutionMinutes` INTEGER NOT NULL,
    `workDays` VARCHAR(7) NOT NULL DEFAULT '12345',
    `startMinute` INTEGER NOT NULL DEFAULT 540,
    `endMinute` INTEGER NOT NULL DEFAULT 1080,
    `timeZone` VARCHAR(64) NOT NULL DEFAULT 'America/Mexico_City',
    `holidays` JSON NOT NULL,
    `contractual` BOOLEAN NOT NULL DEFAULT false,
    `defaultKey` INTEGER NULL,
    `createdByUserId` CHAR(36) NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updatedAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    UNIQUE INDEX `support_sla_template_name_key`(`name`),
    UNIQUE INDEX `support_sla_template_defaultKey_key`(`defaultKey`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

CREATE TABLE `support_contract` (
    `id` CHAR(36) NOT NULL,
    `organizationId` CHAR(36) NOT NULL,
    `templateId` CHAR(36) NOT NULL,
    `startsOn` DATE NOT NULL,
    `endsOn` DATE NULL,
    `includedHours` INTEGER NULL,
    `notes` VARCHAR(500) NOT NULL DEFAULT '',
    `createdByUserId` CHAR(36) NOT NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updatedAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    INDEX `support_contract_organizationId_startsOn_id_idx`(`organizationId`, `startsOn`, `id`),
    UNIQUE INDEX `support_contract_organizationId_id_key`(`organizationId`, `id`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

ALTER TABLE `support_ticket_status_change` ADD CONSTRAINT `support_ticket_status_change_organizationId_fkey` FOREIGN KEY (`organizationId`) REFERENCES `organization`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE `support_ticket_status_change` ADD CONSTRAINT `support_ticket_status_change_organizationId_ticketId_fkey` FOREIGN KEY (`organizationId`, `ticketId`) REFERENCES `support_ticket`(`organizationId`, `id`) ON DELETE RESTRICT ON UPDATE RESTRICT;

ALTER TABLE `support_contract` ADD CONSTRAINT `support_contract_organizationId_fkey` FOREIGN KEY (`organizationId`) REFERENCES `organization`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE `support_contract` ADD CONSTRAINT `support_contract_templateId_fkey` FOREIGN KEY (`templateId`) REFERENCES `support_sla_template`(`id`) ON DELETE RESTRICT ON UPDATE RESTRICT;

ALTER TABLE `support_sla_template` ADD CONSTRAINT `support_sla_template_name_check` CHECK (CHAR_LENGTH(TRIM(`name`)) >= 3);
ALTER TABLE `support_sla_template` ADD CONSTRAINT `support_sla_template_minutes_check` CHECK (
    `p1FirstResponseMinutes` BETWEEN 1 AND 100000 AND `p1ResolutionMinutes` BETWEEN `p1FirstResponseMinutes` AND 100000
    AND `p2FirstResponseMinutes` BETWEEN 1 AND 100000 AND `p2ResolutionMinutes` BETWEEN `p2FirstResponseMinutes` AND 100000
    AND `p3FirstResponseMinutes` BETWEEN 1 AND 100000 AND `p3ResolutionMinutes` BETWEEN `p3FirstResponseMinutes` AND 100000
    AND `p4FirstResponseMinutes` BETWEEN 1 AND 100000 AND `p4ResolutionMinutes` BETWEEN `p4FirstResponseMinutes` AND 100000
);
ALTER TABLE `support_sla_template` ADD CONSTRAINT `support_sla_template_hours_check` CHECK (
    REGEXP_LIKE(`workDays`, '^[1-7]{1,7}$', 'c') AND `startMinute` >= 0 AND `endMinute` <= 1440 AND `startMinute` < `endMinute`
);
ALTER TABLE `support_sla_template` ADD CONSTRAINT `support_sla_template_holidays_check` CHECK (
    JSON_TYPE(`holidays`) = 'ARRAY' AND JSON_LENGTH(`holidays`) <= 60
);
ALTER TABLE `support_sla_template` ADD CONSTRAINT `support_sla_template_default_check` CHECK (`defaultKey` IS NULL OR `defaultKey` = 1);
ALTER TABLE `support_contract` ADD CONSTRAINT `support_contract_dates_check` CHECK (`endsOn` IS NULL OR `endsOn` >= `startsOn`);
ALTER TABLE `support_contract` ADD CONSTRAINT `support_contract_hours_check` CHECK (`includedHours` IS NULL OR `includedHours` BETWEEN 1 AND 1000);
ALTER TABLE `support_contract` ADD CONSTRAINT `support_contract_notes_check` CHECK (CHAR_LENGTH(`notes`) <= 500);

INSERT INTO `support_sla_template` (
    `id`, `name`,
    `p1FirstResponseMinutes`, `p1ResolutionMinutes`,
    `p2FirstResponseMinutes`, `p2ResolutionMinutes`,
    `p3FirstResponseMinutes`, `p3ResolutionMinutes`,
    `p4FirstResponseMinutes`, `p4ResolutionMinutes`,
    `workDays`, `startMinute`, `endMinute`, `timeZone`, `holidays`, `contractual`, `defaultKey`
) VALUES (
    '019ad9a0-0000-7000-8000-000000000108', 'Soporte estándar (provisional)',
    60, 540,
    240, 1620,
    540, 2700,
    1080, 5400,
    '12345', 540, 1080, 'America/Mexico_City', JSON_ARRAY(), FALSE, 1
);

INSERT INTO `support_ticket_status_change` (`id`, `organizationId`, `ticketId`, `fromStatus`, `toStatus`, `changedAt`)
SELECT UUID(), `organizationId`, `id`, NULL, 'OPEN', `createdAt` FROM `support_ticket`;

INSERT INTO `support_ticket_status_change` (`id`, `organizationId`, `ticketId`, `fromStatus`, `toStatus`, `changedAt`)
SELECT UUID(), `organizationId`, `id`, 'OPEN', `status`, GREATEST(`updatedAt`, `createdAt`) FROM `support_ticket` WHERE `status` <> 'OPEN';

CREATE TRIGGER `support_ticket_status_opened` AFTER INSERT ON `support_ticket` FOR EACH ROW
BEGIN
    INSERT INTO `support_ticket_status_change` (`id`, `organizationId`, `ticketId`, `fromStatus`, `toStatus`, `changedAt`)
    VALUES (UUID(), NEW.`organizationId`, NEW.`id`, NULL, NEW.`status`, NEW.`createdAt`);
END;

CREATE TRIGGER `support_ticket_status_changed` AFTER UPDATE ON `support_ticket` FOR EACH ROW
BEGIN
    IF NEW.`status` <> OLD.`status` THEN
        INSERT INTO `support_ticket_status_change` (`id`, `organizationId`, `ticketId`, `fromStatus`, `toStatus`, `changedAt`)
        VALUES (UUID(), NEW.`organizationId`, NEW.`id`, OLD.`status`, NEW.`status`, GREATEST(UTC_TIMESTAMP(3), NEW.`createdAt`));
    END IF;
END;

CREATE TRIGGER `support_ticket_status_change_no_update` BEFORE UPDATE ON `support_ticket_status_change` FOR EACH ROW
BEGIN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'support_ticket_status_change: the history never changes';
END;

CREATE TRIGGER `support_ticket_status_change_no_delete` BEFORE DELETE ON `support_ticket_status_change` FOR EACH ROW
BEGIN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'support_ticket_status_change: the history is never deleted';
END;
