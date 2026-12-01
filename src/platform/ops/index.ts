// Public API of platform/ops: health of the installation (BAS-11) and
// operations alerts (PIL-04).
export { ALERT_EVERY_MS, runAlertRound } from "./alerts";
export {
  BACKUP_STALE_AFTER_MS,
  ERROR_ALERT_THRESHOLD,
  HEARTBEAT_EVERY_MS,
  QUEUE_STUCK_AFTER_MS,
  STORAGE_CHECK_EVERY_MS,
  STORAGE_CHECK_STALE_AFTER_MS,
  WORKER_DOWN_AFTER_MS,
  checkHealth,
  heartbeatFile,
  writeStorageCheck,
  writeWorkerHeartbeat,
} from "./health";
export type { CheckState, Health } from "./health";
export {
  MONITORING_CACHE_MS,
  MONITORING_REQUIREMENTS,
  MONITORING_WINDOWS,
  getServerMonitoring,
  isMonitoringWindow,
} from "./monitoring";
export type {
  MetricKind,
  MetricSeries,
  MonitoringView,
  MonitoringWindow,
} from "./monitoring";
