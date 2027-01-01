import { assertPayoutReviews } from "./payoutReconciliation.js";
import { normalizeRootAppData, isLegacyProofImageTooLarge } from "./resellitSchema.js";
import { isFullBackupPayload } from "./resellitLogic.js";
import { assertBusinessAdministration } from "./businessAdministration.js";
import { assertPackagingEvents } from './packagingTracker.js';
export const BACKUP_VERSION=6;
export const LEGACY_EBAY_IMPORTS_KEY="toolstack.resellit.ebayImports.v1";
export const arrays=["items","expenses","purchaseRecords","purchaseTransactions","purchaseAllocations","evidenceRecords","eigenbelege","normalizedEbayRecords","ebayMappingProfiles","ebayImportBatches","payoutReviews","businessAdministration","packagingEvents"];
export function assertBatches(value) {
  if (!Array.isArray(value) || value.some(x=>!x || typeof x!=="object" || typeof x.id!=="string" || !x.id || !Array.isArray(x.columns) || !Array.isArray(x.rows)) || new Set(value.map(x=>x.id)).size!==value.length) throw Error("Invalid eBay report batches; original data has not been changed.");
  return value;
}
export function readStoredBatches(storage, parsed) {
  if (Object.hasOwn(parsed,"ebayImportBatches")) return assertBatches(parsed.ebayImportBatches);
  if (Number(parsed.version)>=3) throw Error("Report batches missing from current storage");
  const raw=storage.getItem(LEGACY_EBAY_IMPORTS_KEY);
  return raw===null ? [] : assertBatches(JSON.parse(raw).batches);
}
export function createBackup(data, now=new Date().toISOString()) {
  const result={type:"RESELLERIT_BACKUP",version:BACKUP_VERSION,...Object.fromEntries(arrays.map(k=>[k,data[k]??[]])),exportedAt:now};
  assertBatches(result.ebayImportBatches);
  assertPayoutReviews(result.payoutReviews);
  assertBusinessAdministration(result.businessAdministration);
  assertPackagingEvents(result.packagingEvents);
  return result;
}
export function validateStoredCollections(parsed) {
  if (!parsed || typeof parsed!=="object" || Array.isArray(parsed)) throw Error("Invalid storage payload.");
  const version=Number(parsed.version??2);
  if (![1,2,3,4,5,6].includes(version)) throw Error("Unsupported backup version.");
  if (!Array.isArray(parsed.items)) throw Error("Inventory is missing.");
  for(const key of arrays) {
    if (((key==="packagingEvents"?version>=6:key==="businessAdministration"?version>=5:key==="payoutReviews"?version>=4:version>=3)||Object.hasOwn(parsed,key)) && !Array.isArray(parsed[key])) throw Error("Missing or invalid "+key+".");
    if (Array.isArray(parsed[key]) && parsed[key].some(x=>!x||typeof x!=="object"||Array.isArray(x))) throw Error("Invalid record in "+key+".");
  }
  if(Object.hasOwn(parsed,"payoutReviews"))assertPayoutReviews(parsed.payoutReviews);
  if(Object.hasOwn(parsed,"businessAdministration"))assertBusinessAdministration(parsed.businessAdministration);
  if(Object.hasOwn(parsed,"packagingEvents"))assertPackagingEvents(parsed.packagingEvents);
  if (parsed.items.some(x=>typeof x.id!=="string"||!x.id) || new Set(parsed.items.map(x=>x.id)).size!==parsed.items.length) throw Error("Missing or duplicate inventory IDs.");
  if (parsed.items.some(x=>isLegacyProofImageTooLarge(x.proofImageDataUrl))) throw Error("An oversized legacy proof attachment requires separate recovery before import; original data is preserved.");
}
export function prepareBackupRestore(parsed, currentBatches=[], currentPayoutReviews=[], currentBusinessAdministration=[], currentPackagingEvents=[]) {
  if (!isFullBackupPayload(parsed)) throw Error("Not a full ResellIt backup.");
  validateStoredCollections(parsed);
  if (!Object.hasOwn(parsed,"ebayImportBatches") && currentBatches.length) throw Error("Legacy backup omits report batches. Export a version 3 backup first and use a separate workspace for this older restore.");
  if (!Object.hasOwn(parsed,"payoutReviews") && currentPayoutReviews.length) throw Error("Older backup omits payout review history. Export a current version 4 backup and use a separate workspace for this older restore.");
  if (!Object.hasOwn(parsed,"businessAdministration") && currentBusinessAdministration.length) throw Error("Older backup omits business administration history. Export a current version 5 backup and use a separate workspace for this older restore.");
  if (!Object.hasOwn(parsed,"packagingEvents") && currentPackagingEvents.length) throw Error("Older backup omits packaging history. Export a version 6 backup first and use a separate workspace for this older restore.");
  const ebayImportBatches=assertBatches(parsed.ebayImportBatches??[]);
  return {...normalizeRootAppData(parsed),version:BACKUP_VERSION,ebayImportBatches,payoutReviews:assertPayoutReviews(parsed.payoutReviews??[]),businessAdministration:assertBusinessAdministration(parsed.businessAdministration??[]),packagingEvents:assertPackagingEvents(parsed.packagingEvents??[])};
}

