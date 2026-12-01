export {
  REPORTER_STANDING_LABELS,
  STAFF_PRIORITY_FILTERS,
  STAFF_TICKET_FILTERS,
  assignTicket,
  changeTicketPriority,
  changeTicketStatus,
  countOpenTicketsByPriority,
  countSlaAlerts,
  getTicketForStaff,
  isStaffTicketFilter,
  listTicketAssignees,
  listTicketsForStaff,
  logTicketTime,
  replyAsStaff,
  searchTicketsForStaff,
} from "./console";
export type {
  ReporterStanding,
  StaffTicketDetail,
  StaffTicketFilter,
  StaffTicketMessage,
  StaffSlaFilter,
  StaffTicketResult,
  StaffTicketRow,
  StaffTicketSearchRow,
  TicketNumberQuery,
} from "./console";
export { statutoryHolidays } from "./business-time";
export {
  CONTRACT_HOURS_MAX,
  CONTRACT_NOTES_MAX,
  PROVISIONAL_NOTICE,
  SLA_HOLIDAYS_MAX,
  SLA_MINUTES_MAX,
  SLA_SCAN_MAX,
  formatClock,
  getCompanySupport,
  getSlaTemplate,
  listSlaTemplates,
  saveSlaTemplateWithConfirmation,
  saveSupportContractWithConfirmation,
} from "./sla";
export type {
  CompanySupportView,
  ContractField,
  ContractInput,
  ContractView,
  MonthUsage,
  SlaMinutesField,
  SlaTemplateField,
  SlaTemplateInput,
  SlaTemplateView,
  TicketSlaSummary,
  TicketSlaView,
} from "./sla";
export { SLA_CLOCK_STATE_LABELS } from "./sla-rules";
export type { SlaClock, SlaClockState } from "./sla-rules";
export { SUPPORT_ANSWER_NOTICE, SUPPORT_NOTIFICATION_TYPES } from "./notices";
export {
  STAFF_ALERT_REASON_LABELS,
  countTicketsAwaitingStaff,
  getStaffNoticeEmail,
  listStaffTicketAlerts,
  purgeSupportStaffNotices,
  runSupportStaffNoticeRound,
  setStaffNoticeEmail,
} from "./staff-notices";
export type { StaffAlertReason, StaffAlertRow } from "./staff-notices";
export {
  ATTACHMENTS_PER_MESSAGE,
  ATTACHMENTS_TOTAL_BYTES,
  BODY_MAX,
  MESSAGES_PER_TICKET_MAX,
  MINUTES_MAX,
  NOTE_MAX,
  OPEN_TICKETS_MAX,
  SUBJECT_MAX,
  SUPPORT_STAFF_NAME,
} from "./shared";
export type {
  SupportActor,
  TicketFailure,
  TicketField,
  UploadedImage,
} from "./shared";
export {
  NOTIFIED_STAFF_STATUSES,
  SUPPORT_ATTACHMENT_SCAN_LABELS,
  SUPPORT_TICKET_CATEGORIES,
  SUPPORT_TICKET_CATEGORY_LABELS,
  SUPPORT_TICKET_PRIORITIES,
  SUPPORT_TICKET_PRIORITY_LABELS,
  SUPPORT_TICKET_PRIORITY_SHORT,
  SUPPORT_TICKET_STATUSES,
  SUPPORT_TICKET_STATUS_LABELS,
  SUPPORT_TICKET_TRANSITIONS,
  canDownloadAttachment,
  canTransition,
  formatTicketNumber,
  isSupportTicketCategory,
  isSupportTicketPriority,
  isSupportTicketStatus,
} from "./states";
export type {
  SupportAttachmentScan,
  SupportTicketCategory,
  SupportTicketPriority,
  SupportTicketSide,
  SupportTicketStatus,
} from "./states";
export {
  closeSupportTicket,
  createSupportTicket,
  getCompanyTicket,
  listCompanyTickets,
  reopenSupportTicket,
  replyToSupportTicket,
} from "./tickets";
export type {
  ClientAttachment,
  ClientTicketDetail,
  ClientTicketMessage,
  ClientTicketRow,
  ClientTicketView,
  TicketResult,
} from "./tickets";
