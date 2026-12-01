CREATE TABLE `staff_notice_preference` (
    `userId` CHAR(36) NOT NULL,
    `email` BOOLEAN NOT NULL DEFAULT false,
    `updatedAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    INDEX `staff_notice_preference_email_idx`(`email`),
    PRIMARY KEY (`userId`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

CREATE TABLE `support_staff_notice` (
    `id` CHAR(36) NOT NULL,
    `organizationId` CHAR(36) NOT NULL,
    `ticketId` CHAR(36) NOT NULL,
    `kind` ENUM('NEW', 'CLIENT_REPLY', 'SLA_AT_RISK', 'SLA_BREACHED') NOT NULL,
    `eventKey` VARCHAR(60) NOT NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    INDEX `support_staff_notice_createdAt_idx`(`createdAt`),
    UNIQUE INDEX `support_staff_notice_organizationId_id_key`(`organizationId`, `id`),
    UNIQUE INDEX `support_staff_notice_ticketId_eventKey_key`(`ticketId`, `eventKey`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

CREATE TABLE `support_staff_email` (
    `id` CHAR(36) NOT NULL,
    `organizationId` CHAR(36) NOT NULL,
    `noticeId` CHAR(36) NOT NULL,
    `staffUserId` CHAR(36) NOT NULL,
    `status` ENUM('QUEUED', 'SENT', 'SKIPPED', 'FAILED') NOT NULL DEFAULT 'QUEUED',
    `attempts` INTEGER NOT NULL DEFAULT 0,
    `nextAttemptAt` DATETIME(3) NOT NULL,
    `claimToken` CHAR(36) NULL,
    `claimedAt` DATETIME(3) NULL,
    `sentAt` DATETIME(3) NULL,
    `reason` VARCHAR(300) NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    INDEX `support_staff_email_status_nextAttemptAt_idx`(`status`, `nextAttemptAt`),
    INDEX `support_staff_email_status_createdAt_idx`(`status`, `createdAt`),
    UNIQUE INDEX `support_staff_email_organizationId_id_key`(`organizationId`, `id`),
    UNIQUE INDEX `support_staff_email_noticeId_staffUserId_key`(`noticeId`, `staffUserId`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

CREATE INDEX `support_ticket_message_ticketId_internal_side_createdAt_idx` ON `support_ticket_message`(`ticketId`, `internal`, `side`, `createdAt`);

ALTER TABLE `staff_notice_preference` ADD CONSTRAINT `staff_notice_preference_userId_fkey` FOREIGN KEY (`userId`) REFERENCES `platform_staff`(`userId`) ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE `support_staff_notice` ADD CONSTRAINT `support_staff_notice_organizationId_fkey` FOREIGN KEY (`organizationId`) REFERENCES `organization`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE `support_staff_notice` ADD CONSTRAINT `support_staff_notice_organizationId_ticketId_fkey` FOREIGN KEY (`organizationId`, `ticketId`) REFERENCES `support_ticket`(`organizationId`, `id`) ON DELETE RESTRICT ON UPDATE RESTRICT;

ALTER TABLE `support_staff_email` ADD CONSTRAINT `support_staff_email_organizationId_fkey` FOREIGN KEY (`organizationId`) REFERENCES `organization`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE `support_staff_email` ADD CONSTRAINT `support_staff_email_organizationId_noticeId_fkey` FOREIGN KEY (`organizationId`, `noticeId`) REFERENCES `support_staff_notice`(`organizationId`, `id`) ON DELETE RESTRICT ON UPDATE RESTRICT;

ALTER TABLE `support_staff_email` ADD CONSTRAINT `support_staff_email_staffUserId_fkey` FOREIGN KEY (`staffUserId`) REFERENCES `platform_staff`(`userId`) ON DELETE CASCADE ON UPDATE CASCADE;

