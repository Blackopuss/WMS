// Public API of platform/billing: Plans, subscriptions and entitlements (MOD/BIL).
export {
  ModuleContractError,
  PLATFORM_FEATURES,
  defineModule,
  validateModuleContract,
} from "./contract";
export type { ModuleContract, ModuleLimit, PlatformFeature } from "./contract";
export { createModuleRegistry, validateModuleRegistry } from "./registry";
export type { ModuleRegistry } from "./registry";
export {
  LIMIT_REACHED_MESSAGE,
  MODULE_LAPSED_MESSAGE,
  MODULE_NOT_CONTRACTED_MESSAGE,
  MODULE_READ_ONLY_MESSAGE,
  assertModuleInUse,
  assertModuleInUseWithin,
  assertModuleReadable,
  assertModulePermission,
  assertWithinLimit,
  entitles,
  getModuleAccess,
  isReadOrExport,
  moduleOfPermission,
  requireModulePermission,
} from "./guard";
export type { ModuleAccess } from "./guard";
export { activateModule, deactivateModule } from "./modules";
export type {
  ModuleChangeInput,
  ModuleChangeReason,
  ModuleChangeResult,
} from "./modules";
export {
  PROPOSED_TIERS,
  isPlatformStaff,
  provisionCompany,
  provisionCompanyWithConfirmation,
  requirePlatformStaff,
} from "./provisioning";
export type {
  ConfirmedProvisionResult,
  ProvisionField,
  ProvisionInput,
  ProvisionOptions,
  ProvisionResult,
} from "./provisioning";
export {
  COMPANIES_EXPORT_MAX,
  COMPANIES_PAGE_SIZE,
  COMPANY_SORTS,
  COMPANY_STATES,
  COMPANY_STATE_LABELS,
  companyStateWhere,
  exportCompaniesForStaff,
  getCompanyPlan,
  getConsoleOverview,
  isCompanySort,
  isCompanyState,
  listCompaniesForStaff,
  renewalWindowEnd,
} from "./companies";
export type {
  CompanyListOptions,
  CompanyPlan,
  CompanySort,
  CompanyState,
  CompanySummary,
  ConsoleOverview,
} from "./companies";
export { getPlanOverview, usageLevel, usagePercent } from "./overview";
export { RENEWAL_NOTICE_DAYS, renewalDaysLeft, renewalText } from "./validity";
export type { PlanModule, PlanOverview } from "./overview";
export {
  listManualPayments,
  recordManualPayment,
  recordManualPaymentWithConfirmation,
  reverseManualPayment,
  reverseManualPaymentWithConfirmation,
} from "./payments";
export type {
  ConfirmedPaymentResult,
  ManualPaymentRow,
  StaffConfirmation,
  PaymentField,
  PaymentInput,
  PaymentResult,
} from "./payments";
export { PLAN_TIERS } from "./prices";
export { CONTACT_EMAIL } from "./contact";
export {
  DEMO_DEFAULT_NAME,
  DEMO_PLAN,
  DEMO_PREPARE_JOB,
  claimDemoPreparation,
  createDemoCompany,
  createDemoCompanyWithConfirmation,
  demoValidUntil,
  finishDemoPreparation,
  getDemoCompany,
  listDemoCompanies,
  previewDemoAccount,
} from "./demo";
export { searchCompaniesForStaff, searchDemosForStaff } from "./console-search";
export type { ConsoleSearchRow, ConsoleTextQuery } from "./console-search";
export type {
  ConfirmedDemoResult,
  CreateDemoResult,
  DemoCompanyView,
  DemoField,
  DemoInput,
  DemoPreviewResult,
} from "./demo";
export {
  ADMIN_ACTIONS,
  COMPANY_HISTORY_LIMIT,
  getCompanyConfiguration,
  getCompanyHistory,
  getCompanySummaryExtras,
  getCompanyUsage,
} from "./company-insights";
export type {
  CompanyConfiguration,
  CompanyHistoryEntry,
  CompanySettingView,
  CompanySummaryExtras,
  CompanyUsage,
} from "./company-insights";
