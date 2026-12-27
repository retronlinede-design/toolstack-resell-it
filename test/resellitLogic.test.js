import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import {
  generateHtmlDescription,
  generateListingDraft,
  generatedConditionText,
  listingCompleteness,
  listingReadiness,
} from "../src/ebayListingTemplate.js";
import {
  CURRENT_DATE,
  DEFAULT_CLASSIFICATION,
  DEFAULT_EBAY_FEE_MODE,
  DEFAULT_LANGUAGE,
  DEFAULT_LISTING_LANGUAGE,
  createDraftEigenbelegForItem,
  defaultEigenbeleg,
  defaultEvidenceRecord,
  defaultItem,
  defaultPurchaseRecord,
  eigenbelegFromLegacyItem,
  emptyItem,
  emptyEigenbeleg,
  emptyEvidenceRecord,
  emptyPurchaseRecord,
  evidenceRecordFromLegacyItem,
  getComplianceSummary,
  getItemTaxReadiness,
  isBusinessRelevant,
  isValidEigenbeleg,
  isValidEvidenceRecord,
  isValidPurchaseRecord,
  itemRequiresEigenbeleg,
  migrateLegacySalePrice,
  normalizeEigenbeleg,
  normalizeEvidenceRecord,
  normalizeExpense,
  normalizeItem as normalizeSchemaItem,
  normalizePurchaseRecord,
  normalizeRootAppData,
  purchaseRecordFromLegacyItem,
  scaffoldTaxComplianceRecordsFromItems,
  sellerClassificationLabel,
  sellerClassificationOptions,
  statusLabel,
  statusOptions,
  validateEigenbeleg,
  validateEvidenceRecord,
  validatePurchaseRecord,
} from "../src/resellitSchema.js";
import {
  MAX_LEGACY_PROOF_IMAGE_BYTES,
  duplicateItemForDraft,
  ebayConditionText,
  finalSaleValue,
  hasListingDraft,
  isActiveStockItem,
  isFullBackupPayload,
  isSoldStatus,
  itemStatus,
  itemStatusValue,
  markListingNeeded,
  normalizeItem,
  platformFees,
  sanitizeHtmlPreview,
  summarizeSoldPerformance,
} from "../src/resellitLogic.js";
import {
  STORAGE_KEY,
  STORAGE_LOAD_WARNING,
  loadInitialAppData,
  loadInitialBrowserAppData,
} from "../src/resellitStorage.js";
import { matchesStockIssueFilter, stockItemNeedsAttention } from "../src/stockControlFilters.js";

function memoryStorage(initial = {}) {
  const values = new Map(Object.entries(initial));
  const writes = [];
  return {
    writes,
    getItem(key) {
      return values.has(key) ? values.get(key) : null;
    },
    setItem(key, value) {
      writes.push([key, value]);
      values.set(key, value);
    },
  };
}

test("first run without storage starts with empty application data", () => {
  const storage = memoryStorage();
  const result = loadInitialAppData(storage);

  assert.deepEqual(result.data.items, []);
  assert.deepEqual(result.data.expenses, []);
  assert.deepEqual(result.data.purchaseRecords, []);
  assert.deepEqual(result.data.purchaseTransactions, []);
  assert.deepEqual(result.data.purchaseAllocations, []);
  assert.deepEqual(result.data.evidenceRecords, []);
  assert.deepEqual(result.data.eigenbelege, []);
  assert.equal(result.warning, "");
  assert.deepEqual(storage.writes, []);
});

test("valid storage loads existing application data normally", () => {
  const storedItem = { id: "saved-1", name: "Saved inventory", status: "Listed" };
  const storage = memoryStorage({
    [STORAGE_KEY]: JSON.stringify({ version: 2, items: [storedItem], expenses: [], purchaseRecords: [], evidenceRecords: [], eigenbelege: [] }),
  });
  const result = loadInitialAppData(storage);

  assert.equal(result.data.items.length, 1);
  assert.equal(result.data.items[0].id, "saved-1");
  assert.equal(result.data.items[0].name, "Saved inventory");
  assert.equal(result.warning, "");
  assert.deepEqual(storage.writes, []);
});

test("malformed storage returns empty data, preserves the payload, and exposes recovery state", () => {
  const malformedPayload = "{not valid JSON";
  const storage = memoryStorage({ [STORAGE_KEY]: malformedPayload });
  const result = loadInitialAppData(storage);

  assert.deepEqual(result.data.items, []);
  assert.deepEqual(result.data.expenses, []);
  assert.deepEqual(result.data.purchaseRecords, []);
  assert.deepEqual(result.data.purchaseTransactions, []);
  assert.deepEqual(result.data.purchaseAllocations, []);
  assert.deepEqual(result.data.evidenceRecords, []);
  assert.deepEqual(result.data.eigenbelege, []);
  assert.equal(result.warning, STORAGE_LOAD_WARNING);
  assert.match(result.warning, /could not be loaded/i);
  assert.match(result.warning, /preserved/i);
  assert.match(result.warning, /restore from a recent backup/i);
  assert.deepEqual(storage.writes, []);
  assert.equal(storage.getItem(STORAGE_KEY), malformedPayload);
});

test("unavailable browser storage exposes empty recovery state", () => {
  const browserWindow = {};
  Object.defineProperty(browserWindow, "localStorage", {
    get() {
      throw new Error("Storage access denied");
    },
  });

  const result = loadInitialBrowserAppData(browserWindow);
  assert.deepEqual(result.data.items, []);
  assert.equal(result.warning, STORAGE_LOAD_WARNING);
});

test("emptyItem and defaultItem schema shape remains stable", () => {
  const expectedKeys = [
    "name",
    "category",
    "classification",
    "sellerClassification",
    "sourceType",
    "sourceName",
    "sourceLocation",
    "purchaseDate",
    "purchasePrice",
    "hasReceipt",
    "receiptType",
    "paymentMethod",
    "expectedSalePrice",
    "status",
    "ebayTitle",
    "saleDate",
    "salePrice",
    "finalSalePrice",
    "buyerPlatform",
    "shippingChargedToBuyer",
    "actualShippingCost",
    "packagingCost",
    "carrier",
    "trackingNumber",
    "shippedDate",
    "trackingNotes",
    "refundAmount",
    "refundDate",
    "returnPostageCost",
    "refundReason",
    "ebayFees",
    "ebayFeeMode",
    "feePercent",
    "fixedFee",
    "estimatedEbayFee",
    "manualEbayFee",
    "promotedListingFee",
    "otherPlatformFees",
    "shippingCost",
    "proofType",
    "proofDate",
    "proofAmount",
    "proofNotes",
    "noReceiptReason",
    "proofImageDataUrl",
    "proofImageName",
    "proofFileName",
    "proofFolderLocation",
    "proofStoredExternally",
    "researchQuery",
    "researchedLowPrice",
    "researchedMidPrice",
    "researchedHighPrice",
    "chosenListingPrice",
    "priceResearchNotes",
    "priceResearchUpdatedAt",
    "language",
    "listingLanguage",
    "listingTitle",
    "ebay",
    "brand",
    "model",
    "sizeSpecs",
    "measurements",
    "colour",
    "productDescriptionText",
    "compatibilityInfo",
    "keyFeatures",
    "conditionGrade",
    "conditionText",
    "conditionNotes",
    "defectDisclosure",
    "descriptionText",
    "htmlDescription",
    "generatedPlainDescription",
    "generatedHtmlDescription",
    "includedItems",
    "includedAccessories",
    "defectsNotes",
    "testedStatus",
    "shippingNotes",
    "photoChecklist",
    "priceResearchLow",
    "priceResearchMid",
    "priceResearchHigh",
    "researchBrand",
    "researchModel",
    "researchReference",
    "researchYear",
    "researchEAN",
    "researchSerial",
    "researchNotes",
    "suggestedListingPrice",
    "minimumAcceptPrice",
    "researchConfidence",
    "notes",
  ];

  assert.equal(defaultItem, emptyItem);
  assert.deepEqual(Object.keys(emptyItem), expectedKeys);
  assert.deepEqual(emptyItem.ebay, { conditionText: "" });
  assert.equal(emptyItem.purchaseDate, CURRENT_DATE);
  assert.equal(emptyItem.proofDate, CURRENT_DATE);
  assert.equal(emptyItem.classification, DEFAULT_CLASSIFICATION);
  assert.equal(emptyItem.sellerClassification, "private");
  assert.equal(emptyItem.ebayFeeMode, DEFAULT_EBAY_FEE_MODE);
  assert.equal(emptyItem.language, DEFAULT_LANGUAGE);
  assert.equal(emptyItem.listingLanguage, DEFAULT_LISTING_LANGUAGE);
});

test("seller classification defaults and labels remain stable", () => {
  assert.deepEqual(sellerClassificationOptions, [
    ["private", "Private Sale"],
    ["pre_registration", "Pre-Registration Stock"],
    ["business", "Business Stock"],
    ["excluded", "Excluded"],
  ]);
  assert.equal(sellerClassificationLabel("private"), "Private Sale");
  assert.equal(sellerClassificationLabel("pre_registration"), "Pre-Registration Stock");
  assert.equal(sellerClassificationLabel("business"), "Business Stock");
  assert.equal(sellerClassificationLabel("excluded"), "Excluded");
  assert.equal(sellerClassificationLabel("bad"), "Private Sale");
});

test("personal_collection status normalizes and displays correctly", () => {
  assert.equal(statusOptions.includes("personal_collection"), false);
  assert.equal(statusLabel("personal_collection"), "Personal Collection");

  const item = normalizeSchemaItem({ name: "Archive item", status: "personal_collection" });
  assert.equal(item.status, "personal_collection");
  assert.equal(itemStatusValue(item), "personal_collection");
  assert.equal(itemStatus(item), "Personal Collection");

  const legacyItem = normalizeSchemaItem({ name: "Legacy archive item", status: "Personal Collection" });
  assert.equal(legacyItem.status, "personal_collection");
});

