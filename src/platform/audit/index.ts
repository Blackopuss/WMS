// Public API of platform/audit: Audit trail of sensitive operations (PLT-14).
export {
  claimSecurityEvent,
  listAuditEvents,
  listSecurityEvents,
  recordAuditEvent,
  recordSecurityEvent,
} from "./events";
export type {
  AuditEventInput,
  AuditEventRow,
  SecurityEventInput,
} from "./events";
export { sanitizeMetadata } from "./sanitize";
export type { AuditMetadata } from "./sanitize";
export {
  AUDIT_ACTION_LABELS,
  describeAuditAction,
  describeAuditFacts,
  listAuditTrail,
} from "./trail";
export type { AuditTrailEntry } from "./trail";
export {
  PLATFORM_ACTION_LABELS,
  PLATFORM_EVENTS_PAGE_SIZE,
  describePlatformAction,
  listPlatformEvents,
  recordPlatformEvent,
  recordPlatformEventSafely,
} from "./platform-events";
export type {
  PlatformAuditOutcome,
  PlatformEventInput,
  PlatformEventRow,
} from "./platform-events";
