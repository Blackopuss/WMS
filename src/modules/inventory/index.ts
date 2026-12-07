// Public API of the inventory module: Units, locations, stock movements and balances (INV).
// Other modules and app/ may import only from this file.
export { inventoryModule } from "./contract";
export { COST_FORMAT_ERROR, parseCost } from "./average-cost";
export {
  formatCost,
  formatValue,
  getInventoryValue,
  getProductCost,
  mayReadInventoryCosts,
} from "./inventory-value";
export type { InventoryValue, ProductCostView } from "./inventory-value";
export {
  MOVEMENT_PAGE_SIZE,
  MOVEMENT_TYPE_LABELS,
  findConfirmation,
  formatStock,
  getInitialBalanceState,
  getStockByLocation,
  getStockTotals,
  listMovementAuthors,
  listMovements,
  listProductsWithoutStock,
  listRecentMovements,
  listStockLocations,
  registerAdjustment,
  registerEntry,
  registerExit,
  registerInitialBalance,
  registerTransfer,
  reverseMovement,
  startOfDay,
} from "./movements";
export type {
  AdjustmentInput,
  EntryField,
  EntryInput,
  EntryResult,
  InventoryActor,
  MovementFilters,
  MovementPage,
  MovementResult,
  MovementSummary,
  MovementType,
  PendingInitialBalance,
  RepeatedEntry,
  ReversalInput,
  ReversalResult,
  TransferField,
  TransferInput,
  TransferResult,
} from "./movements";
export { postReceiptEntry } from "./receipt-entry";
export type {
  ReceiptEntryInput,
  ReceiptEntryLine,
  ReceiptEntryResult,
} from "./receipt-entry";
export {
  RETURNABLE_STATUSES,
  isReturnableStatus,
  postReturnExit,
  type ReturnExitLine,
  type ReturnExitResult,
  type ReturnableStatus,
} from "./return-exit";
export {
  HOLDABLE_STATUSES,
  heldStock,
  holdStock,
  releaseHold,
  releaseHoldsOf,
  type HeldStock,
  type HoldExcept,
  type HoldSlot,
  type HoldSource,
} from "./holds";
export type { ReceiptLineStatus } from "./receipt-entry";
export { reconcileStock, reconcileValue } from "./reconciliation";
export type { StockDrift, ValueDrift } from "./reconciliation";
export {
  UNPLACED_PAGE_SIZE,
  countUnplacedStock,
  listUnplacedStock,
  type UnplacedItem,
  type UnplacedPage,
} from "./unplaced";
export { getProductStock } from "./product-stock";
export type { ProductStock } from "./product-stock";
export {
  QUICK_EXIT_MAX_LINES,
  registerQuickExit,
  type QuickExitField,
  type QuickExitInput,
  type QuickExitResult,
} from "./quick-exit";
export {
  LOW_STOCK_PAGE_SIZE,
  countLowStock,
  getMinimum,
  listLowStock,
  productsNearMinimum,
  setMinimum,
  type LowStockItem,
  type LowStockPage,
  type SetMinimumResult,
} from "./minimums";
export {
  COUNT_MAX_LINES,
  COUNT_STATUS_LABELS,
  applyCount,
  cancelCount,
  captureCount,
  getCount,
  listCounts,
  openCount,
  listCountPage,
  COUNTS_PAGE_SIZE,
  removeCapture,
  type ApplyCountResult,
  type CaptureInput,
  type CaptureResult,
  type CountChangeResult,
  type CountDetail,
  type CountLine,
  type CountStatus,
  type CountSummary,
  type OpenCountResult,
  type CountPage,
  type CountListView,
} from "./counts";
export { reconcileCompany, type ReconciliationReport } from "./reconciliation";
export {
  IMPORT_COLUMNS,
  buildImportTemplate,
  type ImportColumnKey,
  type ImportTemplate,
  type ImportTemplateFormat,
} from "./import-template";
export {
  IMPORT_STATUS_LABELS,
  NUMERIC_IMPORT_COLUMNS,
  getImport,
  isImportEditable,
  listImportFailures,
  listImports,
  normalizeDecimal,
  saveImportMapping,
  startImport,
  suggestMapping,
  type DecimalSeparator,
  type ImportDetail,
  type ImportMapping,
  type ImportStatus,
  type ImportSummary,
  type SaveMappingResult,
  type StartImportResult,
} from "./imports";
export {
  validateImport,
  validateImportRows,
  type ImportIssue,
  type ImportValidation,
  type RowsValidation,
  type ValidImportRow,
} from "./import-validation";
export {
  classifyImport,
  type ClassifiedProduct,
  type ImportClassification,
  type ImportProductKind,
} from "./import-classification";
export { confirmImport, type ConfirmImportResult } from "./import-confirmation";
export {
  IMPORT_JOB_TYPE,
  applyImport,
  inventoryJobHandlers,
  type ApplyImportOutcome,
} from "./import-apply";
export {
  cancelImport,
  releaseFailedImport,
  type CancelImportResult,
} from "./import-release";
export { importPermissions } from "./import-classification";
export {
  EXIT_COLUMNS,
  EXIT_IMPORT_JOB_TYPE,
  EXIT_IMPORT_STATUS_LABELS,
  buildExitTemplate,
  cancelExitImport,
  checkExitImport,
  confirmExitImport,
  formatExitDay,
  getExitCoverage,
  listExitImportFailures,
  listExitImports,
  matchExitColumns,
  parseExitDay,
  reviewExitImport,
  startExitImport,
  validateExitRows,
  type CancelExitImportResult,
  type ConfirmExitImportResult,
  type ExitColumnKey,
  type ExitCoverage,
  type ExitImportReview,
  type ExitImportStatus,
  type ExitImportSummary,
  type ExitIssue,
  type ExitProduct,
  type StartExitImportResult,
} from "./exit-import";
export {
  applyExitImport,
  exitImportJobHandlers,
  type ApplyExitImportOutcome,
} from "./exit-import-apply";
export {
  EXPORT_KINDS,
  EXPORT_MAX_ROWS,
  buildExport,
  isExportKind,
  type ExportFormat,
  type ExportKind,
  type ExportResult,
} from "./exports";
export {
  getFirstSteps,
  type FirstSteps,
  type FirstStepsOptions,
} from "./first-steps";
export {
  SETUP_STEP_KEYS,
  doneSteps,
  isSetupStepKey,
  offeredSteps,
  planSetupSteps,
  setupAbilities,
  stepAfter,
  stepBefore,
  waitsForCatalog,
} from "./setup-rules";
export type {
  PlannedStep,
  SetupAbilities,
  SetupPlan,
  SetupStepKey,
  SetupStepStatus,
} from "./setup-rules";
export { getDaySummary, type DayCount, type DaySummary } from "./day-summary";
export {
  TASK_PAGE_SIZE,
  acceptTask,
  assignTask,
  blockTask,
  cancelLockedTasks,
  cancelTask,
  confirmPick,
  countMyTasks,
  createTask,
  deliverTask,
  discardTaskPhoto,
  getTask,
  listTaskPeople,
  listTasks,
  listOpenWorkByPerson,
  assignedOpenWhere,
  OPEN_WORK_PEOPLE_MAX,
  type OpenWorkRow,
  pickUpTask,
  reachesTask,
  releaseTask,
  taskPhotoMode,
  uploadTaskPhoto,
} from "./tasks";
export type {
  ConfirmPickInput,
  CreateTaskInput,
  TaskField,
  TaskListView,
  TaskPage,
  TaskPhotoMode,
  TaskPhotoResult,
  TaskPriority,
  TaskResult,
  TaskSummary,
  TaskView,
} from "./tasks";
export {
  OPEN_TASK_STATUSES,
  WAREHOUSE_TASK_STATUS_LABELS,
  WAREHOUSE_TASK_TRANSITIONS,
  canTaskTransition,
  formatIssueOrderNumber,
  formatTaskNumber,
  taskTransitionProblem,
} from "./task-states";
// WMS-28 (ADR 0073): «Surtir a producción»; Producción sets its materials
// aside and creates the tasks when it releases an order.
export { issuePlacementProblem, setAsideForProduction } from "./issue";
export { nextTaskNumber, pickSources, type PickSource } from "./picking";
export {
  OUTBOUND_LINE_SOURCE,
  PRODUCTION_ORDER_LINE_SOURCE,
} from "./reservation-sources";
export type { WarehouseTaskStatus } from "./task-states";
export {
  AVAILABLE_ANY_LOT,
  availableOfLot,
  STOCK_STATUSES,
  STOCK_STATUS_LABELS,
  isStockStatus,
} from "./stock-status";
export type { StockStatus } from "./stock-status";
export {
  MANUAL_STOCK_STATUSES,
  StatusChangeRejected,
  changeStockStatus,
  permissionForStatusChange,
  writeStatusChange,
} from "./status-change";
export { CapacityNotice } from "./placement";
export type {
  StatusChangeField,
  StatusChangeInput,
  StatusChangeResult,
} from "./status-change";
export {
  consumeReservation,
  freeToMoveFrom,
  freeToTake,
  getReservedTotals,
  PRODUCT_HOLDS,
  releaseReservations,
  reserveStock,
  TASK_HOLD,
} from "./reservations";
export {
  PUTAWAY_CANDIDATES_CHECKED,
  createPendingPutawayTasks,
  createPutawayTasks,
  isTaskNumberClash,
  putawayTarget,
  settleProductionStored,
} from "./putaway";
export {
  PRODUCTION_BATCH_PROCESS,
  PRODUCTION_BATCH_STORED_OPERATION,
  PRODUCTION_BATCH_VERIFICATION_OPERATION,
} from "./production-batch";
export { NO_PRODUCED_ORIGIN } from "./produced-origin";
export type {
  ProducedDescription,
  ProducedOrigin,
  ProducedOriginClient,
  ProducedOriginLine,
  ProducedOutput,
  ProducedReportOutput,
  ProducedSlot,
  ProducedVerification,
} from "./produced-origin";
export type {
  CreatedPutaway,
  PendingPutawayResult,
  PutawayArrival,
} from "./putaway";
export type { ReservationSource, ReserveResult } from "./reservations";
export {
  OUTBOUND_MAX_LINES,
  OUTBOUND_PAGE_SIZE,
  TO_PACK,
  cancelOutboundOrder,
  createOutboundDraft,
  createOutboundOrder,
  getOutboundOrder,
  listOutboundOrders,
  releaseOutboundOrder,
  removeOutboundLine,
  reserveWhatThereIs,
  setOutboundLine,
  updateOutboundOrder,
} from "./outbound-orders";
export type {
  OutboundDraftLineInput,
  OutboundDraftResult,
  OutboundField,
  OutboundHeaderInput,
  OutboundPage,
  OutboundResult,
  OutboundShortage,
  OutboundSummary,
  OutboundView,
  ReleaseOptions,
} from "./outbound-orders";
export {
  askProductionAgain,
  sendProducedToWait,
  stopWaitingForProduction,
  waitingOrderOf,
} from "./outbound-waits";
export type {
  MakeToOrder,
  MakeToOrderLine,
  OutboundWaitView,
  ProducedArrival,
  WaitResult,
  WaitingOrder,
} from "./outbound-waits";
export {
  OUTBOUND_WAIT_STATUS_LABELS,
  type OutboundWaitStatus,
} from "./wait-states";
export {
  countOrdersToPack,
  finishPacking,
  getPackingView,
  packScan,
  packingEnabled,
  reopenPackage,
  reportPackShortage,
  sealPackage,
  startPacking,
  unpackFromPackage,
} from "./packing";
export type {
  PackField,
  PackResult,
  PackScanInput,
  PackageView,
  PackingLineView,
  PackingView,
  SealPackageInput,
  UnpackPackageInput,
} from "./packing";
export {
  READY_PAGE_SIZE,
  SHIPMENT_MAX_ORDERS,
  SHIPMENT_PAGE_SIZE,
  addShipmentOrders,
  cancelShipment,
  countOrdersToArm,
  countOrdersToShip,
  createShipment,
  dispatchShipment,
  getShipment,
  listReadyOrders,
  listShipments,
  removeShipmentOrder,
  shipmentDetailsRequired,
  shipmentOfOrder,
  updateShipment,
} from "./shipments";
export type {
  ReadyOrder,
  ReadyPage,
  ShipmentField,
  ShipmentHeaderInput,
  ShipmentLineView,
  ShipmentOrderView,
  ShipmentPackageView,
  ShipmentPage,
  ShipmentResult,
  ShipmentSummary,
  ShipmentView,
} from "./shipments";
export { buildShipmentPdf } from "./shipment-pdf";
export type { ShipmentPdf } from "./shipment-pdf";
export {
  LABELS_MAX,
  LABEL_COPIES_MAX,
  LABEL_KINDS,
  TOO_MANY_MESSAGE,
  buildLabels,
  isLabelKind,
  labelDefaults,
  previewLocationLabels,
  productLabelOptions,
} from "./labels";
export type {
  LabelKind,
  LocationLabelPreview,
  LabelPdf,
  LabelRequest,
  LabelsResult,
  ProductLabelOptions,
} from "./labels";
export {
  SHIPMENT_STATUSES,
  SHIPMENT_STATUS_LABELS,
  formatShipmentNumber,
} from "./shipment-states";
export type { ShipmentStatus } from "./shipment-states";
export { TO_SHIP } from "./shipment-ready";
export {
  SHIPMENT_DISPATCHED_OPERATION,
  SHIPMENT_PROCESS,
} from "./shipment-process";
export {
  CUSTOMER_RETURN_MAX_LINES,
  CUSTOMER_RETURN_PAGE_SIZE,
  CustomerReturnRejected,
  applyReturnDecision,
  countReturnsToReview,
  decideCustomerReturn,
  findCustomerReturnByKey,
  findReturnableOrders,
  getCustomerReturn,
  getReturnableOrder,
  listCustomerReturns,
  listReturnPlaces,
  receiveCustomerReturn,
  returnsOfOrder,
  returnsWithoutOrderAllowed,
} from "./customer-returns";
export type {
  CustomerReturnDecisionInput,
  CustomerReturnField,
  CustomerReturnInput,
  CustomerReturnLineInput,
  CustomerReturnLineView,
  CustomerReturnPage,
  CustomerReturnResult,
  CustomerReturnSummary,
  CustomerReturnView,
  ReturnPlace,
  ReturnableOrder,
  ReturnableOrderSummary,
  ReturnableRow,
} from "./customer-returns";
export {
  CUSTOMER_RETURN_STATUS_LABELS,
  RETURN_OUTCOMES,
  formatCustomerReturnNumber,
  isCustomerReturnStatus,
  isReturnOutcome,
} from "./customer-return-states";
export type {
  CustomerReturnStatus,
  ReturnOutcome,
} from "./customer-return-states";
export {
  FACILITY_TRANSFER_MAX_LINES,
  FACILITY_TRANSFER_PAGE_SIZE,
  addFacilityTransferLine,
  cancelFacilityTransfer,
  countTransfersToReceive,
  createFacilityTransfer,
  findFacilityTransferByKey,
  findFacilityTransferByNumber,
  getFacilityTransfer,
  hasSeveralFacilities,
  listFacilityTransfers,
  listTransferDestinations,
  listTransferReceivePlaces,
  receiveFacilityTransfer,
  removeFacilityTransferLine,
  resolveFacilityTransfer,
  sendFacilityTransfer,
} from "./facility-transfers";
export type {
  FacilityTransferDetail,
  FacilityTransferField,
  FacilityTransferLineView,
  FacilityTransferPage,
  FacilityTransferReceiptView,
  FacilityTransferResult,
  FacilityTransferSummary,
  FacilityTransferView,
  ReceiveFacilityTransferLineInput,
  TransferDestination,
  TransferPlace,
} from "./facility-transfers";
export { buildFacilityTransferPdf } from "./facility-transfer-pdf";
export type { FacilityTransferPdf } from "./facility-transfer-pdf";
export {
  FACILITY_TRANSFER_STATUS_LABELS,
  formatFacilityTransferNumber,
  parseFacilityTransferNumber,
} from "./facility-transfer-states";
export type { FacilityTransferStatus } from "./facility-transfer-states";
export {
  OUTBOUND_ORDER_STATUSES,
  OUTBOUND_ORDER_STATUS_LABELS,
  OUTBOUND_ORDER_TRANSITIONS,
  canOutboundTransition,
  formatOutboundNumber,
  isOutboundOrderStatus,
  outboundTransitionProblem,
} from "./outbound-states";
export type { OutboundOrderStatus } from "./outbound-states";
export {
  OUTBOUND_IMPORT_COLUMNS,
  OUTBOUND_IMPORT_MAX_ORDERS,
  OUTBOUND_IMPORT_MAX_ROWS,
  OUTBOUND_IMPORT_STATUS_LABELS,
  buildOutboundTemplate,
  cancelOutboundImport,
  confirmOutboundImport,
  listOutboundImports,
  matchOutboundColumns,
  outboundSourceKey,
  reviewOutboundImport,
  startOutboundImport,
  validateOutboundRows,
} from "./outbound-import";
export type {
  CancelOutboundImportResult,
  ConfirmOutboundImportResult,
  OutboundImportReview,
  OutboundImportStatus,
  OutboundImportSummary,
  OutboundIssue,
  StartOutboundImportResult,
} from "./outbound-import";
export {
  CAPACITY_MODE,
  EXPIRY_NOTICE,
  PICK_EXPIRED,
  ENTRY_REPEAT_WINDOW,
  INVENTORY_SETTINGS,
  SETUP_SETTINGS,
  PICKING_STRATEGY,
  PUTAWAY_MODE,
  REPAIR_RELEASE,
  PUTAWAY_PREFERENCE,
  CONTAINERS_MODE,
  PACKING_MODE,
  SHIPMENT_DETAILS,
  CUSTOMER_RETURN_WITHOUT_ORDER,
  INCIDENT_PHOTO,
  TASK_PHOTO,
  LABEL_FORMAT,
  LABEL_CODES_SETTING,
  REPLENISHMENT_MODE,
  ABC_BASIS,
  ABC_CUTS,
  ABC_PERIOD,
  COUNT_REVIEW_THRESHOLD,
  ADJUSTMENT_APPROVAL_THRESHOLD,
  DIGEST_DAYS,
  DIGEST_HOUR,
  KPI_IDLE_DAYS,
  SLOTTING_CONSOLIDATE,
  SLOTTING_FAST_CLASSES,
  SLOTTING_LIMIT,
} from "./settings";
export { checkPlacement, loadPlacementRules } from "./placement";
export type {
  Arrival,
  CapacityPolicy,
  OverCapacity,
  PlacementProblem,
  PlacementResult,
  PlacementRules,
} from "./placement";
export { getLocationOccupancy } from "./location-occupancy";
export type { LocationOccupancy, OccupancyReport } from "./location-occupancy";
export {
  EXPIRING_PAGE_SIZE,
  changeLotExpiry,
  countExpiringLots,
  getLot,
  listExpiringLots,
  listLotStock,
  listProductLots,
  lotSourceChoices,
} from "./lots";
export type {
  ExpiringLot,
  ExpiringPage,
  LotCard,
  LotExpiryResult,
  LotStock,
  ProductLot,
} from "./lots";
export {
  formatLotDay,
  lotDayOf,
  lotLabel,
  normalizeLotCode,
  parseLotDay,
} from "./lot-rules";
export {
  MAX_SERIALS_PER_OPERATION,
  normalizeSerial,
  parseSerialList,
  serialCountProblem,
  serialsText,
} from "./serial-rules";
export { serialKey, serialsOfLines as serialUnitsOfLines } from "./serials";
export { parseCalendarDay } from "./lot-rules";
export {
  SERIAL_PAGE_SIZE,
  findTraceMatches,
  listProductSerials,
  traceLot,
  tracePurchaseOrder,
  traceSerial,
} from "./traceability";
export type {
  LotTrace,
  PurchaseTrace,
  SerialPage,
  SerialTrace,
  TraceMatch,
  TraceOrder,
  TraceOrigin,
  TraceShipment,
  TraceReturn,
} from "./traceability";
export {
  CONTAINER_EVENT_PAGE_SIZE,
  CONTAINER_PAGE_SIZE,
  closeContainer,
  containersEnabled,
  containersVisible,
  findContainerByCode,
  getContainer,
  listContainerEvents,
  listContainers,
  listOpenContainersAt,
  moveContainer,
  packStock,
  unpackStock,
} from "./containers";
export type {
  ContainerEventPage,
  ContainerEventView,
  ContainerField,
  ContainerItemView,
  ContainerPage,
  ContainerResult,
  ContainerSummary,
  ContainerView,
  MoveContainerInput,
  MoveContainerResult,
  PackInput,
  UnpackInput,
} from "./containers";
export {
  CONTAINER_KIND_SUGGESTIONS,
  PACKAGE_KIND_SUGGESTIONS,
  DEFAULT_CONTAINER_KIND,
  containerName,
  formatContainerNumber,
} from "./container-rules";
export {
  REPLENISHMENT_PAGE_SIZE,
  ROUND_NOTE,
  getReplenishmentRule,
  listPickingPlaces,
  listReplenishmentRules,
  removeReplenishmentRule,
  replenishNow,
  replenishmentVisible,
  runReplenishmentRound,
  saveReplenishmentRule,
} from "./replenishment";
export type {
  ReplenishNowResult,
  ReplenishmentField,
  ReplenishmentRoundResult,
  ReplenishmentRuleInput,
  ReplenishmentRulePage,
  ReplenishmentRuleResult,
  ReplenishmentRuleView,
} from "./replenishment";
export { REPLENISHMENT_STATE_LABELS } from "./replenishment-rules";
export type { ReplenishmentState } from "./replenishment-rules";
export {
  PROGRAM_BASIS_LABELS,
  countTodayCounts,
  createCountProgram,
  generateTodayCounts,
  getCountProgram,
  listCountPrograms,
  runCycleCountRound,
  setCountProgramPaused,
  updateCountProgram,
} from "./cycle-counts";
export type {
  CountProgramBasis,
  CountProgramDetail,
  CountProgramSummary,
  GenerateNowResult,
  PauseResult,
  ProgramField,
  ProgramInput,
  ProgramResult,
} from "./cycle-counts";
export { ACCURACY_MAX_ROWS, getCountAccuracy } from "./count-accuracy";
export type {
  AccuracyFigures,
  AccuracyPeriod,
  CountAccuracy,
} from "./count-accuracy";
export { CROSS_DOCK_MODE, MAKE_TO_ORDER_MODE } from "./settings";
export { planCrossDock, rankWaitingLines } from "./cross-dock-rules";
export { lockOrdersForProduced, sendToWaitingOrders } from "./cross-docking";
export type { CrossDockSent } from "./cross-docking";
// WMS-41 (ADR 0053): what Inventario may ask to authorize.
export { INVENTORY_APPROVAL_TYPES } from "./approvals";
export {
  ADJUSTMENT_APPROVAL,
  COUNT_APPROVAL,
  DISPOSAL_APPROVAL,
} from "./approval-keys";
export type { AdjustmentResult, PendingApproval } from "./movements";
// WMS-25 (ADR 0054): picking waves, walking order and several tasks at once.
export { PICKING_MODE } from "./settings";
export {
  WAVE_CANDIDATES_MAX,
  WAVE_MAX_ORDERS,
  WAVE_PICKS_PAGE_SIZE,
  assignWaveTasks,
  cancelWave,
  confirmWavePick,
  createWave,
  deliverWavePicks,
  getWave,
  listOpenWaves,
  listWaveCandidates,
  listWaves,
  takeWaveTasks,
  waveOfOrder,
  wavesEnabled,
} from "./waves";
export type {
  WaveCandidate,
  WaveField,
  WavePage,
  WavePick,
  WavePickPart,
  WaveResult,
  WaveSummary,
  WaveView,
} from "./waves";
export { PICK_WAVE_STATUS_LABELS, formatWaveNumber } from "./wave-states";
export type { PickWaveStatus } from "./wave-states";
export { compareRoute, inRouteOrder } from "./pick-route";
export {
  TASK_GROUP_MAX,
  assignTasks,
  confirmPickGroup,
  deliverPickGroup,
  nextTaskFor,
  takeTasks,
} from "./tasks";
export type { TaskGroupResult } from "./tasks";
export { DAILY_DIGEST_NOTICE, INVENTORY_NOTIFICATION_TYPES } from "./notices";
export {
  DAILY_DIGEST_JOB_TYPE,
  DIGEST_LINES,
  dailyDigestJobHandlers,
  digestSections,
  digestGoesOn,
  purgeEndedDigests,
  runDailyDigestRound,
  sendDailyDigest,
} from "./daily-digest";
export type {
  DigestOutcome,
  DigestRoundResult,
  DigestSection,
} from "./daily-digest";
export { INVENTORY_WEBHOOK_EVENTS } from "./webhooks";
// WMS-64 (ADR 0092): what Inventario offers to automations.
export {
  INVENTORY_AUTOMATION_ACTIONS,
  INVENTORY_AUTOMATION_TRIGGERS,
} from "./automations";
export {
  INCIDENT_PAGE_SIZE,
  addIncidentNote,
  countOpenIncidents,
  discardIncidentPhoto,
  dismissIncident,
  getIncident,
  incidentPhotoRequired,
  listIncidents,
  reachesIncident,
  reportIncident,
  resolveIncident,
  startIncident,
  uploadIncidentPhoto,
} from "./incidents";
export type {
  IncidentDetail,
  IncidentField,
  IncidentPage,
  IncidentPhoto,
  IncidentPhotoResult,
  IncidentResult,
  IncidentSummary,
  IncidentView,
  ReportIncidentInput,
} from "./incidents";
export {
  INCIDENT_KINDS,
  INCIDENT_KIND_LABELS,
  INCIDENT_STATUS_LABELS,
  formatIncidentNumber,
  isIncidentKind,
} from "./incident-states";
export type { IncidentKind, IncidentStatus } from "./incident-states";
// WMS-42 (ADR 0065): equipment of a warehouse.
export {
  EQUIPMENT_PAGE_SIZE,
  countEquipmentAttention,
  createEquipment,
  equipmentTypesForTasks,
  getEquipment,
  hasEquipmentHere,
  listEquipment,
  listEquipmentTypes,
  mayEditEquipmentTypes,
  recordMaintenance,
  retireEquipment,
  returnEquipmentToService,
  runEquipmentMaintenanceRound,
  saveEquipmentType,
  setEquipmentOutOfService,
  setEquipmentTypeArchived,
  updateEquipment,
} from "./equipment";
export type {
  EquipmentChoice,
  EquipmentDetail,
  EquipmentField,
  EquipmentInput,
  EquipmentListFilter,
  EquipmentPage,
  EquipmentResult,
  EquipmentSummary,
  EquipmentTypeResult,
  EquipmentTypeView,
  MaintenanceInput,
} from "./equipment";
export {
  EQUIPMENT_STATUS_LABELS,
  EQUIPMENT_TYPES_MAX,
} from "./equipment-rules";
export type { MaintenancePhase } from "./equipment-rules";
export {
  EQUIPMENT_MAINTENANCE_NOTICE,
  EQUIPMENT_ON_BROKEN_REPORT,
  EQUIPMENT_SETTINGS,
} from "./settings";
export { changeTaskEquipment, taskEquipmentChoices } from "./tasks";
export {
  DISPOSABLE_STATUSES,
  disposalNeedsApproval,
  disposeStock,
  findDisposalConfirmation,
  postDisposal,
  type DisposalField,
  type DisposalInput,
  type DisposalLine,
  type DisposalResult,
} from "./disposal";
export {
  REPAIR_EXITS_THROUGH_INSPECTION,
  REPAIR_THROUGH_INSPECTION,
  repairExitsOf,
} from "./repair-release";
export {
  STOCK_STATUS_FILTER_OPTIONS,
  chosenStockStatus,
  productsInStatusWhere,
} from "./status-filter";
export {
  INSPECTION_PAGE_SIZE,
  countAwaitingInspection,
  countInRepair,
  listAwaitingInspection,
  listInRepair,
  type AwaitingInspectionItem,
  type AwaitingInspectionPage,
} from "./inspection";
export {
  KPI_COST_GROUPS_MAX,
  KPI_IDLE_SCAN_MAX,
  KPI_ORDERS_MAX,
  KPI_TASK_ROWS_MAX,
  KPI_FACILITIES_MAX,
  KPI_TOP_PRODUCTS,
  getIndicatorsByFacility,
  getWarehouseIndicators,
  type IndicatorsByFacility,
  type KpiFacilityRow,
  type KpiHeadline,
  type KpiIdleRow,
  type KpiPersonRow,
  type KpiProductRow,
  type KpiTimes,
  type KpiZoneRow,
  type TaskKindCounts,
  type WarehouseIndicators,
} from "./indicators";
export {
  KPI_DEFAULT_PRESET,
  KPI_MAX_DAYS,
  KPI_PRESETS,
  countChange,
  durationText,
  previousPeriod,
  shareChange,
  timeChange,
  type KpiPeriod,
  type KpiPreset,
} from "./indicator-rules";