test("visible sales statuses are simplified while legacy statuses normalize safely", () => {
  assert.deepEqual(statusOptions, ["Draft", "Listed", "Sold", "Complete", "Returned"]);

  for (const legacyStatus of ["Sourced", "Ready to List", "Paid", "Ready to Pack", "Packed", "Shipped", "Completed", "Refunded", "Written Off"]) {
    assert.equal(statusOptions.includes(legacyStatus), false);
  }

  assert.equal(normalizeSchemaItem({ status: "Sourced" }).status, "Draft");
  assert.equal(normalizeSchemaItem({ status: "Ready to List" }).status, "Draft");
  assert.equal(normalizeSchemaItem({ status: "Paid" }).status, "Sold");
  assert.equal(normalizeSchemaItem({ status: "Ready to Pack" }).status, "Sold");
  assert.equal(normalizeSchemaItem({ status: "Packed" }).status, "Sold");
  assert.equal(normalizeSchemaItem({ status: "Shipped" }).status, "Sold");
  assert.equal(normalizeSchemaItem({ status: "Completed" }).status, "Complete");
  assert.equal(normalizeSchemaItem({ status: "Refunded" }).status, "Returned");
  assert.equal(normalizeSchemaItem({ status: "Written Off" }).status, "Written Off");
  assert.equal(isSoldStatus({ status: "Completed" }), true);
});

test("listing readiness remains derived independently from lifecycle status", () => {
  const listingReadyFields = {
    language: "en",
    listingLanguage: "English",
    ebayTitle: "Sony CD Player Tested Working",
    chosenListingPrice: "39.99",
    productDescriptionText: "Portable compact disc player.",
    ebay: { conditionText: "Used and tested working." },
    shippingNotes: "Tracked shipping.",
  };

  assert.equal(listingReadiness({ ...listingReadyFields, status: "Draft" }), "Ready");
  assert.equal(listingReadiness({ ...listingReadyFields, status: "Listed" }), "Ready");
});

test("legacy status normalization is backup-compatible and does not mutate source items", () => {
  const sourceItems = [
    { id: "sourced", status: "Sourced" },
    { id: "shipped", status: "Shipped" },
    { id: "completed", status: "Completed" },
  ];
  const snapshot = structuredClone(sourceItems);
  const restored = normalizeRootAppData({ items: sourceItems }).items;

  assert.deepEqual(restored.map((item) => item.status), ["Draft", "Sold", "Complete"]);
  assert.deepEqual(sourceItems, snapshot);
});

test("personal_collection items are excluded from active stock helpers", () => {
  assert.equal(isActiveStockItem({ status: "Draft" }), true);
  assert.equal(isActiveStockItem({ status: "personal_collection" }), false);
  assert.equal(isActiveStockItem(normalizeSchemaItem({ status: "Personal Collection" })), false);
});

test("schema normalization migrates legacy conditionText into ebay.conditionText", () => {
  const item = normalizeSchemaItem({
    conditionText: "Legacy condition description",
  });

  assert.equal(item.ebay.conditionText, "Legacy condition description");
});

test("schema normalization migrates missing sellerClassification to private", () => {
  assert.equal(normalizeSchemaItem({ name: "Legacy item" }).sellerClassification, "private");
  assert.equal(normalizeSchemaItem({ name: "Business item", sellerClassification: "business" }).sellerClassification, "business");
  assert.equal(normalizeSchemaItem({ name: "Invalid item", sellerClassification: "unknown" }).sellerClassification, "private");
});

test("business inclusion follows seller classification", () => {
  assert.equal(isBusinessRelevant({ sellerClassification: "private" }), false);
  assert.equal(isBusinessRelevant({ sellerClassification: "excluded" }), false);
  assert.equal(isBusinessRelevant({ sellerClassification: "pre_registration" }), true);
  assert.equal(isBusinessRelevant({ sellerClassification: "business" }), true);
  assert.equal(isBusinessRelevant({}), false);
});

test("item tax readiness marks private and excluded items not applicable", () => {
  assert.deepEqual(getItemTaxReadiness({ id: "private-1", sellerClassification: "private" }, [], [], []), {
    status: "not_applicable",
    issues: [],
    purchaseRecordPresent: false,
    evidencePresent: false,
    eigenbelegRequired: true,
    eigenbelegPresent: false,
  });
  assert.equal(getItemTaxReadiness({ id: "excluded-1", sellerClassification: "excluded" }, [], [], []).status, "not_applicable");
});

test("item tax readiness detects ready business records", () => {
  const item = normalizeSchemaItem({
    id: "item-1",
    sellerClassification: "business",
    hasReceipt: "Yes",
    proofType: "Shop receipt",
    receiptType: "Shop receipt",
  });
  const readiness = getItemTaxReadiness(
    item,
    [{ itemId: "item-1", grossPurchasePrice: "12" }],
    [{ itemId: "item-1", evidenceStatus: "Available" }],
    [],
  );

  assert.deepEqual(readiness, {
    status: "ready",
    issues: [],
    purchaseRecordPresent: true,
    evidencePresent: true,
    eigenbelegRequired: false,
    eigenbelegPresent: false,
  });
});

test("item tax readiness detects incomplete and eigenbeleg states", () => {
  const incomplete = getItemTaxReadiness(
    { id: "item-1", sellerClassification: "business", hasReceipt: "Yes", proofType: "Shop receipt", receiptType: "Shop receipt" },
    [],
    [{ itemId: "item-1", evidenceStatus: "Missing" }],
    [],
  );
  assert.equal(incomplete.status, "incomplete");
  assert.deepEqual(incomplete.issues, ["purchase_record_missing", "evidence_missing"]);

  const needsEigenbeleg = getItemTaxReadiness(
    { id: "item-2", sellerClassification: "pre_registration", hasReceipt: "No", proofType: "Eigenbeleg", receiptType: "Eigenbeleg needed" },
    [{ itemId: "item-2", grossPurchasePrice: "20" }],
    [{ itemId: "item-2", evidenceStatus: "Available" }],
    [],
  );
  assert.equal(itemRequiresEigenbeleg({ hasReceipt: "No" }), true);
  assert.equal(needsEigenbeleg.status, "needs_eigenbeleg");
  assert.deepEqual(needsEigenbeleg.issues, ["eigenbeleg_missing"]);

  const readyWithEigenbeleg = getItemTaxReadiness(
    { id: "item-2", sellerClassification: "pre_registration", hasReceipt: "No", proofType: "Eigenbeleg", receiptType: "Eigenbeleg needed" },
    [{ itemId: "item-2", grossPurchasePrice: "20" }],
    [{ itemId: "item-2", evidenceStatus: "Available" }],
    [{ itemId: "item-2", purchaseRecordId: "purchase-2", reasonNoReceipt: "No receipt", amount: "20", status: "Generated" }],
  );
  assert.equal(readyWithEigenbeleg.status, "ready");
  assert.equal(readyWithEigenbeleg.eigenbelegPresent, true);
});

test("compliance summary counts item readiness states", () => {
  const items = [
    { id: "ready", sellerClassification: "business", hasReceipt: "Yes", proofType: "Shop receipt", receiptType: "Shop receipt" },
    { id: "incomplete", sellerClassification: "business", hasReceipt: "Yes", proofType: "Shop receipt", receiptType: "Shop receipt" },
    { id: "needs-eigenbeleg", sellerClassification: "pre_registration", hasReceipt: "No", proofType: "Eigenbeleg", receiptType: "Eigenbeleg needed" },
    { id: "not-applicable", sellerClassification: "private" },
  ];
  const summary = getComplianceSummary(
    items,
    [
      { itemId: "ready", grossPurchasePrice: "12" },
      { itemId: "needs-eigenbeleg", grossPurchasePrice: "20" },
    ],
    [
      { itemId: "ready", evidenceStatus: "Available" },
      { itemId: "needs-eigenbeleg", evidenceStatus: "Available" },
    ],
    [],
  );

  assert.deepEqual(summary, {
    ready: 1,
    incomplete: 1,
    needsEigenbeleg: 1,
    notApplicable: 1,
  });
});

test("draft Eigenbeleg generation uses item data when no purchase record exists", () => {
  const draft = createDraftEigenbelegForItem({
    id: "item-1",
    name: "Vintage camera",
    sellerClassification: "business",
    sourceType: "Flea market",
    sourceName: "Sunday market",
    sourceLocation: "Berlin",
    purchaseDate: "2026-06-10",
    purchasePrice: "25",
    paymentMethod: "Cash",
    hasReceipt: "No",
    proofType: "Eigenbeleg",
    receiptType: "Eigenbeleg needed",
  }, [], []);

  assert.equal(draft.itemId, "item-1");
  assert.equal(draft.purchaseRecordId, "");
  assert.equal(draft.purchaseDate, "2026-06-10");
  assert.equal(draft.amount, "25");
  assert.equal(draft.paymentMethod, "Cash");
  assert.equal(draft.reasonNoReceipt, "Purchased from a private seller. No receipt was available.");
  assert.equal(draft.status, "draft");
  assert.match(draft.generatedText, /Vintage camera/);
  assert.match(draft.generatedText, /Sunday market/);
  assert.match(draft.generatedText, /Berlin/);
  assert.match(draft.generatedText, /Private seller/);
});

test("draft Eigenbeleg generation links purchase and evidence records", () => {
  const draft = createDraftEigenbelegForItem(
    { id: "item-1", name: "Vintage camera", sellerClassification: "business", purchaseDate: "2026-06-10", purchasePrice: "25" },
    [{
      id: "purchase-1",
      itemId: "item-1",
      sourceSessionId: "session-1",
      purchaseDate: "2026-06-05",
      allocatedPurchaseCost: "22",
      grossPurchasePrice: "24",
      currency: "EUR",
      paymentMethod: "Cash",
      sellerType: "Private seller",
      sourceName: "Seller A",
      sourceLocation: "Munich",
    }],
    [{ id: "evidence-1", itemId: "item-1", evidenceType: "Seller message", evidenceStatus: "Available", title: "Chat screenshot" }],
  );

  assert.equal(draft.itemId, "item-1");
  assert.equal(draft.purchaseRecordId, "purchase-1");
  assert.equal(draft.sourceSessionId, "session-1");
  assert.equal(draft.purchaseDate, "2026-06-05");
  assert.equal(draft.amount, "22");
  assert.equal(draft.currency, "EUR");
  assert.deepEqual(draft.evidenceIds, ["evidence-1"]);
  assert.equal(draft.sellerDescription, "Private seller - Seller A");
  assert.match(draft.acquisitionDescription, /Vintage camera/);
  assert.match(draft.acquisitionDescription, /Munich/);
  assert.match(draft.generatedText, /Seller message: Chat screenshot/);
});

