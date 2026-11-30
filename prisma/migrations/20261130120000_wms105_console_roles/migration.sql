-- WMS-105 (ADR 0096): roles of the platform staff and the platform audit log.
-- Expansion only: a new column with a default and a new table.
-- AlterTable
ALTER TABLE `platform_staff` ADD COLUMN `role` ENUM('ADMIN', 'SUPPORT', 'BILLING', 'VIEWER') NOT NULL DEFAULT 'VIEWER';

-- CreateTable
CREATE TABLE `platform_audit_event` (
    `id` CHAR(36) NOT NULL,
    `actorUserId` CHAR(36) NULL,
    `actorRole` VARCHAR(16) NULL,
    `action` VARCHAR(80) NOT NULL,
    `outcome` ENUM('SUCCESS', 'DENIED', 'FAILED') NOT NULL,
    `targetType` VARCHAR(40) NULL,
    `targetId` VARCHAR(64) NULL,
    `eventOrganizationId` CHAR(36) NULL,
    `reason` VARCHAR(500) NULL,
    `correlationId` CHAR(36) NOT NULL,
    `metadata` JSON NULL,
    `ipAddress` VARCHAR(64) NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    INDEX `platform_audit_event_createdAt_id_idx`(`createdAt`, `id`),
    INDEX `platform_audit_event_outcome_createdAt_idx`(`outcome`, `createdAt`),
    INDEX `platform_audit_event_eventOrganizationId_createdAt_idx`(`eventOrganizationId`, `createdAt`),
    INDEX `platform_audit_event_actorUserId_createdAt_idx`(`actorUserId`, `createdAt`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;


-- Staff that existed before roles kept doing everything (ADR 0009): they
-- become ADMIN. New rows default to VIEWER (least privilege).
UPDATE `platform_staff` SET `role` = 'ADMIN';

-- Append-only, like audit_event (PLT-14): nobody, the application
-- included, may change or delete an event.
CREATE TRIGGER `platform_audit_event_no_update` BEFORE UPDATE ON `platform_audit_event` FOR EACH ROW SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'platform_audit_event is append-only';
CREATE TRIGGER `platform_audit_event_no_delete` BEFORE DELETE ON `platform_audit_event` FOR EACH ROW SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'platform_audit_event is append-only';
