// Physical facilities and locations shared by Inventario and Compras.
export {
  MAIN_FACILITY_CODE,
  MAIN_FACILITY_NAME,
  createDefaultLevels,
  ensureDefaultLocation,
} from "./bootstrap";
export {
  MAX_LOCATIONS,
  archiveLocation,
  setStagingLocation,
  createLocation,
  editLocation,
  listLocations,
  saveLocationLevels,
  moveLocation,
  renameLocation,
  restoreLocation,
  setLocationLimits,
} from "./hierarchy";
export type {
  CreateLocationInput,
  EditLocationInput,
  LevelsInput,
  LocationField,
  LocationLimitsInput,
  LocationNode,
  LocationResult,
  LocationTree,
} from "./hierarchy";
export {
  DEFAULT_LEVEL_NAMES,
  LOCATION_PARENTS,
  LOCATION_PATH_SEPARATOR,
  LOCATION_TYPES,
  LOCATION_TYPE_LABELS,
  MAX_LOCATION_LEVELS,
  canContain,
  compareLocationNames,
  fitProblem,
  formatLocationPath,
  isLocationType,
  levelsInside,
  locationPath,
  locationPathNames,
  normalizeLocationCode,
} from "./levels";
export type { LevelRef, LocationType, LocationWithParents } from "./levels";
export {
  CAPACITY_MEASURES,
  CAPACITY_SCALE,
  LITERS_PER_CUBIC_METER,
  MAX_CAPACITY,
  MAX_RESTRICTED_PRODUCTS,
  NO_CAPACITY,
  describeCapacity,
  foldCode,
  formatCapacityAmount,
  formatCapacityUse,
  isUnlimited,
  parseCapacity,
  scaleToTell,
  splitProductCodes,
} from "./limits";
export type { CapacityLimits, CapacityMeasure } from "./limits";
export { getDefaultLocation } from "./locations";
export { getLocationCustomValues } from "./custom-values";
export { STAGING_NAME, ensureStagingLocation } from "./staging";
export {
  PRODUCTION_AREA_NAME,
  ensureProductionArea,
  productionAreaWhenNone,
} from "./production-area";
export { NOT_TRANSIT, TRANSIT_NAME, ensureTransitLocation } from "./transit";
export {
  FACILITY_OUT_OF_SCOPE_MESSAGE,
  OUT_OF_SCOPE_MESSAGE,
  assertFacilityInScope,
  assertLocationsInScope,
  assertWholeFacilityInScope,
  facilityInScope,
  isFacilityInScope,
  isLimited,
  locationScopeWhere,
  locationsOutOfScope,
  placeOfLocation,
} from "./scope";
export type { LocationScopeReader, LocationScopeWhere } from "./scope";
export type { LocationActor } from "./locations";
export {
  FACILITIES_LIMIT_KEY,
  NO_FACILITY_MESSAGE,
  activeFacilityOf,
  archiveFacility,
  createFacility,
  getActiveFacility,
  listArchivedFacilities,
  listFacilities,
  reactivateFacility,
  switchFacility,
  updateFacility,
} from "./facilities";
export type {
  ArchivedFacility,
  FacilityField,
  FacilityInput,
  FacilityResult,
  FacilitySummary,
} from "./facilities";
export { ARCHIVED_FACILITY_MESSAGE, holdOpenFacility } from "./facility-lock";