test("compliance readiness detects generated draft Eigenbeleg", () => {
  const item = {
    id: "item-1",
    name: "Vintage camera",
    sellerClassification: "business",
    hasReceipt: "No",
    proofType: "Eigenbeleg",
    receiptType: "Eigenbeleg needed",
  };
  const purchaseRecords = [{ id: "purchase-1", itemId: "item-1", grossPurchasePrice: "20" }];
  const evidenceRecords = [{ id: "evidence-1", itemId: "item-1", evidenceStatus: "Available" }];
  const draft = createDraftEigenbelegForItem(item, purchaseRecords, evidenceRecords);
  const readiness = getItemTaxReadiness(item, purchaseRecords, evidenceRecords, [draft]);

  assert.equal(readiness.status, "ready");
  assert.equal(readiness.eigenbelegPresent, true);
});

test("tax compliance schema defaults remain stable", () => {
  assert.equal(defaultPurchaseRecord, emptyPurchaseRecord);
  assert.equal(defaultEvidenceRecord, emptyEvidenceRecord);
  assert.equal(defaultEigenbeleg, emptyEigenbeleg);

  assert.deepEqual(Object.keys(emptyPurchaseRecord), [
    "id",
    "itemId",
    "sourceSessionId",
    "purchaseDate",
    "purchaseType",
    "sellerName",
    "sellerType",
    "sourceName",
    "sourceLocation",
    "sourcePlatform",
    "grossPurchasePrice",
    "allocatedPurchaseCost",
    "currency",
    "paymentMethod",
    "receiptStatus",
    "proofStatus",
    "evidenceIds",
    "notes",
    "migratedFromLegacyItem",
    "createdAt",
    "updatedAt",
  ]);
  assert.deepEqual(Object.keys(emptyEvidenceRecord), [
    "id",
    "itemId",
    "purchaseRecordId",
    "purchaseTransactionId",
    "sourceSessionId",
    "expenseId",
    "ebayTransactionId",
    "evidenceType",
    "evidenceStatus",
    "title",
    "documentNumber",
    "documentDate",
    "issuer",
    "amount",
    "currency",
    "storageType",
    "fileName",
    "mimeType",
    "fileSize",
    "indexedDbBlobKey",
    "externalPath",
    "externalUrl",
    "notes",
    "migratedFromLegacyItem",
    "createdAt",
    "updatedAt",
  ]);
  assert.deepEqual(Object.keys(emptyEigenbeleg), [
    "id",
    "itemId",
    "purchaseRecordId",
    "sourceSessionId",
    "language",
    "generationType",
    "sellerDescription",
    "acquisitionDescription",
    "reasonNoReceipt",
    "purchaseDate",
    "amount",
    "currency",
    "paymentMethod",
    "evidenceIds",
    "generatedText",
    "generatedHtml",
    "pdfEvidenceId",
    "status",
    "finalizedAt",
    "migratedFromLegacyItem",
    "createdAt",
    "updatedAt",
  ]);
});

test("tax compliance schema normalization keeps safe defaults and arrays", () => {
  assert.deepEqual(normalizePurchaseRecord({ itemId: "item-1", grossPurchasePrice: "12", evidenceIds: [" proof-1 ", "", null] }), {
    ...emptyPurchaseRecord,
    itemId: "item-1",
    grossPurchasePrice: "12",
    allocatedPurchaseCost: "12",
    evidenceIds: ["proof-1"],
  });

  assert.deepEqual(normalizeEvidenceRecord({ itemId: "item-1", storageType: "bad", evidenceType: "bad", evidenceStatus: "bad" }), {
    ...emptyEvidenceRecord,
    itemId: "item-1",
  });

  assert.deepEqual(normalizeEigenbeleg({ itemId: "item-1", purchaseRecordId: "purchase-1", language: "English", amount: "12", evidenceIds: ["evidence-1"] }), {
    ...emptyEigenbeleg,
    itemId: "item-1",
    purchaseRecordId: "purchase-1",
    language: "en",
    amount: "12",
    evidenceIds: ["evidence-1"],
  });
});

test("tax compliance validation helpers report required fields", () => {
  assert.deepEqual(validatePurchaseRecord(emptyPurchaseRecord), [
    "itemId is required",
    "grossPurchasePrice or allocatedPurchaseCost is required",
  ]);
  assert.deepEqual(validateEvidenceRecord({ ...emptyEvidenceRecord, itemId: "item-1", storageType: "indexeddb" }), [
    "indexedDbBlobKey is required for indexeddb evidence",
  ]);
  assert.deepEqual(validateEigenbeleg(emptyEigenbeleg), [
    "itemId is required",
    "purchaseRecordId is required",
    "reasonNoReceipt is required",
    "amount is required",
  ]);

  assert.equal(isValidPurchaseRecord({ itemId: "item-1", grossPurchasePrice: "12" }), true);
  assert.equal(isValidEvidenceRecord({ itemId: "item-1" }), true);
  assert.equal(isValidEigenbeleg({ itemId: "item-1", purchaseRecordId: "purchase-1", reasonNoReceipt: "No receipt", amount: "12" }), true);
});

test("legacy item tax migration scaffolding creates item-linked records without persistence", () => {
  const legacyItem = normalizeSchemaItem({
    id: "item-1",
    name: "Vintage camera",
    sourceType: "Flea market",
    sourceName: "Sunday market",
    sourceLocation: "Berlin",
    purchaseDate: "2026-06-01",
    purchasePrice: "18",
    paymentMethod: "Cash",
    hasReceipt: "No",
    proofType: "Eigenbeleg",
    proofFileName: "camera-proof.txt",
    proofFolderLocation: "Receipts/2026",
    proofStoredExternally: "Yes",
    noReceiptReason: "Private seller did not issue receipt",
  });

  const purchaseRecord = purchaseRecordFromLegacyItem(legacyItem, { id: "purchase-1" });
  const evidenceRecord = evidenceRecordFromLegacyItem(legacyItem, { id: "evidence-1", purchaseRecordId: purchaseRecord.id });
  const eigenbeleg = eigenbelegFromLegacyItem(legacyItem, purchaseRecord, { id: "eigenbeleg-1" });

  assert.equal(purchaseRecord.itemId, "item-1");
  assert.equal(purchaseRecord.receiptStatus, "Eigenbeleg needed");
  assert.equal(purchaseRecord.proofStatus, "External proof recorded");
  assert.equal(purchaseRecord.allocatedPurchaseCost, "18");
  assert.equal(purchaseRecord.migratedFromLegacyItem, true);

  assert.equal(evidenceRecord.itemId, "item-1");
  assert.equal(evidenceRecord.purchaseRecordId, "purchase-1");
  assert.equal(evidenceRecord.evidenceType, "Eigenbeleg");
  assert.equal(evidenceRecord.storageType, "external_path");
  assert.equal(evidenceRecord.externalPath, "Receipts/2026");
  assert.equal(evidenceRecord.migratedFromLegacyItem, true);

  assert.equal(eigenbeleg.itemId, "item-1");
  assert.equal(eigenbeleg.purchaseRecordId, "purchase-1");
  assert.equal(eigenbeleg.reasonNoReceipt, "Private seller did not issue receipt");
  assert.equal(eigenbeleg.amount, "18");
  assert.equal(eigenbeleg.status, "Draft");

  const scaffold = scaffoldTaxComplianceRecordsFromItems([legacyItem]);
  assert.equal(scaffold.purchaseRecords.length, 1);
  assert.equal(scaffold.evidenceRecords.length, 1);
  assert.equal(scaffold.eigenbelege.length, 1);
  assert.equal(scaffold.purchaseRecords[0].itemId, "item-1");
});

test("legacy ebayFees are preserved as legacy platform fees during normalization", () => {
  const item = normalizeItem({
    name: "Legacy fee item",
    status: "Sold",
    salePrice: "59",
    purchasePrice: "22",
    ebayFees: "7.50",
  });

  assert.equal(item.ebayFeeMode, "Legacy");
  assert.equal(platformFees(item), 7.5);
});

test("legacy-only salePrice migrates to canonical finalSalePrice", () => {
  const item = normalizeSchemaItem({ id: "legacy-sale", salePrice: "19.50" });
  assert.equal(item.salePrice, "19.50");
  assert.equal(item.finalSalePrice, "19.50");
  assert.equal(finalSaleValue(item), 19.5);
});

test("canonical-only and numerically equal sale values remain stable", () => {
  const canonicalOnly = normalizeSchemaItem({ id: "canonical-sale", finalSalePrice: "20.00" });
  const equalValues = normalizeSchemaItem({ id: "equal-sale", salePrice: "20", finalSalePrice: "20.00" });

  assert.equal(canonicalOnly.salePrice, "");
  assert.equal(canonicalOnly.finalSalePrice, "20.00");
  assert.equal(equalValues.salePrice, "20");
  assert.equal(equalValues.finalSalePrice, "20.00");
});

test("conflicting sale values are preserved without overwriting canonical data", () => {
  const item = normalizeSchemaItem({ id: "conflicting-sale", salePrice: "20", finalSalePrice: "25" });
  assert.equal(item.salePrice, "20");
  assert.equal(item.finalSalePrice, "25");
  assert.equal(finalSaleValue(item), 25);
});

test("legacy sale migration is idempotent", () => {
  const once = migrateLegacySalePrice({ id: "idempotent-sale", salePrice: "30" });
  const twice = migrateLegacySalePrice(once);
  assert.deepEqual(twice, once);
});

test("old backup salePrice values normalize into finalSalePrice", () => {
  const restored = normalizeRootAppData({
    version: 1,
    items: [{ id: "old-backup-sale", salePrice: "42" }],
    expenses: [],
  });
  assert.equal(restored.items[0].salePrice, "42");
  assert.equal(restored.items[0].finalSalePrice, "42");
});

