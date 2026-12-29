import { normalizeRootAppData } from "./resellitSchema.js";
import { readStoredBatches, validateStoredCollections, LEGACY_EBAY_IMPORTS_KEY } from "./backupFoundation.js";

export const STORAGE_KEY = "toolstack.resellit.v1";
export const OLD_STORAGE_KEY = "toolstack.resellerit.v1";

// Exact source strings allow detection of completed changes made by another tab.
const workspaceKeys = [STORAGE_KEY, OLD_STORAGE_KEY, LEGACY_EBAY_IMPORTS_KEY];
export const STORAGE_CONFLICT = "Workspace changed in another tab or window. Save and backup are blocked here. Preserve any unsaved input, then reload the latest workspace.";
export const STORAGE_UNVERIFIED = "Workspace storage could not be verified. No successful save is confirmed. Preserve unsaved input and reload before retrying.";

export function captureWorkspaceSnapshot(storage) {
  return Object.fromEntries(workspaceKeys.map(key => [key, storage.getItem(key)]));
}
export function assertWorkspaceCurrent(storage, snapshot) {
  if (!snapshot) throw new Error(STORAGE_UNVERIFIED);
  let current;
  try { current = captureWorkspaceSnapshot(storage); }
  catch { throw new Error(STORAGE_UNVERIFIED); }
  if (workspaceKeys.some(key => snapshot[key] !== current[key])) throw new Error(STORAGE_CONFLICT);
  return current;
}
export function commitWorkspaceSnapshot(storage, snapshot, payload) {
  assertWorkspaceCurrent(storage, snapshot);
  try { storage.setItem(STORAGE_KEY, payload); }
  catch { throw new Error("Save failed: browser storage is full or unavailable. Current saved data has not been confirmed changed."); }
  let saved;
  try { saved = captureWorkspaceSnapshot(storage); }
  catch { throw new Error(STORAGE_UNVERIFIED); }
  if (saved[STORAGE_KEY] !== payload || workspaceKeys.slice(1).some(key => snapshot[key] !== saved[key])) throw new Error(STORAGE_UNVERIFIED);
  return saved;
}
export const STORAGE_LOAD_WARNING = "Stored ResellIt data could not be loaded. Your original browser data has been preserved. Restore from a recent backup before entering new data.";

function emptyAppData() {
  return normalizeRootAppData({
    version: 2,
    items: [],
    expenses: [],
    purchaseRecords: [],
    purchaseTransactions: [],
    purchaseAllocations: [],
    evidenceRecords: [],
    eigenbelege: [],
  });
}

export function loadInitialAppData(storage) {
  const emptyResult = { data: emptyAppData(), warning: "" };
  if (!storage) return { ...emptyResult, warning: STORAGE_LOAD_WARNING };

  let raw;
  let shouldMigrateOldData = false;
  try {
    raw = storage.getItem(STORAGE_KEY);
    if (raw === null) {
      raw = storage.getItem(OLD_STORAGE_KEY);
      shouldMigrateOldData = raw !== null;
    }
  } catch {
    return { ...emptyResult, warning: STORAGE_LOAD_WARNING };
  }

  if (raw === null) {
    try { return {data:{...emptyResult.data,ebayImportBatches:readStoredBatches(storage,{})},warning:""}; } catch { return {...emptyResult,warning:STORAGE_LOAD_WARNING}; }
  }

  try {
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) throw new TypeError("Invalid ResellIt storage payload");
    validateStoredCollections(parsed);
    const data = {...normalizeRootAppData(parsed),ebayImportBatches:readStoredBatches(storage,parsed)};

    if (shouldMigrateOldData) {
      try {
        storage.setItem(STORAGE_KEY, JSON.stringify({
          ...parsed,
          version: data.version,
          ebayImportBatches: data.ebayImportBatches,
          items: data.items,
          expenses: data.expenses,
          purchaseRecords: data.purchaseRecords,
          purchaseTransactions: data.purchaseTransactions,
          purchaseAllocations: data.purchaseAllocations,
          evidenceRecords: data.evidenceRecords,
          eigenbelege: data.eigenbelege,
          updatedAt: new Date().toISOString(),
        }));
      } catch {
        // Valid legacy data is still safe to use if its migration copy cannot be written.
      }
    }

    return { data, warning: "" };
  } catch {
    return { ...emptyResult, warning: STORAGE_LOAD_WARNING };
  }
}

export function loadInitialBrowserAppData(browserWindow) {
  try {
    const storage = browserWindow?.localStorage;
    let snapshot = captureWorkspaceSnapshot(storage);
    const result = loadInitialAppData({
      getItem: key => snapshot[key] ?? null,
      setItem: (key, value) => {
        if (key !== STORAGE_KEY) throw new Error(STORAGE_UNVERIFIED);
        snapshot = commitWorkspaceSnapshot(storage, snapshot, value);
      },
    });
    return { ...result, snapshot };
  } catch {
    return { data: emptyAppData(), warning: STORAGE_LOAD_WARNING, snapshot: null };
  }
}
