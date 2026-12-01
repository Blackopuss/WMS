ALTER TABLE `kb_article` ADD COLUMN `revision` INTEGER NOT NULL DEFAULT 0;

DROP TRIGGER `kb_article_keep`;

CREATE TRIGGER `kb_article_keep` BEFORE UPDATE ON `kb_article` FOR EACH ROW
BEGIN
    IF NEW.`key` <> OLD.`key` OR NEW.`createdByUserId` <> OLD.`createdByUserId`
        OR NEW.`createdAt` <> OLD.`createdAt` THEN
        SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'kb_article: key, author and creation date never change';
    END IF;
    IF NEW.`versionCount` < OLD.`versionCount` THEN
        SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'kb_article: the version count only grows';
    END IF;
    IF NEW.`revision` <= OLD.`revision` THEN
        SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'kb_article: every change moves the revision forward';
    END IF;
    IF OLD.`publishedAt` IS NOT NULL AND NOT (NEW.`publishedAt` <=> OLD.`publishedAt`) THEN
        SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'kb_article: the first publication is written once';
    END IF;
END;