test("active sale writers and readers use only finalSalePrice", () => {
  const appSource = readFileSync(new URL("../src/App.jsx", import.meta.url), "utf8");
  const tableSource = readFileSync(new URL("../src/components/inventory/InventoryTable.jsx", import.meta.url), "utf8");
  const logicSource = readFileSync(new URL("../src/resellitLogic.js", import.meta.url), "utf8");

  assert.doesNotMatch(appSource, /value=\{(?:form|salesEditItem)\.finalSalePrice \|\| (?:form|salesEditItem)\.salePrice/);
  assert.doesNotMatch(appSource, /salePrice: e\.target\.value/);
  assert.doesNotMatch(tableSource, /item\.salePrice/);
  assert.match(logicSource, /return number\(item\.finalSalePrice\);/);
  assert.doesNotMatch(logicSource, /finalSalePrice \|\| item\.salePrice/);
});

test("saleDate alone does not make an item sold", () => {
  assert.equal(isSoldStatus({ status: "Draft", saleDate: "2026-05-18" }), false);
  assert.equal(isSoldStatus({ status: "Draft", finalSalePrice: "12" }), true);
  assert.equal(isSoldStatus({ status: "Sold", saleDate: "2026-05-18" }), true);
});

test("sold-only performance excludes unsold inventory from profit", () => {
  const summary = summarizeSoldPerformance([
    { name: "Unsold stock", status: "Draft", purchasePrice: "100" },
    { name: "Sold stock", status: "Sold", finalSalePrice: "30", purchasePrice: "10" },
  ]);

  assert.equal(summary.sold, 1);
  assert.equal(summary.salesTotal, 30);
  assert.equal(summary.profit, 20);
});

test("partial JSON backup payloads are rejected", () => {
  assert.equal(isFullBackupPayload({ type: "RESELLERIT_BACKUP", items: [], expenses: [] }), true);
  assert.equal(isFullBackupPayload({ type: "RESELLERIT_BACKUP", items: [], expenses: [], purchaseRecords: [] }), true);
  assert.equal(isFullBackupPayload({ type: "RESELLERIT_BACKUP", items: [], expenses: [], purchaseRecords: [], evidenceRecords: [] }), true);
  assert.equal(isFullBackupPayload({ type: "RESELLERIT_BACKUP", items: [], expenses: [], purchaseRecords: [], evidenceRecords: [], eigenbelege: [] }), true);
  assert.equal(isFullBackupPayload({ type: "RESELLERIT_BACKUP", items: [] }), false);
  assert.equal(isFullBackupPayload({ type: "RESELLERIT_BACKUP", expenses: [] }), false);
  assert.equal(isFullBackupPayload({ type: "OTHER_BACKUP", items: [], expenses: [] }), false);
});

test("root app data normalization accepts old backups without purchaseRecords", () => {
  const data = normalizeRootAppData({
    type: "RESELLERIT_BACKUP",
    version: 1,
    items: [{ name: "Legacy item" }],
    expenses: [{ description: "Tape", amount: "3" }],
  });

  assert.equal(data.version, 1);
  assert.equal(data.items.length, 1);
  assert.equal(data.items[0].name, "Legacy item");
  assert.deepEqual(data.expenses, [normalizeExpense({ description: "Tape", amount: "3" })]);
  assert.deepEqual(data.purchaseRecords, []);
  assert.deepEqual(data.evidenceRecords, []);
  assert.deepEqual(data.eigenbelege, []);
});

test("root app data normalization preserves new backup purchaseRecords", () => {
  const data = normalizeRootAppData({
    type: "RESELLERIT_BACKUP",
    version: 2,
    items: [{ id: "item-1", name: "Item" }],
    expenses: [],
    purchaseRecords: [{ itemId: "item-1", grossPurchasePrice: "12", receiptStatus: "Receipt available" }],
  });

  assert.equal(data.version, 2);
  assert.equal(data.purchaseRecords.length, 1);
  assert.equal(data.purchaseRecords[0].itemId, "item-1");
  assert.equal(data.purchaseRecords[0].grossPurchasePrice, "12");
  assert.equal(data.purchaseRecords[0].allocatedPurchaseCost, "12");
  assert.equal(data.purchaseRecords[0].receiptStatus, "Receipt available");
});

test("root app data normalization preserves new backup evidenceRecords", () => {
  const data = normalizeRootAppData({
    type: "RESELLERIT_BACKUP",
    version: 2,
    items: [{ id: "item-1", name: "Item" }],
    expenses: [],
    purchaseRecords: [],
    evidenceRecords: [{ itemId: "item-1", evidenceType: "Invoice", evidenceStatus: "Available", storageType: "metadata_only", title: "Invoice 1" }],
  });

  assert.equal(data.version, 2);
  assert.equal(data.evidenceRecords.length, 1);
  assert.equal(data.evidenceRecords[0].itemId, "item-1");
  assert.equal(data.evidenceRecords[0].evidenceType, "Invoice");
  assert.equal(data.evidenceRecords[0].evidenceStatus, "Available");
  assert.equal(data.evidenceRecords[0].storageType, "metadata_only");
  assert.equal(data.evidenceRecords[0].title, "Invoice 1");
});

test("root app data normalization preserves new backup eigenbelege", () => {
  const data = normalizeRootAppData({
    type: "RESELLERIT_BACKUP",
    version: 2,
    items: [{ id: "item-1", name: "Item" }],
    expenses: [],
    purchaseRecords: [],
    evidenceRecords: [],
    eigenbelege: [{ itemId: "item-1", purchaseRecordId: "purchase-1", reasonNoReceipt: "No receipt", amount: "12", status: "Generated" }],
  });

  assert.equal(data.version, 2);
  assert.equal(data.eigenbelege.length, 1);
  assert.equal(data.eigenbelege[0].itemId, "item-1");
  assert.equal(data.eigenbelege[0].purchaseRecordId, "purchase-1");
  assert.equal(data.eigenbelege[0].reasonNoReceipt, "No receipt");
  assert.equal(data.eigenbelege[0].amount, "12");
  assert.equal(data.eigenbelege[0].status, "Generated");
});

test("missing purchaseRecords initialize to an empty collection", () => {
  assert.deepEqual(normalizeRootAppData({ items: [], expenses: [] }).purchaseRecords, []);
  assert.deepEqual(normalizeRootAppData({ items: [], expenses: [], purchaseRecords: "bad" }).purchaseRecords, []);
});

test("missing evidenceRecords initialize to an empty collection", () => {
  assert.deepEqual(normalizeRootAppData({ items: [], expenses: [] }).evidenceRecords, []);
  assert.deepEqual(normalizeRootAppData({ items: [], expenses: [], evidenceRecords: "bad" }).evidenceRecords, []);
});

test("missing eigenbelege initialize to an empty collection", () => {
  assert.deepEqual(normalizeRootAppData({ items: [], expenses: [] }).eigenbelege, []);
  assert.deepEqual(normalizeRootAppData({ items: [], expenses: [], eigenbelege: "bad" }).eigenbelege, []);
});

test("persistence failure guards preserve form/editor state before reset behavior", () => {
  const source = readFileSync(new URL("../src/App.jsx", import.meta.url), "utf8");

  assert.match(source, /if \(!persist\(next\)\) return;\s*closeItemEditorUnconditionally\(\);/s);
  assert.match(source, /if \(!persist\(\[createdItem,\.\.\.items\]\)\) return false;[\s\S]*?setQuickAddItem\(/);
  assert.match(source, /if \(!persistExpenses\(nextExpenses\)\) return;\s*setExpenseForm\(emptyExpense\);\s*setEditingExpenseId\(null\);/s);
  assert.match(source, /function persistExpenses\(nextExpenses\) {\s*return persistAll\(items, nextExpenses\);\s*}/s);
});

test("App persistence shape includes purchaseRecords without automatic scaffolding", () => {
  const source = readFileSync(new URL("../src/App.jsx", import.meta.url), "utf8");

  assert.match(source, /const \[purchaseRecords, setPurchaseRecords\] = useState\(initialAppLoad\.data\.purchaseRecords\);/);
  assert.match(source, /purchaseRecords: normalizedPurchaseRecords/);
  assert.match(source, /purchaseRecords: normalizePurchaseRecords\(purchaseRecords\)/);
  assert.match(source, /const nextPurchaseRecords = normalizedData\.purchaseRecords;/);
  assert.doesNotMatch(source, /scaffoldTaxComplianceRecordsFromItems\(/);
});

test("App persistence shape includes evidenceRecords without automatic evidence migration", () => {
  const source = readFileSync(new URL("../src/App.jsx", import.meta.url), "utf8");

  assert.match(source, /const \[evidenceRecords, setEvidenceRecords\] = useState\(initialAppLoad\.data\.evidenceRecords\);/);
  assert.match(source, /evidenceRecords: normalizedEvidenceRecords/);
  assert.match(source, /evidenceRecords: normalizeEvidenceRecords\(evidenceRecords\)/);
  assert.match(source, /const nextEvidenceRecords = normalizedData\.evidenceRecords;/);
  assert.doesNotMatch(source, /evidenceRecordFromLegacyItem\(/);
});

test("App persistence shape includes eigenbelege without automatic Eigenbeleg migration", () => {
  const source = readFileSync(new URL("../src/App.jsx", import.meta.url), "utf8");

  assert.match(source, /const \[eigenbelege, setEigenbelege\] = useState\(initialAppLoad\.data\.eigenbelege\);/);
  assert.match(source, /eigenbelege: normalizedEigenbelege/);
  assert.match(source, /eigenbelege: normalizeEigenbelege\(eigenbelege\)/);
  assert.match(source, /const nextEigenbelege = normalizedData\.eigenbelege;/);
  assert.doesNotMatch(source, /eigenbelegFromLegacyItem\(/);
});

test("App draft Eigenbeleg action updates existing drafts without overwriting finalized records", () => {
  const source = readFileSync(new URL("../src/App.jsx", import.meta.url), "utf8");

  assert.match(source, /function generateDraftEigenbeleg\(itemId\) {/);
  assert.match(source, /createDraftEigenbelegForItem\(item, purchaseRecords, evidenceRecords\)/);
  assert.match(source, /const existingDraft = eigenbelege\.find\(\(entry\) => entry\.itemId === itemId && \["draft", "Draft"\]\.includes\(entry\.status\)\);/);
  assert.match(source, /const persistedDraft = existingDraft \? { \.\.\.draft, id: existingDraft\.id, createdAt: existingDraft\.createdAt \|\| draft\.createdAt } : draft;/);
  assert.match(source, /eigenbelege\.map\(\(entry\) => \(entry\.id === existingDraft\.id \? persistedDraft : entry\)\)/);
  assert.match(source, /: \[persistedDraft, \.\.\.eigenbelege\];/);
});

test("App exposes draft Eigenbeleg preview, editing, saving, and regeneration only for drafts", () => {
  const source = readFileSync(new URL("../src/App.jsx", import.meta.url), "utf8");

  assert.match(source, /const \[draftEigenbelegForm, setDraftEigenbelegForm\] = useState/);
  assert.match(source, /const currentDraftEigenbeleg = eigenbelege\.find\(\(entry\) => entry\.itemId === form\.id && \["draft", "Draft"\]\.includes\(entry\.status\)\) \|\| null;/);
  assert.match(source, /const draftEigenbelegValues = currentDraftEigenbeleg && draftEigenbelegForm\.id === currentDraftEigenbeleg\.id/);
  assert.match(source, /function regenerateDraftEigenbeleg\(itemId\) {/);
  assert.match(source, /const existingDraft = eigenbelege\.find\(\(entry\) => entry\.itemId === itemId && \["draft", "Draft"\]\.includes\(entry\.status\)\);/);
  assert.match(source, /function saveDraftEigenbeleg\(\) {/);
  assert.match(source, /const existingDraft = eigenbelege\.find\(\(entry\) => entry\.id === currentDraftEigenbeleg\?\.id && \["draft", "Draft"\]\.includes\(entry\.status\)\);/);
  assert.match(source, /Draft status/);
  assert.match(source, /Generated date/);
  assert.match(source, /Linked purchase record/);
  assert.match(source, /Linked item/);
  assert.match(source, /Reason no receipt/);
  assert.match(source, /Seller description/);
  assert.match(source, /Acquisition description/);
  assert.match(source, /Generated text/);
  assert.match(source, /Regenerate Eigenbeleg Draft/);
  assert.match(source, /Save Eigenbeleg Draft/);
  assert.doesNotMatch(source, /Finalize Draft|Generate PDF|PDF button/);
});

test("App item archive and permanent delete controls preserve compliance records except linked drafts", () => {
  const source = readFileSync(new URL("../src/App.jsx", import.meta.url), "utf8");
  const tableSource = readFileSync(new URL("../src/components/inventory/InventoryTable.jsx", import.meta.url), "utf8");

  assert.match(source, /function moveItemToPersonalCollection\(\) {/);
  assert.match(source, /status: "personal_collection"/);
  assert.match(source, /Move to Personal Collection/);
  assert.match(source, /Delete Permanently/);
  assert.match(source, /window\.confirm/);
  assert.match(source, /const nextItems = items\.filter\(\(entry\) => entry\.id !== id\);/);
  assert.match(source, /const nextEigenbelege = eigenbelege\.filter\(\(entry\) => entry\.itemId !== id \|\| !\["draft", "Draft"\]\.includes\(entry\.status\)\);/);
  assert.match(source, /persistAll\(nextItems, expenses, purchaseRecords, evidenceRecords, nextEigenbelege\)/);
  assert.doesNotMatch(source, /purchaseRecords\.filter\(\(.*itemId !== id/s);
  assert.doesNotMatch(source, /evidenceRecords\.filter\(\(.*itemId !== id/s);
  assert.match(source, /!isActiveStockItem\(item\) && !query && inventoryStatus !== "personal_collection"/);
  assert.match(tableSource, /statusLabel\(status\)/);
});

test("Stock Control active issue filters keep readiness separate from lifecycle status", () => {
  const ready = normalizeSchemaItem({
    ...emptyItem,
    id: "ready-item",
    name: "Bereiter Artikel",
    classification: "Business Stock / Resale Inventory",
    purchasePrice: "10",
    hasReceipt: "Yes",
    ebayTitle: "Bereiter Artikel",
    chosenListingPrice: "35",
    productDescriptionText: "Beschreibung des Artikels",
    ebay: { conditionText: "Gebrauchter Zustand" },
    shippingNotes: "Versand mit DHL",
  });
  const noPurchase = { ...ready, purchasePrice: "" };
  const noProof = { ...ready, hasReceipt: "No", proofType: "", receiptType: "", proofNotes: "" };
  const noListing = { ...ready, ebayTitle: "", listingTitle: "", ebay: { conditionText: "" }, generatedPlainDescription: "", descriptionText: "", generatedHtmlDescription: "", htmlDescription: "" };
  const listingStarted = { ...noListing, ebayTitle: "Started listing" };

  assert.equal(matchesStockIssueFilter(ready, "Ready for Listing"), true);
  assert.equal(matchesStockIssueFilter({ ...ready, status: "Sold" }, "Ready for Listing"), false);
  assert.equal(matchesStockIssueFilter(listingStarted, "Ready for Listing"), false);
  assert.equal(matchesStockIssueFilter(noListing, "Needs Listing Preparation"), true);
  assert.equal(matchesStockIssueFilter(listingStarted, "Needs Listing Preparation"), false);
  assert.equal(matchesStockIssueFilter(noProof, "Missing Proof"), true);
  assert.equal(matchesStockIssueFilter(noPurchase, "Needs Purchase Details"), true);
  assert.equal(stockItemNeedsAttention(ready), false);
  assert.equal(stockItemNeedsAttention(noPurchase), true);
  assert.equal(stockItemNeedsAttention(noProof), true);
  assert.equal(stockItemNeedsAttention(noListing), true);
  assert.equal(stockItemNeedsAttention({ ...ready, classification: DEFAULT_CLASSIFICATION }), true);
});

test("Stock Control queue links use active filters and primary navigation clears query state", () => {
  const source = readFileSync(new URL("../src/App.jsx", import.meta.url), "utf8");
  const tableSource = readFileSync(new URL("../src/components/inventory/InventoryTable.jsx", import.meta.url), "utf8");

  assert.match(source, /function openStockQueue\(section, issueFilter = "All items", status = "All statuses"\)/);
  assert.match(source, /setInventorySearch\(""\);[\s\S]*setInventoryIssueFilter\(issueFilter\);[\s\S]*setInventoryStatus\(status\);[\s\S]*setInventoryCategory\("All categories"\);[\s\S]*setInventoryClassification\("All classifications"\);[\s\S]*setInventoryTimelineMonth\(""\);/);
  assert.match(source, /if \(key === "stock"\) openStockQueue\("all"\)/);
  assert.match(source, /openStockQueue\("readyToList", "Ready for Listing"\)/);
  assert.match(source, /openStockQueue\("needsAttention", "Needs Listing Preparation"\)/);
  assert.match(source, /openStockQueue\("needsAttention", "Missing Proof"\)/);
  assert.match(source, /matchesStockIssueFilter\(item, inventoryIssueFilter\)/);
  assert.match(tableSource, /<option>Ready for Listing<\/option>/);
  assert.match(tableSource, /<option>Needs Listing Preparation<\/option>/);
  assert.match(tableSource, /<option>Needs Purchase Details<\/option>/);
  assert.match(tableSource, /<option>Missing Proof<\/option>/);
  assert.match(tableSource, /<option>Needs Attention<\/option>/);
  assert.match(source, /"Listing started" : "Needs Listing Preparation"/);
});

test("Tools Hub uses tile-driven panels without rendering the generic item list", () => {
  const source = readFileSync(new URL("../src/App.jsx", import.meta.url), "utf8");
  const modalSource = readFileSync(new URL("../src/components/shared/ModalDialog.jsx", import.meta.url), "utf8");

  assert.match(source, /const \[activeToolPanel, setActiveToolPanel\] = useState\(null\);/);
  assert.match(source, /const \[activeToolInfoModal, setActiveToolInfoModal\] = useState\(null\);/);
  assert.match(source, /const toolPanelRef = useRef\(null\);/);
  assert.match(source, /toolPanelRef\.current\?\.scrollIntoView\(\{ behavior: "smooth", block: "start" \}\);/);
  assert.match(source, /setActiveToolInfoModal\("app_info"\)/);
  assert.match(source, /setActiveToolInfoModal\("help"\)/);
  assert.match(source, /setActiveToolInfoModal\("backup_instructions"\)/);
  assert.match(source, /onClick=\{\(\) => setActiveToolPanel\("compliance_center"\)\}/);
  assert.match(source, /aria-expanded=\{activeToolPanel === "compliance_center"\}/);
  assert.match(source, /aria-controls="tools-panel-compliance-center"/);
  assert.match(source, /\{activeToolPanel && \(/);
  assert.match(source, /<section ref=\{toolPanelRef\}/);
  assert.doesNotMatch(source, /activeToolPanel === "app_info"/);
  assert.doesNotMatch(source, /activeToolPanel === "help"/);
  assert.doesNotMatch(source, /activeToolPanel === "backup_instructions"/);
  assert.match(source, /activeToolInfoModal === "app_info"/);
  assert.match(source, /activeToolInfoModal === "help"/);
  assert.match(source, /activeToolInfoModal === "backup_instructions"/);
  assert.match(source, /\["Getting Started",/);
  assert.match(source, /\["Stock Control",/);
  assert.match(source, /\["Sales",/);
  assert.match(source, /\["Finance",/);
  assert.match(source, /\["Tools",/);
  assert.match(source, /\["AI Tools",/);
  assert.match(source, />About Backups<\/h3>/);
  assert.match(source, />Export a Backup<\/h3>/);
  assert.match(source, />Restore a Backup<\/h3>/);
  assert.match(source, />Important Before Restoring<\/h3>/);
  assert.match(source, />Good Backup Practice<\/h3>/);
  assert.match(source, /does not merge them/);
  assert.match(source, /<ModalDialog title="App Info" onClose=\{\(\) => setActiveToolInfoModal\(null\)\}>/);
  assert.match(source, /activeToolPanel === "compliance_center"/);
  assert.match(source, /onClick=\{\(\) => setActiveToolPanel\(null\)\}[^>]*>Close<\/button>/);
  assert.match(source, />Issues & Diagnostics</);
  assert.match(source, />Help & Information</);
  assert.match(source, />Planned</);
  assert.doesNotMatch(source, /setActiveToolPanel\(null\); exportJson\(\)/);
  assert.match(source, /if \(key === "tools"\) \{ setActiveToolPanel\(null\); setActiveToolInfoModal\(null\); \}/);
  assert.match(source, /onClick=\{\(\) => \{ setActiveToolPanel\(null\); openStockQueue\("needsAttention", "Needs Listing Preparation"\); \}\}/);
  assert.match(source, /onClick=\{\(\) => \{ setActiveToolPanel\(null\); openFinanceQueue\("reconciliation"\); \}\}/);
  assert.match(source, /activeTab !== "stock" && activeTab !== "sales" && activeTab !== "finance" && activeTab !== "tools" && filtered\.map/);
  assert.doesNotMatch(source, /setActiveToolPanel\("compliance_center"\)[^>]*disabled/s);
  assert.doesNotMatch(source, /setActiveToolPanel\("compliance_center"\)[^>]*pointer-events-none/s);
  assert.match(modalSource, /role="dialog" aria-modal="true" aria-labelledby=\{titleId\}/);
  assert.match(modalSource, /event\.key === "Escape"/);
  assert.match(modalSource, /event\.key !== "Tab"/);
  assert.match(modalSource, /closeButtonRef\.current\?\.focus\(\)/);
  assert.match(modalSource, /previouslyFocused\.focus\(\)/);
});

test("Finance Hub uses tile-driven panels without rendering finance detail content by default", () => {
  const source = readFileSync(new URL("../src/App.jsx", import.meta.url), "utf8");

  assert.match(source, /const \[activeFinancePanel, setActiveFinancePanel\] = useState\(null\);/);
  assert.match(source, /const financePanelRef = useRef\(null\);/);
  assert.match(source, /financePanelRef\.current\?\.scrollIntoView\(\{ behavior: "smooth", block: "start" \}\);/);
  assert.match(source, /Review monthly performance, expenses, purchase records, imported platform data, and preparation issues\./);
  assert.match(source, /setActiveFinancePanel\("monthly_closing"\)/);
  assert.match(source, /setActiveFinancePanel\("expense_manager"\)/);
  assert.match(source, /setActiveFinancePanel\("ebay_reconciliation"\)/);
  assert.match(source, /setActiveFinancePanel\("tax_records"\)/);
  assert.match(source, /setActiveFinancePanel\("year_end"\)/);
  assert.match(source, />Purchases & Invoices</);
  assert.match(source, />Financial Data Issues</);
  assert.match(source, />eBay Import & Review</);
  assert.match(source, />Year-End & EÜR Estimate</);
  assert.doesNotMatch(source, />Export Monthly JSON</);
  assert.match(source, /onClick=\{exportMonthlyClosingJson\}/);
  assert.match(source, /activeFinancePanel === "monthly_closing"/);
  assert.match(source, /activeFinancePanel === "expense_manager"/);
  assert.match(source, /activeFinancePanel === "ebay_reconciliation"/);
  assert.match(source, /activeFinancePanel === "tax_records"/);
  assert.equal(source.match(/activeTab === "finance" && activeFinancePanel === "tax_records"/g)?.length, 1);
  assert.match(source, /activeFinancePanel === "year_end"/);
  assert.match(source, /onClick=\{\(\) => setActiveFinancePanel\(null\)\}[^>]*>Close<\/button>/);
  assert.match(source, /activeTab !== "stock" && activeTab !== "sales" && activeTab !== "finance" && activeTab !== "tools" && filtered\.map/);
  assert.match(source, /Profit Report/);
  assert.match(source, /Accountant Export/);
  assert.match(source, /Payout Matching/);
  assert.match(source, /<ExpenseManager/);
  assert.doesNotMatch(source, /const financeSections =/);
  assert.doesNotMatch(source, /financeSections\.map/);
});

test("Sales Hub uses tile-driven panels without changing sales data ownership", () => {
  const source = readFileSync(new URL("../src/App.jsx", import.meta.url), "utf8");

  assert.match(source, /const \[activeSalesPanel, setActiveSalesPanel\] = useState\(null\);/);
  assert.match(source, /const salesPanelRef = useRef\(null\);/);
  assert.match(source, /salesPanelRef\.current\?\.scrollIntoView\(\{ behavior: "smooth", block: "start" \}\);/);
  assert.match(source, /Track sold items, profits, returns, refunds, and sales activity\./);
  assert.match(source, /setActiveSalesPanel\("sold_items"\)/);
  assert.match(source, /setActiveSalesPanel\("completed_sales"\)/);
  assert.match(source, /setActiveSalesPanel\("returns_refunds"\)/);
  assert.match(source, /setActiveSalesPanel\("sales_data_gaps"\)/);
  assert.match(source, /setActiveSalesPanel\("profit_review"\)/);
  assert.match(source, /openFinanceQueue\("reconciliation"\)/);
  assert.match(source, /activeSalesPanel && \(/);
  assert.match(source, /<section ref=\{salesPanelRef\}/);
  const salesPanelCloseButton = source.match(/<button\b[^>]*onClick=\{\(\) => \{([^}]*)\}\}[^>]*>Close<\/button>/);
  assert.ok(salesPanelCloseButton, "Sales panel exposes a Close button with a state-reset handler");
  assert.match(salesPanelCloseButton[1], /setActiveSalesPanel\(null\)/);
  assert.match(salesPanelCloseButton[1], /setSalesEditItemId\(null\)/);
  assert.match(source, /salesDataGapQueues\.missingSaleDate/);
  assert.match(source, /salesDataGapQueues\.missingFinalSalePrice/);
  assert.match(source, /salesDataGapQueues\.missingPlatformFees/);
  assert.match(source, /salesDataGapQueues\.missingActualShippingCost/);
  assert.match(source, /salesDataGapQueues\.missingRefundReason/);
  assert.match(source, /salesProfitReviewQueues\.negativeProfit/);
  assert.match(source, /salesProfitReviewQueues\.missingFeeShippingData/);
  assert.match(source, /salesProfitReviewQueues\.highCostOutliers/);
  assert.match(source, /salesWorkflow\.soldItems/);
  assert.match(source, /editItem\(item\)/);
  assert.doesNotMatch(source, /setActiveSalesPanel\("awaiting_shipment"\)/);
  assert.doesNotMatch(source, /setActiveSalesPanel\("shipped_tracking"\)/);
  assert.doesNotMatch(source, /Shipped \/ Tracking/);
  assert.doesNotMatch(source, /missingTracking/);
});

test("Tools Compliance Center uses existing readiness data and opens item editor", () => {
  const source = readFileSync(new URL("../src/App.jsx", import.meta.url), "utf8");

  assert.match(source, /const complianceIssueQueues = useMemo\(\(\) => {/);
  assert.match(source, /readiness\.issues\.includes\("purchase_record_missing"\)/);
  assert.match(source, /readiness\.issues\.includes\("evidence_missing"\)/);
  assert.match(source, /readiness\.issues\.includes\("eigenbeleg_missing"\)/);
  assert.match(source, /\["Ready", complianceSummary\.ready\]/);
  assert.match(source, /\["Incomplete", complianceSummary\.incomplete\]/);
  assert.match(source, /\["Needs Eigenbeleg", complianceSummary\.needsEigenbeleg\]/);
  assert.match(source, /\["Not applicable", complianceSummary\.notApplicable\]/);
  assert.match(source, /\["Missing Purchase Records", complianceIssueQueues\.missingPurchaseRecords\]/);
  assert.match(source, /\["Missing Evidence", complianceIssueQueues\.missingEvidence\]/);
  assert.match(source, /\["Needs Eigenbeleg", complianceIssueQueues\.needsEigenbeleg\]/);
  assert.match(source, /sellerClassificationLabel\(item\.sellerClassification\)/);
  assert.match(source, /onClick=\{\(\) => editItem\(item\)\}[^>]*>Open Item<\/button>/);
});

test("Tools Canonical Field Audit renders current item conflicts and reuses item editing", () => {
  const source = readFileSync(new URL("../src/App.jsx", import.meta.url), "utf8");

  assert.match(source, /import \{ auditCanonicalFieldConflicts \} from "\.\/canonicalFieldAudit\.js";/);
  assert.match(source, /const canonicalFieldAudit = useMemo\(\(\) => auditCanonicalFieldConflicts\(items\), \[items\]\);/);
  assert.match(source, /setActiveToolPanel\("canonical_field_audit"\)/);
  assert.match(source, /activeToolPanel === "canonical_field_audit"/);
  assert.match(source, /Diagnostic only\. No data is changed\./);
  assert.match(source, /pair\.counts\.neitherPopulated/);
  assert.match(source, /pair\.counts\.legacyOnly/);
  assert.match(source, /pair\.counts\.canonicalOnly/);
  assert.match(source, /pair\.counts\.equal/);
  assert.match(source, /pair\.counts\.conflicting/);
  assert.match(source, /Classification Consistency/);
  assert.match(source, /canonicalFieldAudit\.classification\.differentClassification/);
  assert.match(source, /canonicalFieldAudit\.classification\.reviewRequired/);
  assert.match(source, /onClick=\{\(\) => editItem\(auditedItem\)\}/);
  assert.doesNotMatch(source, /canonical_field_audit[\s\S]{0,200}persist\(/);
});

test("seller classification remains accessible in the item editor without stock-sheet clutter", () => {
  const appSource = readFileSync(new URL("../src/App.jsx", import.meta.url), "utf8");
  const tableSource = readFileSync(new URL("../src/components/inventory/InventoryTable.jsx", import.meta.url), "utf8");

  assert.match(appSource, /<Select label="Seller Classification" value=\{form\.sellerClassification \|\| "private"\}/);
  assert.match(appSource, /activeWorkflowSection === "advanced"/);
  assert.match(appSource, /sellerClassificationOptions\.map/);
  assert.doesNotMatch(tableSource, /sellerClassificationLabel\(item\.sellerClassification\)/);
});

test("compliance readiness is exposed as read-only UI", () => {
  const appSource = readFileSync(new URL("../src/App.jsx", import.meta.url), "utf8");
  const tableSource = readFileSync(new URL("../src/components/inventory/InventoryTable.jsx", import.meta.url), "utf8");

  assert.match(appSource, /getComplianceSummary\(items, purchaseRecords, evidenceRecords, eigenbelege\)/);
  assert.match(appSource, /getItemTaxReadiness\(form, purchaseRecords, evidenceRecords, eigenbelege\)/);
  assert.match(appSource, /Compliance Status/);
  assert.match(appSource, /complianceSummary\.needsEigenbeleg/);
  assert.match(appSource, /Generate Eigenbeleg Draft/);
  assert.match(appSource, /form\.id && isBusinessRelevant\(form\) && formTaxReadiness\.eigenbelegRequired/);
  assert.doesNotMatch(tableSource, /complianceReadinessByItemId/);
  assert.doesNotMatch(tableSource, /complianceStatusLabel/);
});

test("Stock Control renders a compact dashboard and permanent simplified stock sheet", () => {
  const appSource = readFileSync(new URL("../src/App.jsx", import.meta.url), "utf8");
  const tableSource = readFileSync(new URL("../src/components/inventory/InventoryTable.jsx", import.meta.url), "utf8");

  assert.match(appSource, /Track purchased stock, current status, sale outcome, and source records\./);
  for (const label of ["Total Items", "In Stock", "Listed", "Sold / Complete", "Stock Cost"]) assert.match(tableSource, new RegExp(label.replace("/", "\\/")));
  for (const action of ["Add Item", "Quick Add", "Issues", "More Filters"]) assert.match(tableSource, new RegExp(`> ${action}<|>${action}<`));
  for (const column of ["Item", "Purchased", "Cost", "Status", "Source", "Proof", "Listed Price", "Sold Price", "Profit", "Action"]) assert.match(tableSource, new RegExp(column));
  assert.match(tableSource, /Stock Register/);
  assert.match(tableSource, /onClick=\{\(\) => onEditItem\(item\)\}/);
  assert.match(tableSource, /onDuplicateItem\(item\)/);
  assert.match(tableSource, /onMoveToPersonalCollection\(item\.id\)/);
  assert.match(tableSource, /onDeleteItem\(item\.id\)/);
  assert.match(tableSource, /onUpdateItemField\(item\.id, "purchasePrice", event\.target\.value\)/);
  assert.match(tableSource, /onUpdateItemField\(item\.id, "finalSalePrice", event\.target\.value\)/);
  assert.doesNotMatch(tableSource, />Seller mode</);
  assert.doesNotMatch(tableSource, />Compliance</);
});

test("Stock Control uses compact persisted column defaults with resizing", () => {
  const appSource = readFileSync(new URL("../src/App.jsx", import.meta.url), "utf8");
  const tableSource = readFileSync(new URL("../src/components/inventory/InventoryTable.jsx", import.meta.url), "utf8");

  for (const [key, width] of Object.entries({ item: 190, date: 92, purchase: 72, status: 102, source: 122, proof: 92, listed: 82, sold: 82, profit: 76, edit: 54 })) {
    assert.match(appSource, new RegExp(`${key}: ${width},`));
  }
  assert.match(appSource, /return \["item", "date", "purchase", "status", "source", "proof", "listed", "sold", "profit", "edit"\];/);
  assert.match(tableSource, /className="table-fixed/);
  assert.match(tableSource, /minWidth: stockTableWidth/);
  assert.match(tableSource, /stockResizeHandle\(key\)/);
  assert.match(tableSource, /onClick=\{onResetStockColumnWidths\}[^>]*>Reset Column Widths<\/button>/);
  assert.match(tableSource, /title=\{item\.name \|\| "Untitled item"\}/);
  assert.match(tableSource, /title=\{item\.sourceName \|\| item\.sourceLocation \|\| ""\}/);
});

test("Stock Control quick filters expose only the simplified lifecycle", () => {
  const appSource = readFileSync(new URL("../src/App.jsx", import.meta.url), "utf8");
  const tableSource = readFileSync(new URL("../src/components/inventory/InventoryTable.jsx", import.meta.url), "utf8");

  assert.match(appSource, /inStock: activeItems\.filter\(\(item\) => !isSoldStatus\(item\)\)\.length/);
  assert.match(appSource, /draft: activeItems\.filter\(\(item\) => itemStatusValue\(item\) === "Draft"\)\.length/);
  for (const status of ["All statuses", "Draft", "Listed", "Sold", "Complete", "Returned", "Personal Collection"]) {
    assert.match(tableSource, new RegExp(status));
  }
  for (const removedStatus of ["In Stock", "Ready to List", "Shipped"]) assert.equal(tableSource.includes(`["${removedStatus}", "${removedStatus}"`), false);
  assert.match(tableSource, /onClick=\{\(\) => onSetInventoryStatus\(status\)\}/);
  assert.doesNotMatch(tableSource, /onClick=\{\(\) => onUpdateItemField\([^)]*status/);
});

test("Item Editor keeps intake statuses separate from Sales Hub completion", () => {
  const source = readFileSync(new URL("../src/App.jsx", import.meta.url), "utf8");

  assert.match(source, /\["Draft", "Listed"\]\.includes\(itemStatusValue\(form\)\)/);
  assert.match(source, /Manage post-sale status in Sales Hub\./);
  assert.match(source, /const salesStatusOptions = \["Sold", "Complete", "Returned"\];/);
  assert.match(source, /updateItemField\(salesEditItem\.id, "status", e\.target\.value\)/);
  assert.doesNotMatch(source, /const salesStatusOptions = \[[^\]]*"Shipped"/);
  assert.match(source, /soldComplete: activeItems\.filter\(\(item\) => \["Sold", "Complete"\]\.includes\(itemStatusValue\(item\)\)\)\.length/);
});

test("Item Editor uses one reachable six-section stock-intake workflow", () => {
  const source = readFileSync(new URL("../src/App.jsx", import.meta.url), "utf8");
  const editorStart = source.indexOf('{(editingId || itemFormOpen) && (');
  const editorEnd = source.indexOf('{DISABLED_LEGACY_UI && !editingId && itemFormOpen', editorStart);
  const visibleEditor = source.slice(editorStart, editorEnd);

  for (const section of [
    '["item", "Item"',
    '["purchase", "Purchase"',
    '["research", "Condition & Testing"',
    '["listing", "eBay Listing"',
    '["proof", "Records & Proof"',
    '["advanced", "Advanced"',
  ]) assert.match(source, new RegExp(section.replace(/[&()[\]]/g, "\\$&")));
  assert.match(source, /useState\("item"\)/);
  assert.match(visibleEditor, /activeWorkflowSection === "research"/);
  assert.doesNotMatch(visibleEditor, /Inventory details/);
  assert.doesNotMatch(visibleEditor, /eBay Listing Help/);
  assert.doesNotMatch(visibleEditor, />Sold<|>Profit</);
  assert.match(visibleEditor, /activeWorkflowSection === "advanced" && <div[\s\S]*?Compliance Status/);
  assert.match(visibleEditor, /activeWorkflowSection === "advanced" && form\.id/);
  assert.doesNotMatch(visibleEditor, /label="(?:Sale date|Final sale price EUR|Platform fees EUR|Actual shipping cost EUR|Tracking number|Refund amount EUR|Return postage cost EUR)"/);
  assert.match(visibleEditor, /onClick=\{\(\) => saveCurrentItem\(\)\}[^>]*>Save Item<\/button>/);
});

test("Item Editor Phase 1 keeps physical facts while moving research and pricing out of Condition & Testing", () => {
  const appSource = readFileSync(new URL("../src/App.jsx", import.meta.url), "utf8");
  const studioSource = readFileSync(new URL("../src/components/item-editor/EbayStudio.jsx", import.meta.url), "utf8");
  const conditionStart = appSource.indexOf('{activeWorkflowSection === "research" && (');
  const conditionEnd = appSource.indexOf('{activeWorkflowSection === "listing" && (', conditionStart);
  const conditionSection = appSource.slice(conditionStart, conditionEnd);

  assert.match(appSource, /\["research", "Condition & Testing", Search, "Physical condition, testing, and defects"\]/);
  for (const label of ["Tested Status", "Condition Grade", "Defects & Wear", "Condition Notes", "Defect Disclosure"]) {
    assert.match(conditionSection, new RegExp(label.replace("&", "\\&")));
  }
  for (const label of ["Market Research", "Research Query", "Research Low", "Research Mid", "Research High", "Research Notes", "Suggested Listing Price", "Chosen Listing Price"]) {
    assert.equal(conditionSection.includes(label), false, `${label} should not be in Condition & Testing`);
  }
  assert.match(studioSource, /label="Suggested Listing Price \(€\)"[^\n]*suggestedListingPrice/);
  assert.match(studioSource, /label="Chosen Listing Price \(€\)"[^\n]*chosenListingPrice/);
  assert.match(appSource, /Imported \/ Existing Research/);
  assert.match(appSource, /form\.researchNotes \|\| form\.priceResearchNotes/);
  assert.doesNotMatch(studioSource, /Translate DE|Translate EN|Open DeepL/);
  assert.match(studioSource, /Advanced \/ Language/);
  assert.match(studioSource, />\s*Generate Locally\s*</);
  assert.match(studioSource, /onClick=\{onGenerateFullListingPack\}/);
});

test("listing readiness does not require market research fields", () => {
  const item = {
    ebayTitle: "Deutscher eBay Titel",
    chosenListingPrice: "49.99",
    productDescriptionText: "Vollständige Artikelbeschreibung.",
    ebay: { conditionText: "Gebraucht und geprüft." },
    shippingNotes: "Versicherter Versand.",
    researchQuery: "",
    priceResearchLow: "",
    priceResearchMid: "",
    priceResearchHigh: "",
    researchNotes: "",
  };

  assert.equal(listingCompleteness(item).checks.every(([, complete]) => complete), true);
  assert.equal(listingReadiness(item), "Ready");
});

test("research and language compatibility data normalize without migration or mutation", () => {
  const input = {
    id: "phase-1-compat",
    researchQuery: "Vintage receiver",
    priceResearchLow: "20",
    priceResearchMid: "30",
    priceResearchHigh: "40",
    researchNotes: "Existing stored research",
    researchedLowPrice: "19",
    priceResearchNotes: "Legacy notes",
    language: "en",
    listingLanguage: "English",
  };
  const snapshot = structuredClone(input);
  const normalized = normalizeSchemaItem(input);

  assert.deepEqual(input, snapshot);
  assert.equal(normalized.researchQuery, input.researchQuery);
  assert.equal(normalized.priceResearchLow, input.priceResearchLow);
  assert.equal(normalized.priceResearchMid, input.priceResearchMid);
  assert.equal(normalized.priceResearchHigh, input.priceResearchHigh);
  assert.equal(normalized.researchNotes, input.researchNotes);
  assert.equal(normalized.researchedLowPrice, input.researchedLowPrice);
  assert.equal(normalized.priceResearchNotes, input.priceResearchNotes);
  assert.equal(normalized.language, "en");
  assert.equal(normalized.listingLanguage, "English");
});

test("Stock Control filtered summary derives from displayed rows with existing helpers", () => {
  const appSource = readFileSync(new URL("../src/App.jsx", import.meta.url), "utf8");
  const tableSource = readFileSync(new URL("../src/components/inventory/InventoryTable.jsx", import.meta.url), "utf8");

  assert.match(appSource, /itemCount: stockTimelineItems\.length/);
  assert.match(appSource, /purchaseTotal: stockTimelineItems\.reduce\(\(sum, item\) => sum \+ number\(item\.purchasePrice\), 0\)/);
  assert.match(appSource, /listedTotal: stockTimelineItems\.reduce\(\(sum, item\) => sum \+ expectedListingValue\(item\), 0\)/);
  assert.match(appSource, /soldTotal: stockTimelineItems\.filter\(isSoldStatus\)\.reduce\(\(sum, item\) => sum \+ finalSaleValue\(item\), 0\)/);
  assert.match(appSource, /profitTotal: stockTimelineItems\.filter\(isSoldStatus\)\.reduce\(\(sum, item\) => sum \+ itemProfitValue\(item\), 0\)/);
  assert.match(tableSource, /Cost \{money\(stockTimelineTotals\.purchaseTotal\)\}/);
  assert.match(tableSource, /Listed \{money\(stockTimelineTotals\.listedTotal\)\}/);
  assert.match(tableSource, /Sold \{money\(stockTimelineTotals\.soldTotal\)\}/);
  assert.match(tableSource, /Profit \{money\(stockTimelineTotals\.profitTotal\)\}/);
});

test("Stock Control stock-register header is sticky inside its own scroll area", () => {
  const tableSource = readFileSync(new URL("../src/components/inventory/InventoryTable.jsx", import.meta.url), "utf8");

  assert.match(tableSource, /className="max-h-\[65vh\] w-full overflow-auto"/);
  assert.match(tableSource, /<thead className="sticky top-0 z-10 bg-\[#fff8ea\]/);
  assert.match(tableSource, /shadow-\[0_1px_0_rgba\(120,113,108,0\.22\)\]/);
  assert.match(tableSource, /stockResizeHandle\(key\)/);
});

test("Dashboard command center uses existing scoped calculations and navigation", () => {
  const source = readFileSync(new URL("../src/App.jsx", import.meta.url), "utf8");
  const visibleDashboard = source.split('{activeTab === "dashboard" && (')[1].split('{DISABLED_LEGACY_UI && activeTab === "dashboard"')[0];

  assert.match(source, /const listedItems = activeStockItems\.filter\(\(item\) => itemStatusValue\(item\) === "Listed"\);/);
  assert.match(source, /listedValue: listedItems\.reduce\(\(sum, item\) => sum \+ expectedListingValue\(item\), 0\)/);
  assert.match(source, /stockCost: stockDashboard\.stockCost/);
  assert.match(source, /soldComplete: salesWorkflow\.counts\.Sold \+ salesWorkflow\.counts\.Complete/);
  assert.match(visibleDashboard, /money\(monthlySummary\.salesTotal\)/);
  assert.match(visibleDashboard, /money\(monthlySummary\.profit\)/);
  assert.match(visibleDashboard, /\["Add Item", openNewItemEditor, "Create inventory"\]/);
  assert.match(visibleDashboard, /openStockQueue\("all"\)/);
  assert.match(visibleDashboard, /openSalesQueue\(\)/);
  assert.match(visibleDashboard, /setActiveTab\("finance"\)/);
  assert.match(visibleDashboard, /setActiveTab\("tools"\)/);
  assert.doesNotMatch(visibleDashboard, />Import</);
  assert.doesNotMatch(visibleDashboard, /Draft Listings/);
});

test("Dashboard attention and activity selectors remain read-only", () => {
  const source = readFileSync(new URL("../src/App.jsx", import.meta.url), "utf8");

  assert.match(source, /Object\.values\(salesDataGapQueues\)\.flat\(\)/);
  assert.match(source, /salesWorkflow\.problemItems\.length/);
  assert.match(source, /todayWorkflow\.needsListing\.length/);
  assert.match(source, /todayWorkflow\.missingProof\.length/);
  assert.match(source, /\[\.\.\.items\][\s\S]*?String\(b\.purchaseDate\)\.localeCompare\(String\(a\.purchaseDate\)\)[\s\S]*?\.slice\(0, 5\)/);
  assert.match(source, /\[\.\.\.salesWorkflow\.completedSales\][\s\S]*?String\(b\.saleDate\)\.localeCompare\(String\(a\.saleDate\)\)[\s\S]*?\.slice\(0, 5\)/);
  assert.match(source, /\{startupLoadWarning && \(/);
  assert.doesNotMatch(source, /items\.sort\(/);
  assert.doesNotMatch(source, /salesWorkflow\.completedSales\.sort\(/);
});

test("duplicate draft clears sale, shipping, refund, fee, tracking, platform fields", () => {
  const duplicate = duplicateItemForDraft({
    name: "Sold item",
    status: "Completed",
    saleDate: "2026-05-18",
    salePrice: "50",
    finalSalePrice: "50",
    buyerPlatform: "kleinanzeigen",
    shippingChargedToBuyer: "5",
    actualShippingCost: "4",
    packagingCost: "1",
    carrier: "Hermes",
    trackingNumber: "123",
    shippedDate: "2026-05-19",
    trackingNotes: "delivered",
    refundAmount: "2",
    refundDate: "2026-05-20",
    returnPostageCost: "3",
    refundReason: "return",
    ebayFees: "6",
    ebayFeeMode: "Manual",
    feePercent: "10",
    fixedFee: "0.35",
    estimatedEbayFee: "6",
    manualEbayFee: "6",
    promotedListingFee: "1",
    otherPlatformFees: "2",
    shippingCost: "4",
    shippingNotes: "ship after payment",
  }, "copy-id");

  assert.equal(duplicate.id, "copy-id");
  assert.equal(duplicate.status, "Draft");
  assert.equal(duplicate.buyerPlatform, "ebay");
  assert.equal(duplicate.carrier, "DHL");
  assert.equal(duplicate.ebayFeeMode, DEFAULT_EBAY_FEE_MODE);

  for (const field of [
    "saleDate",
    "salePrice",
    "finalSalePrice",
    "shippingChargedToBuyer",
    "actualShippingCost",
    "packagingCost",
    "trackingNumber",
    "shippedDate",
    "trackingNotes",
    "refundAmount",
    "refundDate",
    "returnPostageCost",
    "refundReason",
    "ebayFees",
    "feePercent",
    "fixedFee",
    "estimatedEbayFee",
    "manualEbayFee",
    "promotedListingFee",
    "otherPlatformFees",
    "shippingCost",
    "shippingNotes",
  ]) {
    assert.equal(duplicate[field], "", `${field} should be cleared`);
  }
});

test("listing needed clears fields that make a draft look ready", () => {
  const item = markListingNeeded({
    listingTitle: "Title",
    ebayTitle: "eBay Title",
    ebay: { conditionText: "Nested condition" },
    conditionText: "Condition",
    descriptionText: "Description",
    htmlDescription: "<p>Description</p>",
    generatedPlainDescription: "Generated",
    generatedHtmlDescription: "<p>Generated</p>",
  });

  assert.equal(hasListingDraft(item), false);
});

test("legacy condition text is migrated into the dedicated eBay condition field once", () => {
  const item = normalizeItem({
    conditionText: "Legacy eBay condition",
  });

  assert.equal(item.ebay.conditionText, "Legacy eBay condition");
  assert.equal(ebayConditionText(item), "Legacy eBay condition");
});

test("dedicated eBay condition text is not overwritten by legacy condition text", () => {
  const item = normalizeItem({
    ebay: { conditionText: "User controlled eBay condition" },
    conditionText: "Generated or inventory condition",
  });

  assert.equal(item.ebay.conditionText, "User controlled eBay condition");
  assert.equal(ebayConditionText(item), "User controlled eBay condition");
});

test("oversized legacy proof image data is stripped during normalization", () => {
  const item = normalizeItem({
    name: "Proof item",
    proofImageDataUrl: `data:image/png;base64,${"a".repeat(MAX_LEGACY_PROOF_IMAGE_BYTES + 1)}`,
    proofImageName: "receipt.png",
  });

  assert.equal(item.proofImageDataUrl, "");
  assert.equal(item.proofImageName, "");
  assert.match(item.proofNotes, /too large/);
});

test("HTML previews are sanitized without changing normal listing HTML shape", () => {
  const html = '<div style="color:red" onclick="bad()"><p>Normal listing</p><a href="javascript:bad()">link</a><script>bad()</script></div>';
  const sanitized = sanitizeHtmlPreview(html);

  assert.match(sanitized, /<p>Normal listing<\/p>/);
  assert.doesNotMatch(sanitized, /onclick=/);
  assert.doesNotMatch(sanitized, /javascript:/);
  assert.doesNotMatch(sanitized, /<script>/);
});

test("generated eBay HTML includes seller item details in product description", () => {
  const html = generateHtmlDescription({
    language: "de",
    ebayTitle: "Test title",
    productDescriptionText: "Test product description",
    conditionText: "Guter Zustand",
    shippingNotes: "Versicherter Versand mit Sendungsverfolgung.",
  }, { preferSaved: false });

  assert.match(html, /PRODUKTBESCHREIBUNG/);
  assert.match(html, /Test product description/);
  assert.ok(html.indexOf("PRODUKTBESCHREIBUNG") < html.indexOf("Test product description"));
});

test("eBay condition field is used exactly in generated listing output", () => {
  const conditionText = "Tested and working. Good used condition with minor signs of use.";
  const item = {
    language: "en",
    ebayTitle: "Test title",
    conditionGrade: "For parts",
    conditionNotes: "Generated condition note",
    defectsNotes: "Generated defect note",
    testedStatus: "Not tested",
    ebay: { conditionText },
    productDescriptionText: "Test product description",
    shippingNotes: "Tracked shipping.",
  };
  const draft = generateListingDraft(item, { preferSaved: false });
  const html = generateHtmlDescription(item, { preferSaved: false });

  assert.equal(generatedConditionText(item), conditionText);
  assert.match(draft.description, new RegExp(`CONDITION\\n${conditionText}`));
  assert.doesNotMatch(draft.description, /For parts|Generated condition note|Generated defect note|Not tested/);
  assert.match(html, /Tested and working\. Good used condition with minor signs of use\./);
  assert.doesNotMatch(html, /For parts|Generated condition note|Generated defect note|Not tested/);
});

test("generated key features appear without Merkmale label", () => {
  const html = generateHtmlDescription({
    language: "de",
    ebayTitle: "Test title",
    productDescriptionText: "Test product description",
    keyFeatures: "Feature one\nFeature two",
    conditionText: "Guter Zustand",
    shippingNotes: "Versicherter Versand mit Sendungsverfolgung.",
  }, { preferSaved: false });

  assert.match(html, /Feature one/);
  assert.match(html, /Feature two/);
  assert.doesNotMatch(html, /Merkmal/i);
});

test("generated eBay HTML and plain text do not include pickup or collection wording", () => {
  const item = {
    language: "de",
    ebayTitle: "Test title",
    productDescriptionText: "Test product description",
    conditionText: "Guter Zustand",
    includedItems: "Artikel",
    shippingNotes: "Versicherter Versand mit Sendungsverfolgung. Abholung nach Absprache moeglich.",
  };
  const html = generateHtmlDescription(item, { preferSaved: false });
  const draft = generateListingDraft(item, { preferSaved: false });
  const generatedText = `${html}\n${draft.description}`.toLowerCase();

  assert.doesNotMatch(generatedText, /pickup|collection|abholung|selbstabholung|local pickup/);
  assert.match(generatedText, /versicherter versand mit sendungsverfolgung/);
});
