CREATE TABLE `kb_article` (
    `id` CHAR(36) NOT NULL,
    `key` VARCHAR(80) NOT NULL,
    `title` VARCHAR(160) NOT NULL,
    `category` ENUM('ACCESS', 'INVENTORY', 'PURCHASING', 'PRODUCTION', 'QUALITY', 'BILLING', 'INTEGRATIONS', 'CONSOLE', 'OTHER') NOT NULL,
    `status` ENUM('DRAFT', 'PUBLISHED', 'ARCHIVED') NOT NULL DEFAULT 'DRAFT',
    `body` TEXT NOT NULL,
    `versionCount` INTEGER NOT NULL DEFAULT 0,
    `createdByUserId` CHAR(36) NOT NULL,
    `updatedByUserId` CHAR(36) NOT NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updatedAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `publishedAt` DATETIME(3) NULL,
    `archivedAt` DATETIME(3) NULL,

    UNIQUE INDEX `kb_article_key_key`(`key`),
    INDEX `kb_article_status_updatedAt_id_idx`(`status`, `updatedAt`, `id`),
    INDEX `kb_article_category_status_updatedAt_id_idx`(`category`, `status`, `updatedAt`, `id`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

CREATE TABLE `kb_article_version` (
    `id` CHAR(36) NOT NULL,
    `articleId` CHAR(36) NOT NULL,
    `number` INTEGER NOT NULL,
    `title` VARCHAR(160) NOT NULL,
    `body` TEXT NOT NULL,
    `authorUserId` CHAR(36) NOT NULL,
    `reason` VARCHAR(300) NOT NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    UNIQUE INDEX `kb_article_version_articleId_number_key`(`articleId`, `number`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

CREATE TABLE `support_ticket_article` (
    `id` CHAR(36) NOT NULL,
    `organizationId` CHAR(36) NOT NULL,
    `ticketId` CHAR(36) NOT NULL,
    `articleId` CHAR(36) NOT NULL,
    `activeKey` CHAR(36) NULL,
    `linkedByUserId` CHAR(36) NOT NULL,
    `linkedAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `unlinkedByUserId` CHAR(36) NULL,
    `unlinkedAt` DATETIME(3) NULL,

    INDEX `support_ticket_article_organizationId_ticketId_linkedAt_id_idx`(`organizationId`, `ticketId`, `linkedAt`, `id`),
    INDEX `support_ticket_article_articleId_idx`(`articleId`),
    UNIQUE INDEX `support_ticket_article_organizationId_id_key`(`organizationId`, `id`),
    UNIQUE INDEX `support_ticket_article_organizationId_ticketId_activeKey_key`(`organizationId`, `ticketId`, `activeKey`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

ALTER TABLE `kb_article_version` ADD CONSTRAINT `kb_article_version_articleId_fkey` FOREIGN KEY (`articleId`) REFERENCES `kb_article`(`id`) ON DELETE RESTRICT ON UPDATE RESTRICT;

ALTER TABLE `support_ticket_article` ADD CONSTRAINT `support_ticket_article_organizationId_fkey` FOREIGN KEY (`organizationId`) REFERENCES `organization`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE `support_ticket_article` ADD CONSTRAINT `support_ticket_article_organizationId_ticketId_fkey` FOREIGN KEY (`organizationId`, `ticketId`) REFERENCES `support_ticket`(`organizationId`, `id`) ON DELETE RESTRICT ON UPDATE RESTRICT;

ALTER TABLE `support_ticket_article` ADD CONSTRAINT `support_ticket_article_articleId_fkey` FOREIGN KEY (`articleId`) REFERENCES `kb_article`(`id`) ON DELETE RESTRICT ON UPDATE RESTRICT;

ALTER TABLE `kb_article` ADD CONSTRAINT `kb_article_key_check` CHECK (
    CHAR_LENGTH(`key`) BETWEEN 3 AND 80 AND REGEXP_LIKE(`key`, '^[a-z0-9]+(-[a-z0-9]+)*$', 'c')
);
ALTER TABLE `kb_article` ADD CONSTRAINT `kb_article_title_check` CHECK (CHAR_LENGTH(TRIM(`title`)) >= 3);
ALTER TABLE `kb_article` ADD CONSTRAINT `kb_article_body_check` CHECK (
    CHAR_LENGTH(TRIM(`body`)) >= 1 AND CHAR_LENGTH(`body`) <= 20000
);
ALTER TABLE `kb_article` ADD CONSTRAINT `kb_article_state_check` CHECK (
    (`status` = 'DRAFT' AND `versionCount` = 0 AND `publishedAt` IS NULL AND `archivedAt` IS NULL)
    OR (`status` = 'PUBLISHED' AND `versionCount` >= 1 AND `publishedAt` IS NOT NULL AND `archivedAt` IS NULL)
    OR (`status` = 'ARCHIVED' AND `versionCount` >= 0 AND `archivedAt` IS NOT NULL)
);
ALTER TABLE `kb_article_version` ADD CONSTRAINT `kb_article_version_number_check` CHECK (`number` >= 1);
ALTER TABLE `kb_article_version` ADD CONSTRAINT `kb_article_version_text_check` CHECK (
    CHAR_LENGTH(TRIM(`title`)) >= 3
    AND CHAR_LENGTH(TRIM(`body`)) >= 1 AND CHAR_LENGTH(`body`) <= 20000
    AND CHAR_LENGTH(TRIM(`reason`)) >= 1
);
ALTER TABLE `support_ticket_article` ADD CONSTRAINT `support_ticket_article_state_check` CHECK (
    (`unlinkedAt` IS NULL AND `unlinkedByUserId` IS NULL AND `activeKey` IS NOT NULL AND `activeKey` = `articleId`)
    OR (`unlinkedAt` IS NOT NULL AND `unlinkedByUserId` IS NOT NULL AND `activeKey` IS NULL)
);

CREATE TRIGGER `kb_article_keep` BEFORE UPDATE ON `kb_article` FOR EACH ROW
BEGIN
    IF NEW.`key` <> OLD.`key` OR NEW.`createdByUserId` <> OLD.`createdByUserId`
        OR NEW.`createdAt` <> OLD.`createdAt` THEN
        SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'kb_article: key, author and creation date never change';
    END IF;
    IF NEW.`versionCount` < OLD.`versionCount` THEN
        SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'kb_article: the version count only grows';
    END IF;
    IF OLD.`publishedAt` IS NOT NULL AND NOT (NEW.`publishedAt` <=> OLD.`publishedAt`) THEN
        SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'kb_article: the first publication is written once';
    END IF;
END;

CREATE TRIGGER `kb_article_no_delete` BEFORE DELETE ON `kb_article` FOR EACH ROW
BEGIN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'kb_article: articles are never deleted';
END;

CREATE TRIGGER `kb_article_version_no_update` BEFORE UPDATE ON `kb_article_version` FOR EACH ROW
BEGIN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'kb_article_version: versions never change';
END;

CREATE TRIGGER `kb_article_version_no_delete` BEFORE DELETE ON `kb_article_version` FOR EACH ROW
BEGIN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'kb_article_version: versions are never deleted';
END;

CREATE TRIGGER `support_ticket_article_unlink_once` BEFORE UPDATE ON `support_ticket_article` FOR EACH ROW
BEGIN
    IF OLD.`unlinkedAt` IS NOT NULL THEN
        SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'support_ticket_article: an unlinked article stays unlinked';
    END IF;
    IF NEW.`id` <> OLD.`id` OR NEW.`organizationId` <> OLD.`organizationId`
        OR NEW.`ticketId` <> OLD.`ticketId` OR NEW.`articleId` <> OLD.`articleId`
        OR NEW.`linkedByUserId` <> OLD.`linkedByUserId` OR NEW.`linkedAt` <> OLD.`linkedAt` THEN
        SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'support_ticket_article: only the unlink mark changes';
    END IF;
END;

CREATE TRIGGER `support_ticket_article_no_delete` BEFORE DELETE ON `support_ticket_article` FOR EACH ROW
BEGIN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'support_ticket_article: links are never deleted';
END;