export {
  headlineFigures,
  headlineTruncated,
  type HeadlineFigure,
} from "./indicator-headline";

// WMS-66: what Inventario offers to the global search (ADR 0081).
export { INVENTORY_SEARCH_SOURCES } from "./search";
export {
  REWORK_SOURCE_STATUSES,
  planHeldTakes,
  planMaterialTakes,
  postProduction,
  reachableMaterial,
  reverseProduction,
  type MaterialTake,
  type ProductionOutputInput,
  type ReworkSourceStatus,
} from "./production-entry";
export { dayWindow } from "./calendar-day";
export { KEY_REUSED } from "./movements";
export {
  SLOTTING_SCAN_MAX,
  SUGGESTION_CHANGED,
  acceptSlottingSuggestion,
  listSlottingSuggestions,
} from "./slotting";
export type {
  SlottingAcceptInput,
  SlottingAcceptResult,
  SlottingList,
  SlottingSuggestion,
} from "./slotting";
export { SLOTTING_KINDS, isSlottingKind } from "./slotting-rules";
export type { SlottingKind } from "./slotting-rules";
export {
  calendarDay,
  resolvePeriod,
  shareOf,
  shippedOnTime,
  timeFigures,
} from "./indicator-rules";
export { companyTimeZone, dayOf, windowOf } from "./calendar-day";
export { warehouseOpenWork } from "./warehouse-open-work";
