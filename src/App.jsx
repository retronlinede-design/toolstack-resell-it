import { useEffect, useMemo, useRef, useState } from "react";
import { Package, ReceiptText, ShoppingCart, FileText, Euro, Download, Trash2, Edit3, Info, Search, ClipboardList, Truck, StickyNote, RotateCcw } from "lucide-react";
import resellItLogo from "./assets/resellitlogo3.png";
import { ExpenseManager } from "./components/finance/ExpenseManager.jsx";
import { InventoryTable } from "./components/inventory/InventoryTable.jsx";
import { EbayStudio } from "./components/item-editor/EbayStudio.jsx";
import { StockIntake } from "./components/item-editor/StockIntake.jsx";
import { newStockIntake, prepareStockIntake, parseIntakeMoney, validIntakeDate } from "./stockIntake.js";
import { IncludedAccessoriesEditor } from "./components/item-editor/IncludedAccessoriesEditor.jsx";
import { includedAccessoryNames } from "./includedAccessories.js";
import { PurchaseInvoiceManager } from "./components/purchases/PurchaseInvoiceManager.jsx";
import { createItemEditorBaseline, draftEigenbelegEditorSnapshot, itemEditorHasChanges, updateItemEditorBaselineField } from "./itemEditorDirtyState.js";
import { StatCard } from "./components/shared/Cards.jsx";
import { ModalDialog } from "./components/shared/ModalDialog.jsx";
import { Input, Select } from "./components/shared/FormControls.jsx";
import { loadInitialBrowserAppData, STORAGE_KEY } from "./resellitStorage.js";
import { createBackup, prepareBackupRestore } from "./backupFoundation.js";
import { StockWorkflow } from "./components/inventory/StockWorkflow.jsx";
import { WorkflowWorkspace } from "./components/inventory/WorkflowWorkspace.jsx";
import { NativeEbayImport } from "./components/finance/NativeEbayImport.jsx";
import { approveNativeOrders, NATIVE_EBAY_KIND } from "./nativeEbayImport.js";
import { auditCanonicalFieldConflicts } from "./canonicalFieldAudit.js";
import { buildPurchaseFinanceDiagnostics } from "./financeDiagnostics.js";
import { createExpenseEvidenceRecord, expenseTotal, filterExpenses, updateExpenseEvidenceRecord } from "./expenseManager.js";
import { addMatchSuggestions, compareEbayRecordToItem, ebayCostPostingReview, ebayImportTargetFields, ebaySalePostingReview, isEbayCostPostingEligible, isEbaySalePostingEligible, mapEbayRows, markEbayDuplicates, normalizeEbayImportRecords, normalizeEbayMappingProfiles, parseEbayCsv, prepareEbayCostPosting, prepareEbaySalePosting, suggestEbayMappings } from "./ebayImport.js";
import {
  createPurchaseAllocationRecord,
  createPurchaseTransactionRecord,
  createTransactionEvidenceRecord,
  deletePurchaseTransactionData,
  removePurchaseAllocation,
  updatePurchaseAllocationRecord,
  updatePurchaseTransactionRecord,
  updateTransactionEvidenceRecord,
} from "./purchaseManager.js";
import { preparePurchaseWithItems } from "./purchaseBatch.js";
import { matchesStockIssueFilter, stockItemNeedsProof as needsProofRecord } from "./stockControlFilters.js";
import {
  generateHtmlDescription,
  generateListingDraft,
  generatedConditionFromFacts,
  listingCopyBlockReason,
  generatedConditionText,
  generatedListingTitle,
  hasListingPreviewInput,
  isGermanListing,
  listingCompleteness,
  listingLabels,
  listingReadiness,
  listingSectionHeadings,
  listingShippingText,
  listingWarnings,
} from "./ebayListingTemplate.js";
import {
  actualShippingValue,
  ebayBaseFee,
  finalSaleValue,
  hasListingDraft,
  isActiveStockItem,
  isSoldStatus,
  itemProfitValue,
  itemStatus,
  itemStatusValue,
  packagingCostValue,
  platformFees,
  refundValue,
  sanitizeHtmlPreview,
  shippingChargedValue,
  summarizeSoldPerformance,
} from "./resellitLogic.js";
import {
  DEFAULT_CLASSIFICATION,
  DEFAULT_EBAY_FEE_MODE,
  DEFAULT_LANGUAGE,
  DEFAULT_LISTING_LANGUAGE,
  CURRENT_DATE,
  CURRENT_MONTH,
  CURRENT_YEAR,
  MAX_LEGACY_PROOF_IMAGE_BYTES,
  buyerPlatformLabel,
  buyerPlatformOptions,
  classificationOptions,
  conditionGradeOptions,
  createDraftEigenbelegForItem,
  defaultDefectDisclosure,
  defaultPhotoChecklist,
  defectDisclosureItems,
  ebayConditionText,
  ebayFeeModes,
  emptyExpense,
  emptyItem,
  expenseCategories,
  inMonth,
  inYear,
  isLegacyProofImageTooLarge,
  getComplianceSummary,
  getItemTaxReadiness,
  isBusinessRelevant,
  itemClassification,
  languageLabel,
  languageOptions,
  normalizeBooleanRecord,
  normalizeEigenbeleg,
  normalizeExpense,
  normalizeExpenses,
  normalizeEvidenceRecords,
  normalizeEigenbelege,
  normalizeItem,
  normalizeItems,
  normalizeListingLanguageValue,
  normalizePurchaseAllocations,
  normalizePurchaseRecords,
  normalizePurchaseTransactions,
  number,
  photoChecklistItems,
  proofTypes,
  sellerClassificationLabel,
  sellerClassificationOptions,
  statusLabel,
  statusOptions,
  testedStatusOptions,
} from "./resellitSchema.js";

const STOCK_COLUMN_WIDTHS_KEY = "resellit.stockColumnWidths.v1";
const DEFAULT_STOCK_COLUMN_WIDTHS = {
  date: 92,
  item: 190,
  status: 102,
  seller: 92,
  compliance: 104,
  source: 122,
  purchase: 72,
  listed: 82,
  sold: 82,
  profit: 76,
  proof: 92,
  edit: 54,
};
const STOCK_COLUMN_LABELS = [
  ["date", "Date"],
  ["item", "Item"],
  ["status", "Status"],
  ["seller", "Seller"],
  ["compliance", "Compliance"],
  ["source", "Source"],
  ["purchase", "Purchase"],
  ["listed", "Listed"],
  ["sold", "Sold"],
  ["profit", "Profit"],
  ["proof", "Proof"],
  ["edit", "Actions"],
];
const STOCK_COLUMN_LABEL_MAP = Object.fromEntries(STOCK_COLUMN_LABELS);
const STOCK_COLUMN_WIDTH_LIMITS = {
  item: [180, 360],
  date: [90, 120],
  status: [100, 160],
  seller: [80, 170],
  compliance: [92, 170],
  source: [120, 180],
  purchase: [70, 110],
  listed: [80, 110],
  sold: [80, 110],
  profit: [75, 105],
  proof: [90, 130],
  edit: [50, 72],
};

function clampStockColumnWidth(key, value, fallback) {
  const numericValue = Number(value);
  const [min, max] = STOCK_COLUMN_WIDTH_LIMITS[key] || [44, 360];
  if (!Number.isFinite(numericValue)) return fallback;
  return Math.min(max, Math.max(min, Math.round(numericValue)));
}

function normalizeStockColumnWidths(widths = {}) {
  return Object.fromEntries(
    Object.entries(DEFAULT_STOCK_COLUMN_WIDTHS).map(([key, fallback]) => [
      key,
      clampStockColumnWidth(key, widths[key], fallback),
    ]),
  );
}

function loadStockColumnWidths() {
  if (typeof window === "undefined") return DEFAULT_STOCK_COLUMN_WIDTHS;
  try {
    const stored = window.localStorage.getItem(STOCK_COLUMN_WIDTHS_KEY);
    if (!stored) return DEFAULT_STOCK_COLUMN_WIDTHS;
    return normalizeStockColumnWidths(JSON.parse(stored));
  } catch {
    return DEFAULT_STOCK_COLUMN_WIDTHS;
  }
}

const DISABLED_LEGACY_UI = false;
const classificationHelp = [
  ["Private Sale", "Originally owned personal item."],
  ["Business Stock", "Bought or sourced with resale intent."],
  ["Legacy Stock / Previous Business", "Existing old stock from a previous business."],
  ["Unsure / Review Later", "Needs later review before reporting decisions."],
];
function operationalClassificationLabel(value) {
  return {
    "Private Sale / Personal Collection": "Private Sale",
    "Business Stock / Resale Inventory": "Business Stock",
  }[value] || value;
}
const workflowSections = [
  ["item", "Item", Package, "Identity and stock status"],
  ["purchase", "Purchase", ReceiptText, "Acquisition, source, and cost"],
  ["research", "Condition & Testing", Search, "Physical condition, testing, and defects"],
  ["listing", "eBay Listing", ClipboardList, "Listing details and generated copy"],
  ["proof", "Records & Proof", FileText, "Proof and source-document references"],
  ["advanced", "Advanced", StickyNote, "Compliance, compatibility, and administration"],
];
const advancedFormSections = [
  ["basic", "Basic Info", Info, "Name, category, classification, status", "border-[#b7412e] bg-[#b7412e] text-[#fff7e8] ring-[#b7412e]/20", "hover:border-[#b7412e]/50 hover:bg-[#b7412e]/12", "text-[#b7412e]"],
  ["sourcing", "Sourcing", Package, "Source, location, purchase, payment", "border-[#b7412e] bg-[#b7412e] text-[#fff7e8] ring-[#b7412e]/20", "hover:border-[#b7412e]/50 hover:bg-[#b7412e]/12", "text-[#b7412e]"],
  ["pricing", "Pricing", Search, "Research, prices, fee settings", "border-[#f0be45] bg-[#f0be45] text-[#24110e] ring-[#f0be45]/25", "hover:border-[#f0be45]/60 hover:bg-[#f0be45]/18", "text-[#b88918]"],
  ["sale", "Advanced Sale Fields", Truck, "Final sale and refund numbers", "border-[#e06b2c] bg-[#e06b2c] text-[#24110e] ring-[#e06b2c]/20", "hover:border-[#e06b2c]/55 hover:bg-[#e06b2c]/15", "text-[#e06b2c]"],
  ["proof", "Proof / Receipts", ReceiptText, "Proof status and file references", "border-[#b7412e] bg-[#b7412e] text-[#fff7e8] ring-[#b7412e]/20", "hover:border-[#b7412e]/50 hover:bg-[#b7412e]/12", "text-[#b7412e]"],
  ["listing", "Listing Studio", ClipboardList, "Listing copy, HTML, and research links", "border-[#e06b2c] bg-[#e06b2c] text-[#24110e] ring-[#e06b2c]/20", "hover:border-[#e06b2c]/55 hover:bg-[#e06b2c]/15", "text-[#e06b2c]"],
  ["notes", "Notes", StickyNote, "General notes and extra context", "border-[#1f9d99] bg-[#1f9d99] text-[#062f2d] ring-[#1f9d99]/20", "hover:border-[#1f9d99]/55 hover:bg-[#1f9d99]/15", "text-[#1f9d99]"],
];

const modules = [
  ["stock", "Stock Control", "bg-[#b7412e]", "text-[#b7412e]", "text-[#fff7e8]", "border-[#b7412e]/45 bg-[#b7412e]/18", "hover:border-[#b7412e]/40 hover:bg-[#b7412e]/12", "Track purchased stock, current status, sale outcome, and source records."],
  ["sales", "Sales", "bg-[#e06b2c]", "text-[#e06b2c]", "text-[#fff7e8]", "border-[#e06b2c]/45 bg-[#e06b2c]/18", "hover:border-[#e06b2c]/40 hover:bg-[#e06b2c]/12", "Track sold items, profits, returns, refunds, and sales activity."],
  ["finance", "Finance", "bg-[#f0be45]", "text-[#b88918]", "text-[#fff7e8]", "border-[#f0be45]/45 bg-[#f0be45]/16", "hover:border-[#f0be45]/45 hover:bg-[#f0be45]/12", "Review monthly performance, expenses, purchase records, imported platform data, and preparation issues."],
  ["tools", "Tools", "bg-[#1f9d99]", "text-[#1f9d99]", "text-[#fff7e8]", "border-[#1f9d99]/45 bg-[#1f9d99]/18", "hover:border-[#1f9d99]/40 hover:bg-[#1f9d99]/12", "Manage backups, reports, listing helpers, issue checks, and app utilities."],
];
const stockSectionDetails = {
  needsAttention: ["Needs Attention", "Items missing acquisition details, proof, classification review, or listing preparation."],
  inventory: ["Active Stock", "Active stock being managed and tracked."],
  readyToList: ["Ready for Listing", "Items ready for eBay listing."],
  listingStudio: ["eBay Listing", "Create and manage listing titles, descriptions, and HTML templates."],
};
const financeSectionDetails = {
  taxRecords: ["Financial Data Issues", "Review missing documents, unreconciled purchases, sales gaps, and expense record issues."],
  reconciliation: ["eBay Import & Review", "Legacy CSV mapping (native German reports use the section above)."],
  yearEnd: ["Year-End & EÜR Estimate", "Year-end preparation estimate for later reporting work."],
};

function taxReadinessStatusLabel(status) {
  return {
    not_applicable: "N/A",
    ready: "Ready",
    incomplete: "Incomplete",
    needs_eigenbeleg: "Needs Eigenbeleg",
  }[status] || "Incomplete";
}

function yesNo(value) {
  return value ? "Yes" : "No";
}

function money(value) {
  const n = Number(value || 0);
  return n.toLocaleString("de-DE", { style: "currency", currency: "EUR" });
}

function monthLabel(month) {
  if (!/^\d{4}-\d{2}$/.test(String(month || ""))) return month || "Selected month";
  const [year, monthNumber] = month.split("-").map(Number);
  return new Date(year, monthNumber - 1, 1).toLocaleDateString("en-GB", { month: "long", year: "numeric" });
}

function auditValue(value) {
  if (value === undefined || value === null || String(value).trim() === "") return "(empty)";
  return typeof value === "object" ? JSON.stringify(value) : String(value);
}

function timelineGroupLabel(date, grouping) {
  if (grouping === "Ungrouped") return "All items";
  if (!date) return "No purchase date";
  const parsed = new Date(`${date}T00:00:00`);
  if (Number.isNaN(parsed.getTime())) return "No purchase date";
  if (grouping === "Year") return String(parsed.getFullYear());
  if (grouping === "Week") {
    const monday = new Date(parsed);
    const day = monday.getDay() || 7;
    monday.setDate(monday.getDate() - day + 1);
    return `Week of ${monday.toLocaleDateString("de-DE", { day: "2-digit", month: "2-digit", year: "numeric" })}`;
  }
  return parsed.toLocaleDateString("de-DE", { month: "long", year: "numeric" });
}

function quickProofStatus(item) {
  if (item.proofStoredExternally === "Yes") return "External proof recorded";
  if (externallyStoredProof(item) || item.hasReceipt === "Yes") return "Proof available";
  if ((item.proofType || item.receiptType) === "Eigenbeleg" || item.receiptType === "Eigenbeleg needed") return "Eigenbeleg needed";
  return "Missing proof";
}

function statusBadgeClass(item) {
  const status = itemStatus(item);
  if (status === "Complete") return "bg-lime-100 text-lime-800 border-lime-200";
  if (status === "Sold") return "bg-[#e06b2c]/15 text-[#8a3915] border-[#e06b2c]/25";
  if (status === "Listed") return "bg-[#f0be45]/25 text-[#6f4e05] border-[#f0be45]/35";
  if (status === "Returned") return "bg-red-50 text-red-700 border-red-200";
  return "bg-stone-100 text-stone-700 border-stone-200";
}

function proofBadgeClass(item) {
  if (!needsProofRecord(item)) return "bg-lime-50 text-lime-800 border-lime-200";
  if (needsEigenbeleg(item)) return "bg-[#f0be45]/20 text-[#6f4e05] border-[#f0be45]/35";
  return "bg-red-50 text-red-700 border-red-200";
}

function expectedListingValue(item) {
  return number(item.chosenListingPrice || item.expectedSalePrice);
}

function hasPriceResearch(item) {
  return Boolean(item.researchQuery || item.priceResearchLow || item.priceResearchMid || item.priceResearchHigh || item.researchedLowPrice || item.researchedMidPrice || item.researchedHighPrice || item.chosenListingPrice || item.priceResearchNotes);
}

function needsEigenbeleg(item) {
  return item.hasReceipt === "No" || (item.proofType || item.receiptType) === "Eigenbeleg";
}

function externallyStoredProof(item) {
  return item.proofStoredExternally === "Yes" || Boolean(item.proofFileName || item.proofFolderLocation);
}

function priceResearchQuery(item) {
  return (item.researchQuery || item.ebayTitle || item.name || "").trim();
}

function priceResearchLinks(item) {
  const query = encodeURIComponent(priceResearchQuery(item));
  if (!query) return [];

  return [
    ["eBay DE active", `https://www.ebay.de/sch/i.html?_nkw=${query}`],
    ["eBay DE sold/completed", `https://www.ebay.de/sch/i.html?_nkw=${query}&LH_Complete=1&LH_Sold=1`],
    ["Google", `https://www.google.com/search?q=${query}`],
    ["Kleinanzeigen", `https://www.kleinanzeigen.de/s-suchanfrage.html?keywords=${query}`],
    ["ChatGPT search", "https://chatgpt.com/"],
  ];
}

function listingResearchLinks(item) {
  const query = encodeURIComponent(priceResearchQuery(item));
  return [
    ["Search eBay sold listings", query ? `https://www.ebay.de/sch/i.html?_nkw=${query}&LH_Complete=1&LH_Sold=1` : "https://www.ebay.de/"],
    ["Search eBay active listings", query ? `https://www.ebay.de/sch/i.html?_nkw=${query}` : "https://www.ebay.de/"],
    ["Search Google", query ? `https://www.google.com/search?q=${query}` : "https://www.google.com/"],
    ["Search Kleinanzeigen", query ? `https://www.kleinanzeigen.de/s-suchanfrage.html?keywords=${query}` : "https://www.kleinanzeigen.de/"],
    ["Open ChatGPT", "https://chatgpt.com/"],
  ];
}

function SectionHeader({ title, subtitle, count }) {
  return (
    <div className="rounded-3xl border border-[#b7412e]/15 bg-[#fffdf8] p-4 shadow-[0_14px_34px_rgba(41,37,36,0.055)]">
      <div className="flex flex-col gap-3 md:flex-row md:items-end md:justify-between">
        <div className="max-w-3xl">
          <div className="mb-3 h-1 w-14 rounded-full bg-[#b7412e]" />
          <p className="text-xs font-semibold uppercase tracking-wide text-[#b7412e]">Stock Control</p>
          <h2 className="mt-1 text-xl font-semibold tracking-tight text-stone-950">{title}</h2>
          <p className="mt-1 text-sm leading-6 text-stone-600">{subtitle}</p>
        </div>
        {count !== undefined && <p className="rounded-2xl border border-[#b7412e]/15 bg-[#b7412e]/8 px-3 py-2 text-sm font-semibold text-[#8f3124]">{count} shown</p>}
      </div>
    </div>
  );
}

function FinanceHeader({ title, subtitle, meta }) {
  return (
    <div className="rounded-3xl border border-[#f0be45]/25 bg-[#fffdf8] p-4 shadow-[0_14px_34px_rgba(41,37,36,0.055)]">
      <div className="flex flex-col gap-3 md:flex-row md:items-end md:justify-between">
        <div className="max-w-3xl">
          <div className="mb-3 h-1 w-14 rounded-full bg-[#f0be45]" />
          <p className="text-xs font-semibold uppercase tracking-wide text-[#9b7411]">Finance</p>
          <h2 className="mt-1 text-xl font-semibold tracking-tight text-stone-950">{title}</h2>
          <p className="mt-1 text-sm leading-6 text-stone-600">{subtitle}</p>
        </div>
        {meta && <p className="rounded-2xl border border-[#f0be45]/30 bg-[#f0be45]/15 px-3 py-2 text-sm font-semibold text-[#72530b]">{meta}</p>}
      </div>
    </div>
  );
}

function FormSection({ title, children }) {
  return (
    <section className="premium-panel rounded-2xl border border-stone-200 bg-stone-50/70 p-4">
      <h3 className="mb-3 text-sm font-semibold text-stone-950">{title}</h3>
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">{children}</div>
    </section>
  );
}

function ChecklistGrid({ title, items: checklistItems, value, onChange }) {
  return (
    <div className="rounded-2xl border border-neutral-200 bg-white p-3">
      <p className="text-xs font-semibold uppercase tracking-wide text-neutral-500">{title}</p>
      <div className="mt-3 grid gap-2 sm:grid-cols-2">
        {checklistItems.map(([key, label]) => (
          <label key={key} className="flex min-h-10 items-center gap-2 rounded-xl border border-neutral-200 bg-neutral-50 px-3 py-2 text-sm font-medium text-neutral-800">
            <input
              type="checkbox"
              checked={Boolean(value?.[key])}
              onChange={(event) => onChange({ ...value, [key]: event.target.checked })}
              className="h-4 w-4 accent-[#e06b2c]"
            />
            {label}
          </label>
        ))}
      </div>
    </div>
  );
}

function ListingCompleteness({ item }) {
  const { checks, percent } = listingCompleteness(item);
  return (
    <div className="rounded-2xl border border-[#f0be45]/35 bg-[#f0be45]/10 p-3">
      <div className="flex items-center justify-between gap-3">
        <p className="text-sm font-semibold text-stone-950">Listing completeness</p>
        <p className="rounded-xl bg-white px-3 py-1 text-sm font-semibold text-[#72530b]">{percent}%</p>
      </div>
      <div className="mt-2 h-2 overflow-hidden rounded-full bg-white">
        <div className="h-full rounded-full bg-[#e06b2c]" style={{ width: `${percent}%` }} />
      </div>
      <div className="mt-3 grid gap-2 sm:grid-cols-2 lg:grid-cols-4">
        {checks.map(([label, done]) => (
          <div key={label} className={`rounded-xl border px-3 py-2 text-xs font-semibold ${done ? "border-lime-200 bg-lime-50 text-lime-800" : "border-neutral-200 bg-white text-neutral-500"}`}>
            {done ? "OK" : "Missing"}: {label}
          </div>
        ))}
      </div>
    </div>
  );
}

function ListingReadinessBadge({ item }) {
  const readiness = listingReadiness(item);
  const className = {
    "Missing required fields": "border-red-200 bg-red-50 text-red-700",
    "Needs info": "border-[#f0be45]/40 bg-[#f0be45]/20 text-[#72530b]",
    Ready: "border-lime-200 bg-lime-50 text-lime-800",
  }[readiness];
  return <span className={`rounded-full border px-3 py-1 text-xs font-semibold ${className}`}>{readiness}</span>;
}

function ListingWarningsPanel({ item }) {
  const warnings = listingWarnings(item);
  if (!warnings.length) {
    return <div className="rounded-2xl border border-lime-200 bg-lime-50 p-3 text-sm font-semibold text-lime-800">No listing warnings.</div>;
  }
  return (
    <div className="rounded-2xl border border-orange-200 bg-orange-50 p-3">
      <p className="text-xs font-semibold uppercase tracking-wide text-orange-900">Listing warnings</p>
      <ul className="mt-2 grid gap-1.5 text-sm text-orange-950 sm:grid-cols-2">
        {warnings.map((warning) => <li key={warning}>- {warning}</li>)}
      </ul>
    </div>
  );
}

function TranslationButtons({ onTranslate }) {
  const buttonClass = "rounded-lg border border-orange-200 bg-white px-2.5 py-1.5 text-xs font-semibold text-orange-900 hover:bg-orange-50";
  return (
    <div className="flex flex-wrap gap-1.5">
      <button type="button" onClick={() => onTranslate("de")} className={buttonClass}>Translate DE</button>
      <button type="button" onClick={() => onTranslate("en")} className={buttonClass}>Translate EN</button>
      <button type="button" onClick={() => onTranslate("deepl")} className={buttonClass}>Open DeepL</button>
    </div>
  );
}

export default function ResellerItApp() {
  const [initialAppLoad] = useState(() => loadInitialBrowserAppData(window));
  const [items, setItems] = useState(initialAppLoad.data.items);
  const [expenses, setExpenses] = useState(initialAppLoad.data.expenses);
  const [purchaseRecords, setPurchaseRecords] = useState(initialAppLoad.data.purchaseRecords);
  const [purchaseTransactions, setPurchaseTransactions] = useState(initialAppLoad.data.purchaseTransactions);
  const [purchaseAllocations, setPurchaseAllocations] = useState(initialAppLoad.data.purchaseAllocations);
  const [evidenceRecords, setEvidenceRecords] = useState(initialAppLoad.data.evidenceRecords);
  const [eigenbelege, setEigenbelege] = useState(initialAppLoad.data.eigenbelege);
  const [expenseForm, setExpenseForm] = useState(emptyExpense);
  const [editingExpenseId, setEditingExpenseId] = useState(null);
  const [expenseMonthFilter, setExpenseMonthFilter] = useState(CURRENT_MONTH);
  const [expenseCategoryFilter, setExpenseCategoryFilter] = useState("All categories");
  const [expenseBusinessClassificationFilter, setExpenseBusinessClassificationFilter] = useState("All classifications");
  const [expenseProofFilter, setExpenseProofFilter] = useState("All proof statuses");
  const [ebayImportBatches, setEbayImportBatches] = useState(initialAppLoad.data.ebayImportBatches || []);
  const [importMonth, setImportMonth] = useState(CURRENT_MONTH);
  const [csvPreview, setCsvPreview] = useState(null);
  const [ebayColumnMappings, setEbayColumnMappings] = useState({});
  const [normalizedEbayRecords, setNormalizedEbayRecords] = useState(() => normalizeEbayImportRecords(initialAppLoad.data.normalizedEbayRecords));
  const [ebayMappingProfiles, setEbayMappingProfiles] = useState(() => normalizeEbayMappingProfiles(initialAppLoad.data.ebayMappingProfiles));
  const [activeEbayBatchId, setActiveEbayBatchId] = useState("");
  const [ebaySalePostingReviewState, setEbaySalePostingReviewState] = useState(null);
  const [ebayCostPostingReviewState, setEbayCostPostingReviewState] = useState(null);
  const [csvError, setCsvError] = useState("");
  const [form, setForm] = useState(emptyItem);
  const [itemSaveErrors, setItemSaveErrors] = useState([]);
  const [stockIntakeFocus,setStockIntakeFocus] = useState(null);
  const [draftEigenbelegForm, setDraftEigenbelegForm] = useState({
    id: "",
    reasonNoReceipt: "",
    sellerDescription: "",
    acquisitionDescription: "",
  });
  const [editingId, setEditingId] = useState(null);
  const [itemEditorBaseline, setItemEditorBaseline] = useState(null);
  const [draftEigenbelegBaseline, setDraftEigenbelegBaseline] = useState(null);
  const [unsavedChangesOpen, setUnsavedChangesOpen] = useState(false);
  const pendingItemEditorActionRef = useRef(null);
  const [activeTab, setActiveTab] = useState("dashboard");
  const [activeToolPanel, setActiveToolPanel] = useState(null);
  const [activeToolInfoModal, setActiveToolInfoModal] = useState(null);
  const [activeFinancePanel, setActiveFinancePanel] = useState(null);
  const [activeSalesPanel, setActiveSalesPanel] = useState(null);
  const [showStockDetails, setShowStockDetails] = useState(false);
  const [showSalesDetails, setShowSalesDetails] = useState(false);
  const [salesEditItemId, setSalesEditItemId] = useState(null);
  const [stockSection, setStockSection] = useState("needsAttention");
  const [financeSection, setFinanceSection] = useState("thisMonth");
  const [expandedProofId, setExpandedProofId] = useState(null);
  const [advancedFeesOpen, setAdvancedFeesOpen] = useState(false);
  const [activeAdvancedSection, setActiveAdvancedSection] = useState("");
  const [closingMonth, setClosingMonth] = useState(CURRENT_MONTH);
  const [inventorySearch, setInventorySearch] = useState("");
  const [inventoryClassification, setInventoryClassification] = useState("All classifications");
  const [inventoryStatus, setInventoryStatus] = useState("All statuses");
  const [inventoryCategory, setInventoryCategory] = useState("All categories");
  const [inventoryIssueFilter, setInventoryIssueFilter] = useState("All items");
  const [inventorySort, setInventorySort] = useState("Newest purchase date");
  const [inventoryTimelineGrouping, setInventoryTimelineGrouping] = useState("Month");
  const [inventoryTimelineMonth, setInventoryTimelineMonth] = useState("");
  const [stockViewMode, setStockViewMode] = useState("Detailed view");
  const [stockColumnWidths, setStockColumnWidths] = useState(loadStockColumnWidths);
  const [resizingColumnKey, setResizingColumnKey] = useState("");
  const stockColumnResizeRef = useRef(null);
  const toolPanelRef = useRef(null);
  const financePanelRef = useRef(null);
  const salesPanelRef = useRef(null);
  const backupFileInputRef = useRef(null);
  const [itemFormOpen, setItemFormOpen] = useState(false);
  const [gptItemImportOpen, setGptItemImportOpen] = useState(false);
  const [purchaseManagerOpen, setPurchaseManagerOpen] = useState(false);
  const [purchaseManagerInitialTransactionId, setPurchaseManagerInitialTransactionId] = useState("");
  const [advancedInventoryFiltersOpen, setAdvancedInventoryFiltersOpen] = useState(false);
  const [stockFilterMenu, setStockFilterMenu] = useState("");
  const [expandedCardPanel, setExpandedCardPanel] = useState("");
  const [backupMessage, setBackupMessage] = useState(initialAppLoad.warning);
  const [startupLoadWarning, setStartupLoadWarning] = useState(initialAppLoad.warning);
  const [backupMenuOpen, setBackupMenuOpen] = useState(false);
  const [expandedEigenbelegId, setExpandedEigenbelegId] = useState(null);
  const [activeWorkflowSection, setActiveWorkflowSection] = useState("item");
  const [marketResearchOpen, setMarketResearchOpen] = useState(false);
  const [listingAdvancedDetailsOpen, setListingAdvancedDetailsOpen] = useState(false);
  const [listingAdvancedOutputOpen, setListingAdvancedOutputOpen] = useState(false);
  const [listingLanguageOpen, setListingLanguageOpen] = useState(false);
  const [listingConditionHelpersOpen, setListingConditionHelpersOpen] = useState(false);
  const [listingAdditionalNotesOpen, setListingAdditionalNotesOpen] = useState(false);
  const [listingChecksOpen, setListingChecksOpen] = useState(false);
  const [toastMessage, setToastMessage] = useState("");
  const [searchQueryManuallyEdited, setSearchQueryManuallyEdited] = useState(false);
  const [quickAddItem, setQuickAddItem] = useState({
    purchaseDate: "",
    name: "",
    sourceName: "",
    purchasePrice: "",
    classification: "Business Stock / Resale Inventory",
  });

  useEffect(() => {
    if (!toastMessage) return undefined;
    const timeout = window.setTimeout(() => setToastMessage(""), 3200);
    return () => window.clearTimeout(timeout);
  }, [toastMessage]);

  useEffect(() => {
    if (activeTab !== "tools" || !activeToolPanel) return;
    toolPanelRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
  }, [activeTab, activeToolPanel]);

  useEffect(() => {
    if (activeTab !== "finance" || !activeFinancePanel) return;
    financePanelRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
  }, [activeFinancePanel, activeTab]);

  useEffect(() => {
    if (activeTab !== "sales" || !activeSalesPanel) return;
    salesPanelRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
  }, [activeSalesPanel, activeTab]);

  useEffect(() => {
    try {
      localStorage.setItem(STOCK_COLUMN_WIDTHS_KEY, JSON.stringify(normalizeStockColumnWidths(stockColumnWidths)));
    } catch {
      // Width settings are optional UI preferences; item persistence is handled separately.
    }
  }, [stockColumnWidths]);

  useEffect(() => {
    if (!resizingColumnKey) return undefined;
    const previousUserSelect = document.body.style.userSelect;
    document.body.style.userSelect = "none";

    function handleMouseMove(event) {
      const resizeState = stockColumnResizeRef.current;
      if (!resizeState) return;
      const nextWidth = resizeState.startWidth + event.clientX - resizeState.startX;
      setStockColumnWidths((currentWidths) => normalizeStockColumnWidths({
        ...currentWidths,
        [resizeState.key]: nextWidth,
      }));
    }

    function handleMouseUp() {
      stockColumnResizeRef.current = null;
      setResizingColumnKey("");
    }

    window.addEventListener("mousemove", handleMouseMove);
    window.addEventListener("mouseup", handleMouseUp);
    return () => {
      window.removeEventListener("mousemove", handleMouseMove);
      window.removeEventListener("mouseup", handleMouseUp);
      document.body.style.userSelect = previousUserSelect;
    };
  }, [resizingColumnKey]);

  function persist(nextItems) {
    return persistAll(nextItems, expenses);
  }

  function persistAll(nextItems, nextExpenses, nextPurchaseRecords = purchaseRecords, nextEvidenceRecords = evidenceRecords, nextEigenbelege = eigenbelege, nextPurchaseTransactions = purchaseTransactions, nextPurchaseAllocations = purchaseAllocations, nextNormalizedEbayRecords = normalizedEbayRecords, nextEbayMappingProfiles = ebayMappingProfiles, nextBatches = ebayImportBatches, restoring = false) {
    if (startupLoadWarning && !restoring) { setBackupMessage("Save blocked: restore a valid backup first."); return false; }
    const normalizedItems = normalizeItems(nextItems);
    const normalizedExpenses = normalizeExpenses(nextExpenses);
    const normalizedPurchaseRecords = normalizePurchaseRecords(nextPurchaseRecords);
    const normalizedPurchaseTransactions = normalizePurchaseTransactions(nextPurchaseTransactions);
    const normalizedPurchaseAllocations = normalizePurchaseAllocations(nextPurchaseAllocations);
    const normalizedEvidenceRecords = normalizeEvidenceRecords(nextEvidenceRecords);
    const normalizedEigenbelege = normalizeEigenbelege(nextEigenbelege);
    const normalizedImports = normalizeEbayImportRecords(nextNormalizedEbayRecords);
    const normalizedProfiles = normalizeEbayMappingProfiles(nextEbayMappingProfiles);
    const payload = JSON.stringify({ version: 3, items: normalizedItems, expenses: normalizedExpenses, purchaseRecords: normalizedPurchaseRecords, purchaseTransactions: normalizedPurchaseTransactions, purchaseAllocations: normalizedPurchaseAllocations, evidenceRecords: normalizedEvidenceRecords, eigenbelege: normalizedEigenbelege, normalizedEbayRecords: normalizedImports, ebayMappingProfiles: normalizedProfiles, ebayImportBatches: nextBatches, updatedAt: new Date().toISOString() });
    try {
      localStorage.setItem(STORAGE_KEY, payload);
    } catch {
      setBackupMessage("Save failed: browser storage is full or unavailable. Export a backup and remove large legacy attachments.");
      setToastMessage("Save failed: browser storage is full.");
      return false;
    }
    setItems(normalizedItems);
    setExpenses(normalizedExpenses);
    setPurchaseRecords(normalizedPurchaseRecords);
    setPurchaseTransactions(normalizedPurchaseTransactions);
    setPurchaseAllocations(normalizedPurchaseAllocations);
    setEvidenceRecords(normalizedEvidenceRecords);
    setEigenbelege(normalizedEigenbelege);
    setNormalizedEbayRecords(normalizedImports);
    setEbayMappingProfiles(normalizedProfiles);
    setEbayImportBatches(nextBatches);
    return true;
  }

  function persistExpenses(nextExpenses) {
    return persistAll(items, nextExpenses);
  }

  function persistEigenbelege(nextEigenbelege) {
    return persistAll(items, expenses, purchaseRecords, evidenceRecords, nextEigenbelege);
  }

  function savePurchaseTransaction(values, isEditing) {
    const timestamp = new Date().toISOString();
    const current = isEditing ? purchaseTransactions.find((record) => record.id === values.id) : null;
    const result = current
      ? updatePurchaseTransactionRecord(current, values, timestamp)
      : createPurchaseTransactionRecord(values, crypto.randomUUID(), timestamp);
    if (result.errors.length) return { ok: false, errors: result.errors };
    const nextTransactions = current
      ? purchaseTransactions.map((record) => (record.id === current.id ? result.record : record))
      : [result.record, ...purchaseTransactions];
    if (!persistAll(items, expenses, purchaseRecords, evidenceRecords, eigenbelege, nextTransactions, purchaseAllocations)) return { ok: false, errors: ["Purchase could not be persisted."] };
    return { ok: true, record: result.record };
  }

  function deletePurchaseTransaction(transactionId) {
    const next = deletePurchaseTransactionData(transactionId, { transactions: purchaseTransactions, allocations: purchaseAllocations, items, evidenceRecords });
    persistAll(next.items, expenses, purchaseRecords, next.evidenceRecords, eigenbelege, next.transactions, next.allocations);
  }

  function addPurchaseAllocations(transactionId, itemIds) {
    const timestamp = new Date().toISOString();
    const existingItemIds = new Set(purchaseAllocations.filter((record) => record.purchaseTransactionId === transactionId).map((record) => record.itemId));
    const newRecords = itemIds
      .filter((itemId) => !existingItemIds.has(itemId))
      .map((itemId) => items.find((item) => item.id === itemId))
      .filter(Boolean)
      .map((item) => createPurchaseAllocationRecord(transactionId, item, crypto.randomUUID(), timestamp))
      .filter((result) => result.errors.length === 0)
      .map((result) => result.record);
    if (!newRecords.length) return;
    persistAll(items, expenses, purchaseRecords, evidenceRecords, eigenbelege, purchaseTransactions, [...purchaseAllocations, ...newRecords]);
  }

  function savePurchaseAllocation(values) {
    const current = purchaseAllocations.find((record) => record.id === values.id);
    if (!current) return { ok: false, errors: ["Allocation was not found."] };
    const result = updatePurchaseAllocationRecord(current, values, new Date().toISOString());
    if (result.errors.length) return { ok: false, errors: result.errors };
    const nextAllocations = purchaseAllocations.map((record) => (record.id === current.id ? result.record : record));
    if (!persistAll(items, expenses, purchaseRecords, evidenceRecords, eigenbelege, purchaseTransactions, nextAllocations)) return { ok: false, errors: ["Allocation could not be persisted."] };
    return { ok: true, record: result.record };
  }

  function unlinkPurchaseAllocation(allocationId) {
    persistAll(items, expenses, purchaseRecords, evidenceRecords, eigenbelege, purchaseTransactions, removePurchaseAllocation(allocationId, purchaseAllocations));
  }

  function savePurchaseEvidence(values, transactionId, editingEvidenceId) {
    const timestamp = new Date().toISOString();
    const current = editingEvidenceId ? evidenceRecords.find((record) => record.id === editingEvidenceId) : null;
    const result = current
      ? updateTransactionEvidenceRecord(current, values, timestamp)
      : createTransactionEvidenceRecord(values, transactionId, crypto.randomUUID(), timestamp);
    if (result.errors.length) return { ok: false, errors: result.errors };
    const nextEvidenceRecords = current
      ? evidenceRecords.map((record) => (record.id === current.id ? result.record : record))
      : [result.record, ...evidenceRecords];
    if (!persistAll(items, expenses, purchaseRecords, nextEvidenceRecords, eigenbelege, purchaseTransactions, purchaseAllocations)) return { ok: false, errors: ["Document metadata could not be persisted."] };
    return { ok: true, record: result.record };
  }

  function createPurchaseWithItems(transactionDraft, stockRows, requireBalanced) {
    const prepared = preparePurchaseWithItems({
      transactionDraft,
      stockRows,
      requireBalanced,
      generateId: () => crypto.randomUUID(),
      timestamp: new Date().toISOString(),
    });
    if (!prepared.ok) return prepared;
    const nextItems = [...prepared.items, ...items];
    const nextTransactions = [prepared.transaction, ...purchaseTransactions];
    const nextAllocations = [...prepared.allocations, ...purchaseAllocations];
    if (!persistAll(nextItems, expenses, purchaseRecords, evidenceRecords, eigenbelege, nextTransactions, nextAllocations)) {
      return { ...prepared, ok: false, errors: ["Purchase and items could not be persisted."] };
    }
    return prepared;
  }

  function generateDraftEigenbeleg(itemId) {
    const item = items.find((entry) => entry.id === itemId);
    if (!item) return;
    if (item.stockIntakeVersion && (!item.purchaseDate || String(item.purchasePrice??"").trim()==="")) {setToastMessage("Record the actual acquisition date and cost before creating a self-receipt.");return;}
    const draft = {
      ...createDraftEigenbelegForItem(item, purchaseRecords, evidenceRecords),
      id: crypto.randomUUID(),
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    };
    const existingDraft = eigenbelege.find((entry) => entry.itemId === itemId && ["draft", "Draft"].includes(entry.status));
    const persistedDraft = existingDraft ? { ...draft, id: existingDraft.id, createdAt: existingDraft.createdAt || draft.createdAt } : draft;
    const nextEigenbelege = existingDraft
      ? eigenbelege.map((entry) => (entry.id === existingDraft.id ? persistedDraft : entry))
      : [persistedDraft, ...eigenbelege];
    if (!persistEigenbelege(nextEigenbelege)) return;
    setDraftEigenbelegForm(draftEigenbelegEditorSnapshot(persistedDraft));
    setDraftEigenbelegBaseline(draftEigenbelegEditorSnapshot(persistedDraft));
    setToastMessage("Draft Eigenbeleg generated.");
  }

  function regenerateDraftEigenbeleg(itemId) {
    const item = items.find((entry) => entry.id === itemId);
    const existingDraft = eigenbelege.find((entry) => entry.itemId === itemId && ["draft", "Draft"].includes(entry.status));
    if (!item || !existingDraft) return;
    if (item.stockIntakeVersion && (!item.purchaseDate || String(item.purchasePrice??"").trim()==="")) {setToastMessage("Record the actual acquisition date and cost before creating a self-receipt.");return;}
    const draft = {
      ...createDraftEigenbelegForItem(item, purchaseRecords, evidenceRecords),
      id: existingDraft.id,
      createdAt: existingDraft.createdAt,
      updatedAt: new Date().toISOString(),
    };
    const nextEigenbelege = eigenbelege.map((entry) => (entry.id === existingDraft.id ? draft : entry));
    if (!persistEigenbelege(nextEigenbelege)) return;
    setDraftEigenbelegForm({
      id: draft.id,
      reasonNoReceipt: draft.reasonNoReceipt,
      sellerDescription: draft.sellerDescription,
      acquisitionDescription: draft.acquisitionDescription,
    });
    setDraftEigenbelegBaseline(draftEigenbelegEditorSnapshot(draft));
    setToastMessage("Draft Eigenbeleg regenerated.");
  }

  function saveDraftEigenbeleg() {
    const existingDraft = eigenbelege.find((entry) => entry.id === currentDraftEigenbeleg?.id && ["draft", "Draft"].includes(entry.status));
    if (!existingDraft) return;
    const updatedDraft = normalizeEigenbeleg({
      ...existingDraft,
      reasonNoReceipt: draftEigenbelegValues.reasonNoReceipt,
      sellerDescription: draftEigenbelegValues.sellerDescription,
      acquisitionDescription: draftEigenbelegValues.acquisitionDescription,
      updatedAt: new Date().toISOString(),
    });
    const nextEigenbelege = eigenbelege.map((entry) => (entry.id === updatedDraft.id ? updatedDraft : entry));
    if (!persistEigenbelege(nextEigenbelege)) return;
    setDraftEigenbelegForm(draftEigenbelegEditorSnapshot(updatedDraft));
    setDraftEigenbelegBaseline(draftEigenbelegEditorSnapshot(updatedDraft));
    setToastMessage("Draft Eigenbeleg saved.");
  }

  function saveCurrentItem() {
    const errors = [];
    if (!form.name.trim()) errors.push("Enter an item name.");
    const amount = parseIntakeMoney(form.purchasePrice);
    const proofAmount = parseIntakeMoney(form.proofAmount);
    if (!amount.ok && form.purchasePrice !== itemEditorBaseline?.purchasePrice) errors.push("Purchase cost must be blank or a non-negative EUR amount, e.g. 12,50.");
    if (!proofAmount.ok && form.proofAmount !== itemEditorBaseline?.proofAmount) errors.push("Proof amount must be blank or a valid non-negative EUR amount.");
    if (!validIntakeDate(form.purchaseDate) && form.purchaseDate !== itemEditorBaseline?.purchaseDate) errors.push("Enter a real acquisition date no later than today.");
    const proofChanged = ["hasReceipt","proofStoredExternally","proofType","proofFileName","proofFolderLocation"].some(key => form[key] !== itemEditorBaseline?.[key]);
    if ((proofChanged || form.stockIntakeVersion) && (form.hasReceipt==="Yes" || form.proofStoredExternally==="Yes") && !String(form.proofFileName||"").trim() && !String(form.proofFolderLocation||"").trim() && !form.proofImageDataUrl) errors.push("Record where proof can be found before marking it available.");
    setItemSaveErrors(errors);
    if (errors.length) return;
    const cleanLanguage = normalizeListingLanguageValue(form);
    const clean = {
      ...form,
      name: form.name.trim(),
      purchasePrice: form.purchasePrice !== itemEditorBaseline?.purchasePrice && amount.ok ? amount.value : form.purchasePrice,
      proofAmount: form.proofAmount !== itemEditorBaseline?.proofAmount && proofAmount.ok ? proofAmount.value : form.proofAmount,
      ...(form.stockWorkflow && form.status !== itemEditorBaseline?.status && ["Draft","Listed"].includes(form.status) ? {stockWorkflow:{...form.stockWorkflow,listing:form.status==="Listed"?"listed":"draft"}} : {}),
      classification: form.classification || DEFAULT_CLASSIFICATION,
      ebayFeeMode: form.ebayFeeMode || DEFAULT_EBAY_FEE_MODE,
      language: cleanLanguage,
      listingLanguage: languageLabel(cleanLanguage),
      sizeSpecs: form.sizeSpecs || form.measurements || "",
      measurements: form.measurements || form.sizeSpecs || "",
      includedAccessories: form.includedAccessories,
      researchedLowPrice: form.researchedLowPrice || form.priceResearchLow || "",
      researchedMidPrice: form.researchedMidPrice || form.priceResearchMid || "",
      researchedHighPrice: form.researchedHighPrice || form.priceResearchHigh || "",
      priceResearchLow: form.priceResearchLow || form.researchedLowPrice || "",
      priceResearchMid: form.priceResearchMid || form.researchedMidPrice || "",
      priceResearchHigh: form.priceResearchHigh || form.researchedHighPrice || "",
      photoChecklist: normalizeBooleanRecord(form.photoChecklist, defaultPhotoChecklist),
      defectDisclosure: normalizeBooleanRecord(form.defectDisclosure, defaultDefectDisclosure),
      estimatedEbayFee: form.ebayFeeMode === "Business Estimate" ? String(ebayBaseFee(form)) : form.estimatedEbayFee,
      priceResearchUpdatedAt: form.researchQuery || form.priceResearchLow || form.priceResearchMid || form.priceResearchHigh || form.researchedLowPrice || form.researchedMidPrice || form.researchedHighPrice || form.chosenListingPrice || form.priceResearchNotes
        ? new Date().toISOString()
        : form.priceResearchUpdatedAt,
    };
    if (clean.stockWorkflow?.listing === "unlisted" && clean.status === "Draft" && hasListingDraft(clean)) clean.stockWorkflow={...clean.stockWorkflow,listing:"draft"};
    const next = editingId
      ? items.map((item) => (item.id === editingId ? { ...item, ...clean } : item))
      : [{ id: crypto.randomUUID(), ...clean }, ...items];
    if (!persist(next)) return;
    closeItemEditorUnconditionally();
  }

  function saveItem(e) {
    e.preventDefault();
    saveCurrentItem();
  }

  function updateQuickProofStatus(value) {
    if (value === "Proof available") {
      setForm({ ...form, hasReceipt: "Yes", receiptType: "Shop receipt", proofType: "Shop receipt" });
    } else if (value === "External proof recorded") {
      setForm({ ...form, hasReceipt: "Yes", proofStoredExternally: "Yes", receiptType: "Shop receipt", proofType: form.proofType && form.proofType !== "Eigenbeleg" ? form.proofType : "Shop receipt" });
    } else if (value === "Eigenbeleg needed") {
      setForm({ ...form, hasReceipt: "No", receiptType: "Eigenbeleg needed", proofType: "Eigenbeleg", proofStoredExternally:"No" });
    } else {
      setForm({ ...form, hasReceipt: "No", receiptType: "", proofType: "", proofStoredExternally: "No" });
    }
  }

  function openPersistedItemEditor(item, workflowSection = "item") {
    setItemSaveErrors([]);
    const normalized = normalizeItem(item);
    const title = normalized.ebayTitle || normalized.listingTitle || "";
    const openedForm = { ...normalized, researchQuery: normalized.researchQuery || title };
    const draftEigenbeleg = eigenbelege.find((entry) => entry.itemId === item.id && ["draft", "Draft"].includes(entry.status));
    setForm(openedForm);
    setItemEditorBaseline(createItemEditorBaseline(openedForm));
    setDraftEigenbelegBaseline(draftEigenbelegEditorSnapshot(draftEigenbeleg));
    setDraftEigenbelegForm(draftEigenbelegEditorSnapshot(draftEigenbeleg) || { id: "", reasonNoReceipt: "", sellerDescription: "", acquisitionDescription: "" });
    setSearchQueryManuallyEdited(Boolean(normalized.researchQuery && normalized.researchQuery !== title));
    setEditingId(item.id);
    setAdvancedFeesOpen(false);
    setItemFormOpen(true);
    setActiveWorkflowSection(workflowSection);
  }

  function editItem(item, workflowSection = "item") {
    const openItem = () => openPersistedItemEditor(item, workflowSection);
    if (editingId || itemFormOpen) requestItemEditorReplacement(openItem);
    else openItem();
  }

  function establishNewItemEditor(prefill = {}) {
    const openedForm = newStockIntake(prefill);
    setItemSaveErrors([]);
    setForm(openedForm);
    setItemEditorBaseline(createItemEditorBaseline(Object.keys(prefill).length ? newStockIntake() : openedForm));
    setDraftEigenbelegBaseline(null);
    setDraftEigenbelegForm({ id: "", reasonNoReceipt: "", sellerDescription: "", acquisitionDescription: "" });
    setEditingId(null);
    setAdvancedFeesOpen(false);
    setSearchQueryManuallyEdited(false);
    setItemFormOpen(true);
    setActiveWorkflowSection("item");
  }

  function saveStockIntake({confirmedToken,openListing}) {
    const result = prepareStockIntake(form,{items,confirmedToken,id:crypto.randomUUID(),openListing});
    if (result.errors.length || !result.item) { setItemSaveErrors(result.errors); return false; }
    const createdItem = normalizeItem(result.item);
    if (!persist([createdItem,...items])) return false;
    closeItemEditorUnconditionally();
    setActiveTab("stock");
    setStockIntakeFocus({id:createdItem.id,queue:createdItem.status==="personal_collection"?"collection":openListing?"draft":"unlisted"});
    setQuickAddItem({purchaseDate:"",name:"",sourceName:"",purchasePrice:"",classification:DEFAULT_CLASSIFICATION});
    setToastMessage("Stock item saved.");
    if (openListing && createdItem.status !== "personal_collection") openPersistedItemEditor(createdItem,"listing");
    return true;
  }

  function openNewItemEditor() {
    if (editingId || itemFormOpen) requestItemEditorReplacement(establishNewItemEditor);
    else establishNewItemEditor();
  }

  function createQuickLedgerItem() {
    const seed={name:quickAddItem.name,sourceName:quickAddItem.sourceName,purchasePrice:quickAddItem.purchasePrice,purchaseDate:quickAddItem.purchaseDate};
    const open=()=> {
      establishNewItemEditor(seed);
      const ready={...newStockIntake(seed),purchasePrice:seed.purchasePrice,purchaseDate:seed.purchaseDate,sourceName:seed.sourceName};
      setForm(ready);
      setItemEditorBaseline(createItemEditorBaseline(newStockIntake()));
    };
    if (editingId || itemFormOpen) requestItemEditorReplacement(open);
    else open();
  }
  function createGptImportedItem(proposedItem) {
    const open=()=>establishNewItemEditor(proposedItem);
    if (editingId || itemFormOpen) requestItemEditorReplacement(open);
    else open();
    setActiveTab("stock");
    setToastMessage("GPT details reviewed. Complete Stock Intake before saving.");
    return true;
  }
  function closeItemEditorUnconditionally() {
    setEditingId(null);
    setForm(emptyItem);
    setItemSaveErrors([]);
    setItemEditorBaseline(null);
    setDraftEigenbelegBaseline(null);
    setDraftEigenbelegForm({ id: "", reasonNoReceipt: "", sellerDescription: "", acquisitionDescription: "" });
    setSearchQueryManuallyEdited(false);
    setItemFormOpen(false);
    setUnsavedChangesOpen(false);
    pendingItemEditorActionRef.current = null;
  }

  function requestCloseItemEditor() {
    if (itemEditorIsDirty || draftEigenbelegIsDirty) {
      pendingItemEditorActionRef.current = null;
      setUnsavedChangesOpen(true);
      return;
    }
    closeItemEditorUnconditionally();
  }

  function requestItemEditorReplacement(action) {
    if (itemEditorIsDirty || draftEigenbelegIsDirty) {
      pendingItemEditorActionRef.current = action;
      setUnsavedChangesOpen(true);
      return;
    }
    closeItemEditorUnconditionally();
    action();
  }

  function keepEditingItem() {
    pendingItemEditorActionRef.current = null;
    setUnsavedChangesOpen(false);
  }

  function discardItemEditorChanges() {
    const pendingAction = pendingItemEditorActionRef.current;
    closeItemEditorUnconditionally();
    pendingAction?.();
  }

  function openStockQueue(section, issueFilter = "All items", status = "All statuses") {
    setActiveTab("stock");
    setStockSection(section);
    setShowStockDetails(section !== "all" || issueFilter !== "All items" || status !== "All statuses");
    setInventorySearch("");
    setInventoryIssueFilter(issueFilter);
    setInventoryStatus(status);
    setInventoryCategory("All categories");
    setInventoryClassification("All classifications");
    setInventoryTimelineMonth("");
  }

  function openSalesQueue(panel = null) {
    const panelKey = typeof panel === "string" ? panel : null;
    setShowSalesDetails(Boolean(panelKey));
    setActiveTab("sales");
    setSalesEditItemId(null);
    setActiveSalesPanel({
      awaitingShipment: "sold_items",
      shippedItems: "sold_items",
      completedSales: "completed_sales",
      problemItems: "returns_refunds",
    }[panelKey] || panelKey);
  }

  function openGptItemImport() {
    setActiveTab("stock");
    setShowStockDetails(true);
    setGptItemImportOpen(true);
  }

  function openFinanceQueue(section) {
    setActiveTab("finance");
    setFinanceSection(section);
    setActiveFinancePanel({
      thisMonth: "monthly_closing",
      taxRecords: "tax_records",
      reconciliation: "ebay_reconciliation",
      expenses: "expense_manager",
      yearEnd: "year_end",
    }[section] || section);
  }

  function deleteItem(id) {
    const item = items.find((entry) => entry.id === id);
    if (!item) return;
    if (!window.confirm(`Delete "${item.name || "this item"}" permanently? The item will be removed, but finalized Eigenbelege, purchase records, and evidence records will remain.`)) return;
    const nextItems = items.filter((entry) => entry.id !== id);
    const nextEigenbelege = eigenbelege.filter((entry) => entry.itemId !== id || !["draft", "Draft"].includes(entry.status));
    if (!persistAll(nextItems, expenses, purchaseRecords, evidenceRecords, nextEigenbelege)) return;
    if (editingId === id || form.id === id) closeItemEditorUnconditionally();
    setToastMessage("Item deleted. Draft Eigenbelege removed.");
  }

  function moveItemToPersonalCollection() {
    if (!form.id) {
      setForm({ ...form, status: "personal_collection" });
      return;
    }
    const nextItems = items.map((item) => (item.id === form.id ? { ...item, status: "personal_collection" } : item));
    if (!persist(nextItems)) return;
    setForm({ ...form, status: "personal_collection" });
    setItemEditorBaseline((baseline) => updateItemEditorBaselineField(baseline, "status", "personal_collection"));
    setToastMessage("Moved to Personal Collection.");
  }

  function moveItemToPersonalCollectionById(id) {
    updateItemStatus(id, "personal_collection");
    setToastMessage("Moved to Personal Collection.");
  }

  function saveExpense(e) {
    e.preventDefault();
    if (!expenseForm.description.trim() || !expenseForm.amount) return;
    const timestamp = new Date().toISOString();
    const current = editingExpenseId ? expenses.find((expense) => expense.id === editingExpenseId) : null;
    const clean = normalizeExpense({ ...expenseForm, id: current?.id || crypto.randomUUID(), description: expenseForm.description.trim(), createdAt: current?.createdAt || timestamp, updatedAt: timestamp });
    const nextExpenses = editingExpenseId
      ? expenses.map((expense) => (expense.id === editingExpenseId ? { ...expense, ...clean } : expense))
      : [{ id: crypto.randomUUID(), ...clean }, ...expenses];
    if (!persistExpenses(nextExpenses)) return;
    setExpenseForm(emptyExpense);
    setEditingExpenseId(null);
  }

  function editExpense(expense) {
    setExpenseForm({ ...emptyExpense, ...expense });
    setEditingExpenseId(expense.id);
  }

  function deleteExpense(id) {
    const expense = expenses.find((entry) => entry.id === id);
    if (!expense || !window.confirm(`Delete expense "${expense.description || "this record"}"? Linked evidence records will be preserved.`)) return;
    persistExpenses(expenses.filter((entry) => entry.id !== id));
  }

  function saveExpenseEvidence(values, expenseId, editingEvidenceId = "") {
    const timestamp = new Date().toISOString();
    const current = editingEvidenceId ? evidenceRecords.find((record) => record.id === editingEvidenceId && record.expenseId === expenseId) : null;
    const result = current
      ? updateExpenseEvidenceRecord(current, values, timestamp)
      : createExpenseEvidenceRecord(values, expenseId, crypto.randomUUID(), timestamp);
    if (result.errors.length) return { ok: false, errors: result.errors };
    const nextEvidenceRecords = current
      ? evidenceRecords.map((record) => (record.id === current.id ? result.record : record))
      : [result.record, ...evidenceRecords];
    const nextExpenses = expenses.map((expense) => expense.id === expenseId
      ? normalizeExpense({ ...expense, evidenceIds: Array.from(new Set([...(expense.evidenceIds || []), result.record.id])), updatedAt: timestamp })
      : expense);
    if (!persistAll(items, nextExpenses, purchaseRecords, nextEvidenceRecords)) return { ok: false, errors: ["Evidence could not be persisted."] };
    setExpenseForm((currentForm) => currentForm.id === expenseId ? { ...currentForm, evidenceIds: Array.from(new Set([...(currentForm.evidenceIds || []), result.record.id])) } : currentForm);
    return { ok: true, record: result.record };
  }

  function updateItemStatus(id, status) {
    persist(items.map((item) => (item.id === id ? { ...item, status } : item)));
  }

  function updateItemField(id, field, value) {
    persist(items.map((item) => (item.id === id ? { ...item, [field]: value } : item)));
  }

  function updateItemFields(id, fields) {
    persist(items.map((item) => (item.id === id ? { ...item, ...fields } : item)));
  }

  function startStockColumnResize(key, event) {
    event.preventDefault();
    event.stopPropagation();
    stockColumnResizeRef.current = {
      key,
      startX: event.clientX,
      startWidth: stockColumnWidths[key],
    };
    setResizingColumnKey(key);
  }

  function resetStockColumnWidths() {
    setStockColumnWidths(DEFAULT_STOCK_COLUMN_WIDTHS);
  }

  function stockResizeHandle(key) {
    return (
      <span
        role="separator"
        aria-label={`Resize ${STOCK_COLUMN_LABEL_MAP[key]} column`}
        aria-orientation="vertical"
        onMouseDown={(event) => startStockColumnResize(key, event)}
        className={`absolute right-0 top-0 h-full w-2 cursor-col-resize border-r transition ${resizingColumnKey === key ? "border-[#b7412e] bg-[#b7412e]/15" : "border-transparent hover:border-[#b7412e]/40 hover:bg-[#b7412e]/10"}`}
      />
    );
  }

  function updateItemProofStatus(id, value) {
    persist(items.map((item) => {
      if (item.id !== id) return item;
      if (value === "OK") return { ...item, hasReceipt: "Yes", receiptType: item.receiptType || "Shop receipt", proofType: item.proofType || "Shop receipt" };
      if (value === "Eigenbeleg") return { ...item, hasReceipt: "No", receiptType: "Eigenbeleg needed", proofType: "Eigenbeleg", proofStoredExternally: "No" };
      return { ...item, hasReceipt: "No", receiptType: "", proofType: "", proofStoredExternally: "No", proofFileName: "", proofFolderLocation: "", proofImageDataUrl: "", proofNotes: "" };
    }));
  }

  function duplicateItem(item) {
    const seed={name:item.name,brand:item.brand,model:item.model,category:item.category};
    const open=()=>establishNewItemEditor(seed);
    if (editingId || itemFormOpen) requestItemEditorReplacement(open);
    else open();
  }

  function exportJson() {
    if (startupLoadWarning) { setBackupMessage("Export blocked: existing data could not be loaded. Original storage is preserved."); return; }
    const data = JSON.stringify(createBackup({items, expenses, purchaseRecords: normalizePurchaseRecords(purchaseRecords), purchaseTransactions: normalizePurchaseTransactions(purchaseTransactions), purchaseAllocations: normalizePurchaseAllocations(purchaseAllocations), evidenceRecords: normalizeEvidenceRecords(evidenceRecords), eigenbelege: normalizeEigenbelege(eigenbelege), normalizedEbayRecords, ebayMappingProfiles, ebayImportBatches}), null, 2);
    const blob = new Blob([data], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `reseller-it-backup-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(url);
  }

  async function importBackupJson(e) {
    const file = e.target.files?.[0];
    e.target.value = "";
    setBackupMessage("");

    if (!file) return;
    if (!file.name.toLowerCase().endsWith(".json")) {
      setBackupMessage("Import failed: please choose a JSON backup file.");
      return;
    }

    try {
      const parsed = JSON.parse(await file.text());

      const normalizedData = prepareBackupRestore(parsed, ebayImportBatches);
      const nextItems = normalizedData.items;
      const nextExpenses = normalizedData.expenses;
      const nextPurchaseRecords = normalizedData.purchaseRecords;
      const nextPurchaseTransactions = normalizedData.purchaseTransactions;
      const nextPurchaseAllocations = normalizedData.purchaseAllocations;
      const nextEvidenceRecords = normalizedData.evidenceRecords;
      const nextEigenbelege = normalizedData.eigenbelege;
      const nextNormalizedEbayRecords = normalizeEbayImportRecords(normalizedData.normalizedEbayRecords);
      const nextEbayMappingProfiles = normalizeEbayMappingProfiles(normalizedData.ebayMappingProfiles);
      const ok = window.confirm(`Restore this ResellIt backup?\n\nCurrent records will be replaced with ${nextItems.length} items, ${nextExpenses.length} expenses and ${normalizedData.ebayImportBatches.length} eBay report batches. Export a current backup first if you need to keep existing records.`);
      if (!ok) {
        setBackupMessage("Import cancelled.");
        return;
      }

      if (!persistAll(nextItems, nextExpenses, nextPurchaseRecords, nextEvidenceRecords, nextEigenbelege, nextPurchaseTransactions, nextPurchaseAllocations, nextNormalizedEbayRecords, nextEbayMappingProfiles, normalizedData.ebayImportBatches, true)) return;
      setActiveEbayBatchId("");
      setStartupLoadWarning("");
      closeItemEditorUnconditionally();
      setExpenseForm(emptyExpense);
      setEditingExpenseId(null);
      setBackupMessage(`Import complete: restored ${nextItems.length} items and ${nextExpenses.length} expenses.`);
    } catch (error) {
      setBackupMessage(`Import failed: ${error.message || "could not read or parse this JSON file."}`);
    }
  }

  function exportMonthlyClosingJson() {
    const data = JSON.stringify({ type: "RESELLIT_MONTHLY_CLOSING", version: 1, month: closingMonth, summary: monthlyClosing, exportedAt: new Date().toISOString() }, null, 2);
    const blob = new Blob([data], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `resellit-monthly-closing-${closingMonth}.json`;
    a.click();
    URL.revokeObjectURL(url);
  }

  async function handleCsvUpload(e) {
    const file = e.target.files?.[0];
    setCsvError("");

    if (!file) return;
    if (!file.name.toLowerCase().endsWith(".csv")) {
      setCsvPreview(null);
      setCsvError("Please choose a CSV file.");
      return;
    }

    try {
      const text = await file.text();
      if ((text.includes("Verkaufsprotokollnummer") && text.includes("Verkauft für")) || (text.includes("Datum der Transaktionserstellung") && text.includes("Transaktionsbetrag (inkl. Kosten)"))) { setCsvPreview(null); setCsvError("German eBay report detected. Use the native orders + payment importer above."); return; }
      const parsed = parseEbayCsv(text);
      if (!parsed.columns.length) {
        setCsvPreview(null);
        setCsvError("The CSV file did not contain any rows.");
        return;
      }
      setCsvPreview({ ...parsed, fileName: file.name });
      setEbayColumnMappings(suggestEbayMappings(parsed.columns).mappings);
    } catch {
      setCsvPreview(null);
      setCsvError("Could not read this CSV file locally.");
    }
  }

  function saveCsvBatch() {
    if (!csvPreview) return;
    const batchId = crypto.randomUUID();
    const importedAt = new Date().toISOString();
    const nextBatch = {
      id: batchId,
      month: importMonth,
      sourceFileName: csvPreview.fileName,
      importedAt,
      columns: csvPreview.columns,
      rows: csvPreview.rows,
    };
    let nextRecords = mapEbayRows({ rows: csvPreview.rows, mappings: ebayColumnMappings, batchId, sourceFileName: csvPreview.fileName, importedAt, idFactory: () => crypto.randomUUID() });
    nextRecords = markEbayDuplicates(addMatchSuggestions(nextRecords, items), normalizedEbayRecords);
    if (!persistAll(items, expenses, purchaseRecords, evidenceRecords, eigenbelege, purchaseTransactions, purchaseAllocations, [...nextRecords, ...normalizedEbayRecords], ebayMappingProfiles, [nextBatch, ...ebayImportBatches])) return;
    setActiveEbayBatchId(batchId);
    setCsvPreview(null);
    setCsvError("");
  }

  function deleteCsvBatch(id) {
    if (!window.confirm("Delete this eBay import batch? Inventory and sales items will not be changed.")) return;
    if (ebayImportBatches.some(batch => batch.id === id && batch.nativeKind === NATIVE_EBAY_KIND)) return;
    const nextRecords = normalizedEbayRecords.filter((record) => record.batchId !== id);
    if (!persistAll(items, expenses, purchaseRecords, evidenceRecords, eigenbelege, purchaseTransactions, purchaseAllocations, nextRecords, ebayMappingProfiles, ebayImportBatches.filter((batch) => batch.id !== id))) return;
    if (activeEbayBatchId === id) setActiveEbayBatchId("");
  }

  function updateEbayReviewRecord(id, changes) {
    const next = normalizedEbayRecords.map((record) => record.id === id ? { ...record, ...changes } : record);
    persistAll(items, expenses, purchaseRecords, evidenceRecords, eigenbelege, purchaseTransactions, purchaseAllocations, next, ebayMappingProfiles);
  }

  function openEbaySalePosting(record, item) {
    const comparisons = ebaySalePostingReview(record, item);
    setEbaySalePostingReviewState({
      recordId: record.id,
      itemId: item.id,
      selectedFields: Object.fromEntries(comparisons.map((comparison) => [comparison.field, comparison.defaultSelected])),
      markSold: ["Draft", "Listed"].includes(item.status),
    });
  }

  function commitEbaySalePosting() {
    if (!ebaySalePostingReviewState) return;
    const record = normalizedEbayRecords.find((entry) => entry.id === ebaySalePostingReviewState.recordId);
    const item = items.find((entry) => entry.id === ebaySalePostingReviewState.itemId);
    const prepared = prepareEbaySalePosting(record, item, ebaySalePostingReviewState.selectedFields, { markSold: ebaySalePostingReviewState.markSold });
    if (prepared.validationErrors.length) return;
    if (!window.confirm(`Apply the selected eBay Sale Details to "${item.name}"? This can affect Sales and Finance summaries.`)) return;
    const nextItems = items.map((entry) => entry.id === item.id ? { ...entry, ...prepared.proposedItemPatch } : entry);
    const selected = new Set(prepared.changedFields);
    const unresolvedConflict = prepared.comparisons.some((comparison) => comparison.status === "Different" && !selected.has(comparison.field));
    const remaining = prepared.comparisons.some((comparison) => ["Missing in ResellIt", "Different"].includes(comparison.status) && !selected.has(comparison.field));
    const postingStatus = unresolvedConflict ? "posting_conflict" : remaining ? "partially_posted" : "posted";
    const timestamp = new Date().toISOString();
    const nextRecords = normalizedEbayRecords.map((entry) => entry.id === record.id ? {
      ...entry,
      postingStatus,
      postedAt: timestamp,
      postedItemId: item.id,
      postedFields: Array.from(new Set([...(entry.postedFields || []), ...prepared.changedFields])),
      posting: {
        ...entry.posting,
        sale: { status: postingStatus, postedAt: timestamp, postedFields: Array.from(new Set([...(entry.posting?.sale?.postedFields || entry.postedFields || []), ...prepared.changedFields])) },
        costs: entry.posting?.costs || { status: "not_posted", postedAt: "", postedFields: [] },
      },
    } : entry);
    if (!persistAll(nextItems, expenses, purchaseRecords, evidenceRecords, eigenbelege, purchaseTransactions, purchaseAllocations, nextRecords, ebayMappingProfiles)) return;
    setEbaySalePostingReviewState(null);
    setToastMessage("Selected eBay Sale Details applied.");
  }

  function openEbayCostPosting(record, item) {
    const comparisons = ebayCostPostingReview(record, item);
    setEbayCostPostingReviewState({ recordId: record.id, itemId: item.id, selectedFields: Object.fromEntries(comparisons.map((comparison) => [comparison.field, comparison.defaultSelected])) });
  }

  function commitEbayCostPosting() {
    if (!ebayCostPostingReviewState) return;
    const record = normalizedEbayRecords.find((entry) => entry.id === ebayCostPostingReviewState.recordId);
    const item = items.find((entry) => entry.id === ebayCostPostingReviewState.itemId);
    const prepared = prepareEbayCostPosting(record, item, ebayCostPostingReviewState.selectedFields);
    if (prepared.validationErrors.length) return;
    if (!window.confirm(`Apply the selected eBay fees and shipping values to "${item.name}"? Applying these values will update current ResellIt profit and Finance estimates.`)) return;
    const nextItems = items.map((entry) => entry.id === item.id ? { ...entry, ...prepared.proposedItemPatch } : entry);
    const selected = new Set(prepared.changedFields);
    const unresolvedConflict = prepared.comparisons.some((comparison) => comparison.status === "Different" && !selected.has(comparison.field));
    const remaining = prepared.comparisons.some((comparison) => ["Missing in ResellIt", "Different"].includes(comparison.status) && !selected.has(comparison.field));
    const postingStatus = unresolvedConflict ? "posting_conflict" : remaining ? "partially_posted" : "posted";
    const timestamp = new Date().toISOString();
    const nextRecords = normalizedEbayRecords.map((entry) => entry.id === record.id ? {
      ...entry,
      posting: {
        sale: entry.posting?.sale || { status: entry.postingStatus || "not_posted", postedAt: entry.postedAt || "", postedFields: entry.postedFields || [] },
        costs: { status: postingStatus, postedAt: timestamp, postedFields: Array.from(new Set([...(entry.posting?.costs?.postedFields || []), ...prepared.changedFields])) },
      },
    } : entry);
    if (!persistAll(nextItems, expenses, purchaseRecords, evidenceRecords, eigenbelege, purchaseTransactions, purchaseAllocations, nextRecords, ebayMappingProfiles)) return;
    setEbayCostPostingReviewState(null);
    setToastMessage("Selected eBay fees and shipping values applied.");
  }

  function saveEbayMappingProfile() {
    if (!csvPreview) return;
    const name = window.prompt("Mapping profile name", csvPreview.fileName.replace(/\.csv$/i, ""));
    if (!name?.trim()) return;
    const timestamp = new Date().toISOString();
    const profile = { id: crypto.randomUUID(), name: name.trim(), sourceHeaders: csvPreview.columns, mappings: ebayColumnMappings, createdAt: timestamp, updatedAt: timestamp };
    persistAll(items, expenses, purchaseRecords, evidenceRecords, eigenbelege, purchaseTransactions, purchaseAllocations, normalizedEbayRecords, [profile, ...ebayMappingProfiles]);
  }

  function handleProofImageUpload(e) {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    if (file.size > MAX_LEGACY_PROOF_IMAGE_BYTES) {
      setBackupMessage("Legacy proof image was not attached because it is too large for browser storage. Record a file/folder reference instead.");
      setToastMessage("Proof image too large for browser storage.");
      return;
    }

    const reader = new FileReader();
    reader.onload = () => {
      const proofImageDataUrl = String(reader.result || "");
      if (isLegacyProofImageTooLarge(proofImageDataUrl)) {
        setBackupMessage("Legacy proof image was not attached because it is too large for browser storage. Record a file/folder reference instead.");
        setToastMessage("Proof image too large for browser storage.");
        return;
      }
      setForm({ ...form, proofImageDataUrl, proofImageName: file.name });
    };
    reader.readAsDataURL(file);
  }

  const summary = useMemo(() => {
    const soldPerformance = summarizeSoldPerformance(items);
    const purchaseTotal = items.reduce((sum, item) => sum + number(item.purchasePrice), 0);
    const eigenbeleg = items.filter((item) => item.hasReceipt === "No").length;
    return { purchaseTotal, ...soldPerformance, eigenbeleg };
  }, [items]);

  const complianceSummary = useMemo(() => (
    getComplianceSummary(items, purchaseRecords, evidenceRecords, eigenbelege)
  ), [eigenbelege, evidenceRecords, items, purchaseRecords]);
  const canonicalFieldAudit = useMemo(() => auditCanonicalFieldConflicts(items), [items]);
  const complianceReadinessByItemId = useMemo(() => (
    Object.fromEntries(items.map((item) => [
      item.id,
      getItemTaxReadiness(item, purchaseRecords, evidenceRecords, eigenbelege),
    ]))
  ), [eigenbelege, evidenceRecords, items, purchaseRecords]);
  const complianceIssueQueues = useMemo(() => {
    const entries = items.map((item) => ({
      item,
      readiness: complianceReadinessByItemId[item.id] || getItemTaxReadiness(item, purchaseRecords, evidenceRecords, eigenbelege),
    }));
    return {
      missingPurchaseRecords: entries.filter(({ readiness }) => readiness.issues.includes("purchase_record_missing")).map(({ item }) => item),
      missingEvidence: entries.filter(({ readiness }) => readiness.issues.includes("evidence_missing")).map(({ item }) => item),
      needsEigenbeleg: entries.filter(({ readiness }) => readiness.issues.includes("eigenbeleg_missing")).map(({ item }) => item),
    };
  }, [complianceReadinessByItemId, eigenbelege, evidenceRecords, items, purchaseRecords]);
  const formTaxReadiness = useMemo(() => (
    getItemTaxReadiness(form, purchaseRecords, evidenceRecords, eigenbelege)
  ), [eigenbelege, evidenceRecords, form, purchaseRecords]);
  const currentDraftEigenbeleg = eigenbelege.find((entry) => entry.itemId === form.id && ["draft", "Draft"].includes(entry.status)) || null;
  const currentDraftPurchaseRecord = purchaseRecords.find((record) => record.id === currentDraftEigenbeleg?.purchaseRecordId) || null;
  const draftEigenbelegValues = currentDraftEigenbeleg && draftEigenbelegForm.id === currentDraftEigenbeleg.id
    ? draftEigenbelegForm
    : {
        id: currentDraftEigenbeleg?.id || "",
        reasonNoReceipt: currentDraftEigenbeleg?.reasonNoReceipt || "",
        sellerDescription: currentDraftEigenbeleg?.sellerDescription || "",
        acquisitionDescription: currentDraftEigenbeleg?.acquisitionDescription || "",
      };
  const itemEditorIsDirty = itemEditorHasChanges(form, itemEditorBaseline);
  const draftEigenbelegIsDirty = itemEditorHasChanges(draftEigenbelegValues, draftEigenbelegBaseline);

  useEffect(() => {
    if (!editingId && !itemFormOpen) return undefined;
    function handleKeyDown(event) {
      if (event.key !== "Escape" || unsavedChangesOpen || document.querySelector('[data-item-editor-nested-dialog="true"]')) return;
      if (itemEditorIsDirty || draftEigenbelegIsDirty) {
        pendingItemEditorActionRef.current = null;
        setUnsavedChangesOpen(true);
      } else {
        closeItemEditorUnconditionally();
      }
    }
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [draftEigenbelegIsDirty, editingId, itemEditorIsDirty, itemFormOpen, unsavedChangesOpen]);

  const classificationCounts = useMemo(() => (
    classificationOptions.reduce((counts, classification) => {
      counts[classification] = items.filter((item) => itemClassification(item) === classification).length;
      return counts;
    }, {})
  ), [items]);

  const categoryOptions = useMemo(() => (
    Array.from(new Set(items.map((item) => item.category).filter(Boolean))).sort((a, b) => a.localeCompare(b))
  ), [items]);

  const inventoryHealth = useMemo(() => {
    const activeItems = items.filter(isActiveStockItem);
    const unsoldItems = activeItems.filter((item) => !isSoldStatus(item));
    return {
      totalItems: items.length,
      unsoldInventoryValue: unsoldItems.reduce((sum, item) => sum + number(item.purchasePrice), 0),
      missingProofCount: activeItems.filter(needsProofRecord).length,
      missingPriceResearchCount: activeItems.filter((item) => !hasPriceResearch(item)).length,
      missingListingDraftCount: activeItems.filter((item) => !hasListingDraft(item)).length,
      reviewLaterCount: activeItems.filter((item) => itemClassification(item) === DEFAULT_CLASSIFICATION).length,
    };
  }, [items]);

  const stockDashboard = useMemo(() => {
    const activeItems = items.filter(isActiveStockItem);
    const inStockItems = activeItems.filter((item) => !isSoldStatus(item));
    return {
      totalItems: items.length,
      inStock: inStockItems.length,
      listed: activeItems.filter((item) => itemStatusValue(item) === "Listed").length,
      soldComplete: activeItems.filter((item) => ["Sold", "Complete"].includes(itemStatusValue(item))).length,
      stockCost: inStockItems.reduce((sum, item) => sum + number(item.purchasePrice), 0),
    };
  }, [items]);

  const stockQuickFilterCounts = useMemo(() => {
    const activeItems = items.filter(isActiveStockItem);
    return {
      all: activeItems.length,
      inStock: activeItems.filter((item) => !isSoldStatus(item)).length,
      draft: activeItems.filter((item) => itemStatusValue(item) === "Draft").length,
      listed: activeItems.filter((item) => itemStatusValue(item) === "Listed").length,
      sold: activeItems.filter((item) => itemStatusValue(item) === "Sold").length,
      complete: activeItems.filter((item) => itemStatusValue(item) === "Complete").length,
      returned: activeItems.filter((item) => itemStatusValue(item) === "Returned").length,
    };
  }, [items]);

  const activeStockItems = useMemo(() => items.filter(isActiveStockItem), [items]);

  const todayWorkflow = useMemo(() => ({
    // Retained for disabled legacy views only; manual research is not an active workflow queue.
    toResearch: activeStockItems.filter((item) => !hasPriceResearch(item) && !isSoldStatus(item)),
    readyToList: activeStockItems.filter((item) => !isSoldStatus(item) && listingReadiness(item) === "Ready"),
    soldNotShipped: activeStockItems.filter((item) => itemStatusValue(item) === "Sold"),
    missingProof: activeStockItems.filter(needsProofRecord),
    needsListing: activeStockItems.filter((item) => !hasListingDraft(item) && !isSoldStatus(item)),
  }), [activeStockItems]);

  const salesWorkflow = useMemo(() => {
    const salesItems = activeStockItems.filter(isSoldStatus);
    return {
      items: salesItems,
      soldItems: salesItems.filter((item) => itemStatusValue(item) === "Sold"),
      completedSales: salesItems.filter((item) => itemStatusValue(item) === "Complete"),
      problemItems: salesItems.filter((item) => itemStatusValue(item) === "Returned"),
      counts: {
        Sold: salesItems.filter((item) => itemStatusValue(item) === "Sold").length,
        Complete: salesItems.filter((item) => itemStatusValue(item) === "Complete").length,
        Returned: salesItems.filter((item) => itemStatusValue(item) === "Returned").length,
      },
    };
  }, [activeStockItems]);

  const salesDataGapQueues = useMemo(() => {
    const salesItems = activeStockItems.filter(isSoldStatus);
    return {
      missingSaleDate: salesItems.filter((item) => !item.saleDate),
      missingFinalSalePrice: salesItems.filter((item) => !finalSaleValue(item)),
      missingPlatformFees: salesItems.filter((item) => (item.buyerPlatform || "ebay") === "ebay" && !platformFees(item)),
      missingActualShippingCost: salesItems.filter((item) => !actualShippingValue(item) && (shippingChargedValue(item) || item.shippedDate)),
      missingRefundReason: salesItems.filter((item) => number(item.refundAmount) > 0 && !String(item.refundReason || "").trim()),
    };
  }, [activeStockItems]);

  const salesProfitReviewQueues = useMemo(() => {
    const salesItems = activeStockItems.filter(isSoldStatus);
    return {
      negativeProfit: salesItems.filter((item) => itemProfitValue(item) < 0),
      missingFeeShippingData: salesItems.filter((item) => !platformFees(item) || !actualShippingValue(item)),
      highCostOutliers: salesItems.filter((item) => actualShippingValue(item) + packagingCostValue(item) > shippingChargedValue(item) && actualShippingValue(item) + packagingCostValue(item) > 0),
    };
  }, [activeStockItems]);

  const inventoryManagerItems = useMemo(() => {
    const query = inventorySearch.trim().toLowerCase();
    const filteredItems = items.filter((item) => {
      const searchText = [item.name, item.category, item.ebayTitle, item.sourceName, item.sourceLocation, item.listingTitle].join(" ").toLowerCase();
      if (query && !searchText.includes(query)) return false;
      if (!isActiveStockItem(item) && !query && inventoryStatus !== "personal_collection") return false;
      if (inventoryClassification !== "All classifications" && itemClassification(item) !== inventoryClassification) return false;
      if (inventoryStatus === "In Stock" && (!isActiveStockItem(item) || isSoldStatus(item))) return false;
      if (inventoryStatus !== "All statuses" && inventoryStatus !== "In Stock" && itemStatusValue(item) !== inventoryStatus) return false;
      if (inventoryCategory !== "All categories" && item.category !== inventoryCategory) return false;
      if (!["All items", "Sold only", "Unsold only"].includes(inventoryIssueFilter) && !matchesStockIssueFilter(item, inventoryIssueFilter)) return false;
      if (inventoryIssueFilter === "Sold only" && !isSoldStatus(item)) return false;
      if (inventoryIssueFilter === "Unsold only" && isSoldStatus(item)) return false;
      return true;
    });

    return [...filteredItems].sort((a, b) => {
      if (inventorySort === "Oldest purchase date") return String(a.purchaseDate || "").localeCompare(String(b.purchaseDate || ""));
      if (inventorySort === "Highest expected/listing value") return expectedListingValue(b) - expectedListingValue(a);
      if (inventorySort === "Highest final sale price") return finalSaleValue(b) - finalSaleValue(a);
      if (inventorySort === "Highest estimated profit") return itemProfitValue(b) - itemProfitValue(a);
      if (inventorySort === "Missing proof first") return Number(!needsProofRecord(a)) - Number(!needsProofRecord(b));
      return String(b.purchaseDate || "").localeCompare(String(a.purchaseDate || ""));
    });
  }, [inventoryCategory, inventoryClassification, inventoryIssueFilter, inventorySearch, inventorySort, inventoryStatus, items]);

  const stockTimelineItems = useMemo(() => {
    return inventoryManagerItems
      .filter((item) => !inventoryTimelineMonth || inMonth(item.purchaseDate, inventoryTimelineMonth));
  }, [inventoryManagerItems, inventoryTimelineMonth]);

  const stockTimelineGroups = useMemo(() => {
    const groups = new Map();
    stockTimelineItems.forEach((item) => {
      const label = timelineGroupLabel(item.purchaseDate, inventoryTimelineGrouping);
      if (!groups.has(label)) groups.set(label, []);
      groups.get(label).push(item);
    });
    return Array.from(groups.entries());
  }, [inventoryTimelineGrouping, stockTimelineItems]);

  const stockTimelineTotals = useMemo(() => ({
    itemCount: stockTimelineItems.length,
    purchaseTotal: stockTimelineItems.reduce((sum, item) => sum + number(item.purchasePrice), 0),
    listedTotal: stockTimelineItems.reduce((sum, item) => sum + expectedListingValue(item), 0),
    soldTotal: stockTimelineItems.filter(isSoldStatus).reduce((sum, item) => sum + finalSaleValue(item), 0),
    profitTotal: stockTimelineItems.filter(isSoldStatus).reduce((sum, item) => sum + itemProfitValue(item), 0),
    unsoldCount: stockTimelineItems.filter((item) => !isSoldStatus(item)).length,
    missingProofCount: stockTimelineItems.filter(needsProofRecord).length,
  }), [stockTimelineItems]);

  const visibleStockColumnKeys = useMemo(() => {
    return ["item", "date", "purchase", "status", "source", "proof", "listed", "sold", "profit", "edit"];
  }, []);

  const stockTableWidth = visibleStockColumnKeys.reduce((sum, key) => sum + stockColumnWidths[key], 0);

  const stockActiveFilterCount = [
    inventorySearch.trim(),
    inventoryTimelineGrouping !== "Month",
    inventoryClassification !== "All classifications",
    inventoryStatus !== "All statuses",
    inventoryTimelineMonth,
    inventoryCategory !== "All categories",
    inventoryIssueFilter !== "All items",
  ].filter(Boolean).length;
  const activeWorkflowIndex = Math.max(0, workflowSections.findIndex(([key]) => key === activeWorkflowSection));
  const previousWorkflowStep = workflowSections[activeWorkflowIndex - 1];
  const nextWorkflowStep = workflowSections[activeWorkflowIndex + 1];
  const salesEditItem = salesEditItemId ? items.find((item) => item.id === salesEditItemId) : null;
  const salesStatusOptions = ["Sold", "Complete", "Returned"];

  const stockSectionItems = useMemo(() => {
    if (stockSection === "needsAttention") {
      return inventoryManagerItems.filter((item) => isActiveStockItem(item) && (needsProofRecord(item) || !hasListingDraft(item) || itemClassification(item) === DEFAULT_CLASSIFICATION));
    }
    if (stockSection === "readyToList") {
      return inventoryManagerItems.filter((item) => isActiveStockItem(item) && !isSoldStatus(item) && listingReadiness(item) === "Ready");
    }
    return inventoryManagerItems;
  }, [inventoryManagerItems, stockSection]);

  const proofSummary = useMemo(() => ({
    totalItems: items.length,
    proofComplete: items.filter((item) => !needsProofRecord(item)).length,
    missingProof: items.filter(needsProofRecord).length,
    needsEigenbeleg: items.filter(needsEigenbeleg).length,
    externallyStored: items.filter(externallyStoredProof).length,
  }), [items]);

  const receiptRecordGroups = useMemo(() => ({
    complete: items.filter((item) => !needsProofRecord(item)),
    needsAttention: items.filter((item) => needsProofRecord(item) || needsEigenbeleg(item) || itemClassification(item) === DEFAULT_CLASSIFICATION),
    externalFiles: items.filter((item) => externallyStoredProof(item) || item.proofFileName || item.proofFolderLocation),
    expensesMissingNotes: expenses.filter((expense) => expense.receiptAvailable === "No" && !String(expense.receiptNotes || "").trim()),
  }), [expenses, items]);

  const monthlySummary = useMemo(() => {
    const monthlyPurchases = items.filter((item) => inMonth(item.purchaseDate));
    const monthlySales = items.filter((item) => isSoldStatus(item) && inMonth(item.saleDate));
    const purchaseTotal = monthlyPurchases.reduce((sum, item) => sum + number(item.purchasePrice), 0);
    const salesTotal = monthlySales.reduce((sum, item) => sum + finalSaleValue(item) + shippingChargedValue(item), 0);
    const feesTotal = monthlySales.reduce((sum, item) => sum + platformFees(item) + actualShippingValue(item), 0);
    const profit = monthlySales.reduce((sum, item) => sum + itemProfitValue(item), 0);
    return { purchaseTotal, salesTotal, feesTotal, profit };
  }, [items]);

  const dashboardPosition = useMemo(() => {
    const listedItems = activeStockItems.filter((item) => itemStatusValue(item) === "Listed");
    return {
      activeStock: activeStockItems.length,
      stockCost: stockDashboard.stockCost,
      listed: listedItems.length,
      listedValue: listedItems.reduce((sum, item) => sum + expectedListingValue(item), 0),
      soldComplete: salesWorkflow.counts.Sold + salesWorkflow.counts.Complete,
    };
  }, [activeStockItems, salesWorkflow.counts.Complete, salesWorkflow.counts.Sold, stockDashboard.stockCost]);

  const dashboardSalesDataGapCount = useMemo(() => (
    new Set(Object.values(salesDataGapQueues).flat()).size
  ), [salesDataGapQueues]);

  const dashboardRecentPurchases = useMemo(() => (
    [...items]
      .filter((item) => item.purchaseDate)
      .sort((a, b) => String(b.purchaseDate).localeCompare(String(a.purchaseDate)))
      .slice(0, 5)
  ), [items]);

  const dashboardRecentCompletedSales = useMemo(() => (
    [...salesWorkflow.completedSales]
      .filter((item) => item.saleDate)
      .sort((a, b) => String(b.saleDate).localeCompare(String(a.saleDate)))
      .slice(0, 5)
  ), [salesWorkflow.completedSales]);

  const yearlySummary = useMemo(() => {
    const yearlyPurchases = items.filter((item) => inYear(item.purchaseDate));
    const yearlySales = items.filter((item) => isSoldStatus(item) && inYear(item.saleDate));
    const yearlyExpenses = expenses.filter((expense) => inYear(expense.date));
    const purchaseTotal = yearlyPurchases.reduce((sum, item) => sum + number(item.purchasePrice), 0);
    const salesTotal = yearlySales.reduce((sum, item) => sum + finalSaleValue(item) + shippingChargedValue(item), 0);
    const feesTotal = yearlySales.reduce((sum, item) => sum + platformFees(item) + actualShippingValue(item), 0);
    const expenseTotal = yearlyExpenses.reduce((sum, expense) => sum + number(expense.amount), 0);
    const profit = yearlySales.reduce((sum, item) => sum + itemProfitValue(item), 0) - expenseTotal;
    return { purchaseTotal, salesTotal, feesTotal, expenseTotal, profit };
  }, [expenses, items]);

  const yearlyBusinessSummary = useMemo(() => {
    const businessItems = items.filter((item) => itemClassification(item) === "Business Stock / Resale Inventory");
    const yearlyBusinessPurchases = businessItems.filter((item) => inYear(item.purchaseDate));
    const yearlyBusinessSales = businessItems.filter((item) => isSoldStatus(item) && inYear(item.saleDate));
    const purchaseTotal = yearlyBusinessPurchases.reduce((sum, item) => sum + number(item.purchasePrice), 0);
    const salesTotal = yearlyBusinessSales.reduce((sum, item) => sum + finalSaleValue(item) + shippingChargedValue(item), 0);
    const feesTotal = yearlyBusinessSales.reduce((sum, item) => sum + platformFees(item) + actualShippingValue(item), 0);
    const profit = yearlyBusinessSales.reduce((sum, item) => sum + itemProfitValue(item), 0);
    return { purchaseTotal, salesTotal, feesTotal, profit, soldCount: yearlyBusinessSales.length };
  }, [items]);

  const monthlyClosing = (() => {
    const purchasedItems = items.filter((item) => inMonth(item.purchaseDate, closingMonth));
    const soldItems = items.filter((item) => isSoldStatus(item) && inMonth(item.saleDate, closingMonth));
    const monthlyExpenses = expenses.filter((expense) => inMonth(expense.date, closingMonth));
    const activityItems = items.filter((item) => inMonth(item.purchaseDate, closingMonth) || inMonth(item.saleDate, closingMonth));
    const classificationBreakdown = classificationOptions.reduce((counts, classification) => {
      counts[classification] = activityItems.filter((item) => itemClassification(item) === classification).length;
      return counts;
    }, {});
    const salesTotal = soldItems.reduce((sum, item) => sum + finalSaleValue(item), 0);
    const purchaseTotal = purchasedItems.reduce((sum, item) => sum + number(item.purchasePrice), 0);
    const shippingCharged = soldItems.reduce((sum, item) => sum + shippingChargedValue(item), 0);
    const actualShippingCosts = soldItems.reduce((sum, item) => sum + actualShippingValue(item), 0);
    const packagingCosts = soldItems.reduce((sum, item) => sum + packagingCostValue(item), 0);
    const platformFeeTotal = soldItems.reduce((sum, item) => sum + platformFees(item), 0);
    const refundTotal = soldItems.reduce((sum, item) => sum + refundValue(item), 0);
    const expenseTotal = monthlyExpenses.reduce((sum, expense) => sum + number(expense.amount), 0);
    const profitEstimate = soldItems.reduce((sum, item) => sum + itemProfitValue(item), 0) - expenseTotal;
    const grossRevenue = salesTotal + shippingCharged;
    const estimatedProceedsAfterFeesShipping = Math.max(0, grossRevenue - platformFeeTotal - actualShippingCosts);
    const missingProofItems = activityItems.filter(needsProofRecord);
    const reviewItems = activityItems.filter((item) => itemClassification(item) === DEFAULT_CLASSIFICATION);

    return {
      month: closingMonth,
      salesTotal,
      purchaseTotal,
      shippingCharged,
      actualShippingCosts,
      packagingCosts,
      platformFeeTotal,
      refundTotal,
      expenseTotal,
      profitEstimate,
      grossRevenue,
      estimatedProceedsAfterFeesShipping,
      classificationBreakdown,
      missingProofItems,
      reviewItems,
      purchasedCount: purchasedItems.length,
      soldCount: soldItems.length,
      activityCount: activityItems.length,
      expenseCount: monthlyExpenses.length,
    };
  })();

  const taxRecordQueues = useMemo(() => ({
    missingProof: activeStockItems.filter(needsProofRecord),
    eigenbelegNeeded: activeStockItems.filter(needsEigenbeleg),
    expensesWithoutReceiptNote: expenses.filter((expense) => expense.receiptAvailable === "No" && !String(expense.receiptNotes || "").trim()),
    reviewLater: activeStockItems.filter((item) => itemClassification(item) === DEFAULT_CLASSIFICATION),
  }), [activeStockItems, expenses]);

  const purchaseFinanceDiagnostics = useMemo(() => buildPurchaseFinanceDiagnostics({
    purchaseTransactions,
    purchaseAllocations,
    items,
    evidenceRecords,
  }), [evidenceRecords, items, purchaseAllocations, purchaseTransactions]);

  const purchaseCostIssues = purchaseFinanceDiagnostics.costAlignment.filter((entry) => entry.status !== "Aligned");
  const salesIssueCount = new Set(Object.values(salesDataGapQueues).flat()).size;
  const activeEbayRecords = normalizedEbayRecords.filter((record) => record.batchId === activeEbayBatchId && record.nativeKind!==NATIVE_EBAY_KIND);
  const duplicateMappedColumns = Object.values(ebayColumnMappings).filter(Boolean).filter((column, index, values) => values.indexOf(column) !== index);

  const filteredExpenses = useMemo(() => filterExpenses(expenses, {
    month: expenseMonthFilter,
    category: expenseCategoryFilter,
    businessClassification: expenseBusinessClassificationFilter,
    proofStatus: expenseProofFilter,
  }), [expenseBusinessClassificationFilter, expenseCategoryFilter, expenseMonthFilter, expenseProofFilter, expenses]);

  const filteredExpenseTotal = useMemo(() => (
    expenseTotal(filteredExpenses)
  ), [filteredExpenses]);

  const filtered = useMemo(() => {
    const nextItems = (() => {
      if (activeTab === "dashboard") return [];
      if (activeTab === "stock" && stockSection === "needsAttention") return activeStockItems.filter((item) => needsProofRecord(item) || !hasPriceResearch(item) || !hasListingDraft(item) || itemClassification(item) === DEFAULT_CLASSIFICATION);
      if (activeTab === "stock" && stockSection === "readyToList") return activeStockItems.filter((item) => !isSoldStatus(item) && listingReadiness(item) === "Ready");
      if (activeTab === "sales") return activeStockItems.filter((item) => ["Sold", "Complete", "Returned"].includes(itemStatusValue(item)) || isSoldStatus(item));
      if (activeTab === "finance" && financeSection === "taxRecords") return activeStockItems.filter((item) => needsProofRecord(item) || needsEigenbeleg(item) || itemClassification(item) === DEFAULT_CLASSIFICATION);
      return items;
    })();

    return nextItems;
  }, [activeStockItems, activeTab, financeSection, items, stockSection]);

  const eigenbelegText = (item) => `Eigenbeleg / Self-Receipt\n\nDate: ${item.proofDate || item.purchaseDate}\nItem: ${item.name}\nClassification: ${itemClassification(item)}\nSource: ${item.sourceType} - ${item.sourceName || "private seller"}\nLocation: ${item.sourceLocation}\nPurchase price / proof amount: ${money(item.proofAmount || item.purchasePrice)}\nPayment method: ${item.paymentMethod}\nReason no invoice: ${item.noReceiptReason || "Private second-hand / flea-market purchase; no formal receipt available."}\nProof notes: ${item.proofNotes || item.notes || "-"}\n\nSigned: ______________________`;

  async function copyEigenbeleg(item) {
    if (item.stockIntakeVersion && (!item.purchaseDate || String(item.purchasePrice??"").trim()==="")) {setToastMessage("Self-receipt not ready: actual acquisition date and cost are unknown.");return;}
    try {
      await navigator.clipboard.writeText(eigenbelegText(item));
    } catch {
      window.prompt("Copy Eigenbeleg text", eigenbelegText(item));
    }
  }

  function generateCurrentListingDraft() {
    const currentEbayCondition = ebayConditionText(form);
    const initializedEbayCondition = currentEbayCondition || generatedConditionFromFacts(form);
    const draftSource = { ...form, ebay: { ...(form.ebay || {}), conditionText: initializedEbayCondition } };
    const draft = generateListingDraft(draftSource, { preferSaved: false });
    const syncedResearchQuery = searchQueryManuallyEdited ? form.researchQuery : draft.title;
    setForm({
      ...form,
      language: form.language || DEFAULT_LANGUAGE,
      listingLanguage: form.listingLanguage || DEFAULT_LISTING_LANGUAGE,
      listingTitle: draft.title,
      ebayTitle: draft.title,
      researchQuery: syncedResearchQuery,
      ebay: {
        ...(form.ebay || {}),
        conditionText: initializedEbayCondition,
      },
      descriptionText: draft.description,
      htmlDescription: draft.htmlDescription,
      generatedPlainDescription: draft.description,
      generatedHtmlDescription: draft.htmlDescription,
    });
  }

  function generateFullListingPack() {
    const shippingNotes = listingShippingText(form);
    const currentEbayCondition = ebayConditionText(form);
    const initializedEbayCondition = currentEbayCondition || generatedConditionFromFacts(form);
    const packSource = { ...form, shippingNotes, ebay: { ...(form.ebay || {}), conditionText: initializedEbayCondition } };
    const draft = generateListingDraft(packSource, { preferSaved: false });
    const syncedResearchQuery = searchQueryManuallyEdited ? form.researchQuery : draft.title;
    setForm({
      ...form,
      language: form.language || DEFAULT_LANGUAGE,
      listingLanguage: form.listingLanguage || DEFAULT_LISTING_LANGUAGE,
      listingTitle: draft.title,
      ebayTitle: draft.title,
      researchQuery: syncedResearchQuery,
      ebay: {
        ...(form.ebay || {}),
        conditionText: initializedEbayCondition,
      },
      descriptionText: draft.description,
      htmlDescription: draft.htmlDescription,
      generatedPlainDescription: draft.description,
      generatedHtmlDescription: draft.htmlDescription,
      shippingNotes,
    });
  }

  function updateListingTitle(value) {
    setForm({
      ...form,
      ebayTitle: value,
      listingTitle: value,
      researchQuery: searchQueryManuallyEdited ? form.researchQuery : value,
    });
  }

  function copyListingText(item, kind, label, text) {
    const reason = listingCopyBlockReason(item, kind);
    if (reason) { setToastMessage(reason); return; }
    return copyText(label, text);
  }

  async function copyText(label, text) {
    try {
      await navigator.clipboard.writeText(text || "");
    } catch {
      window.prompt(`Copy ${label}`, text || "");
    }
  }

  async function openTranslator(target, text) {
    await copyText("translator text", text);
    const translatorUrl = target === "deepl"
      ? "https://www.deepl.com/translator"
      : `https://translate.google.com/?sl=auto&tl=${target}&op=translate`;
    window.open(translatorUrl, "_blank", "noopener,noreferrer");
    setToastMessage("Text copied. Paste into translator.");
  }

  const activeModule = modules.find(([key]) => key === activeTab);
  const activeTitle = activeModule?.[1] || "Dashboard";
  const activeDescription = activeModule?.[7] || "Overview of your stock, sales, and current work.";
  const formListingLabels = listingLabels(form);
  const formListingSectionHeadings = listingSectionHeadings(form);
  const conditionDescriptionLabel = isGermanListing(form) ? "Zustandsbeschreibung" : "Condition description";
  const conditionDefectsLabel = isGermanListing(form) ? "Mängel / Gebrauchsspuren" : "Defects / wear";

  return (
    <div className="min-h-screen bg-[#24120f] p-3 text-stone-900 sm:p-4 md:p-5">
      {toastMessage && (
        <div className="fixed right-4 top-4 z-[70] rounded-2xl border border-[#f0be45]/40 bg-[#fffaf0] px-4 py-3 text-sm font-semibold text-stone-900 shadow-[0_18px_42px_rgba(0,0,0,0.22)]">
          {toastMessage}
        </div>
      )}
      <div className="mx-auto grid max-w-[1680px] gap-4 lg:grid-cols-[246px_minmax(0,1fr)]">
        <aside className="rw-app-sidebar overflow-hidden rounded-[2rem] border border-[#5a3028] bg-[#351c17] shadow-[0_20px_60px_rgba(0,0,0,0.28)] lg:sticky lg:top-5 lg:max-h-[calc(100vh-2.5rem)] lg:overflow-auto">
          <div className="flex h-3">
            <div className="flex-1 bg-[#b7412e]" />
            <div className="flex-1 bg-[#e06b2c]" />
            <div className="flex-1 bg-[#f0be45]" />
            <div className="flex-1 bg-[#1f9d99]" />
          </div>
          <div className="space-y-4 p-4 md:p-5 lg:p-4">
          <div className="rw-sidebar-inner space-y-3.5">
            <div>
              <div className="bg-transparent px-1 pt-1 lg:px-0">
                <img src={resellItLogo} alt="Resell-It" className="mx-auto rw-brand-logo" />
              </div>
              <p className="rw-brand-tagline text-center font-semibold uppercase text-[#f0be45]">THE COMPLETE RESELLER SYSTEM.</p>
            </div>
            <nav className="space-y-1.5">
              <button type="button" aria-current={activeTab === "dashboard" ? "page" : undefined} onClick={() => setActiveTab("dashboard")} className={`w-full overflow-hidden rounded-2xl border text-left transition-all duration-150 hover:-translate-y-0.5 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#f0be45] ${activeTab === "dashboard" ? "border-[#f0be45]/60 bg-white/8 shadow-[0_8px_22px_rgba(240,190,69,0.12)]" : "border-[#5a3028] bg-[#45251f] hover:border-[#f0be45]/35 hover:bg-white/7"}`}>
                <div className="flex h-1.5">
                  <div className="flex-1 bg-[#b7412e]" />
                  <div className="flex-1 bg-[#e06b2c]" />
                  <div className="flex-1 bg-[#f0be45]" />
                  <div className="flex-1 bg-[#1f9d99]" />
                </div>
                <div className="px-4 py-3 lg:px-3.5 lg:py-2.5">
                  <p className="text-[11px] font-semibold uppercase tracking-wide text-[#f0be45]">Home</p>
                  <p className="mt-0.5 text-base font-semibold text-[#fff7e8]">Dashboard</p>
                </div>
              </button>
              <div className="grid grid-cols-2 gap-2 lg:grid-cols-1">
                {modules.map(([key, label, stripeClass, accentClass, activeTextClass, activeBgClass, hoverClass]) => (
                <button key={key} type="button" aria-current={activeTab === key ? "page" : undefined} onClick={() => { if (key === "stock") openStockQueue("all"); else setActiveTab(key); if (key === "finance") setActiveFinancePanel(null); if (key === "sales") { setActiveSalesPanel(null); setShowSalesDetails(false); setSalesEditItemId(null); } if (key === "tools") { setActiveToolPanel(null); setActiveToolInfoModal(null); } }} className={`overflow-hidden rounded-2xl border text-left transition-all duration-150 hover:-translate-y-0.5 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#f0be45] ${activeTab === key ? `${activeBgClass} ${activeTextClass} shadow-[0_8px_18px_rgba(0,0,0,0.16)]` : `border-[#5a3028] bg-[#45251f] text-[#f3e6d6] ${hoverClass}`}`}>
                    <div className={`h-1.5 ${stripeClass}`} />
                    <div className="px-3 py-2.5 lg:px-2.5 lg:py-2.5">
                      <p className={`text-[11px] font-semibold uppercase tracking-wide ${activeTab === key ? activeTextClass : accentClass}`}>Section</p>
                      <p className="mt-0.5 text-sm font-semibold">{label}</p>
                    </div>
                  </button>
                ))}
              </div>
            </nav>

            <section aria-labelledby="ai-tools-heading" className="rounded-3xl border border-[#5a3028] bg-[#45251f] p-3">
              <h2 id="ai-tools-heading" className="mb-2 text-xs font-semibold uppercase tracking-wide text-[#f0be45]">AI Tools</h2>
              <button type="button" onClick={openGptItemImport} className="w-full rounded-xl border border-[#6c3a31] bg-[#351c17] px-3 py-2 text-left text-xs font-semibold text-[#fff7e8] hover:-translate-y-0.5 hover:bg-[#523029] hover:shadow-[0_8px_18px_rgba(0,0,0,0.16)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#f0be45]">Import GPT Item</button>
            </section>

            <div className="relative flex w-full flex-col items-start gap-2">
              <button type="button" aria-expanded={backupMenuOpen} aria-controls="sidebar-backup-menu" onClick={() => setBackupMenuOpen(!backupMenuOpen)} className="inline-flex w-full items-center justify-center gap-2 rounded-xl border border-[#6c3a31] bg-[#45251f] px-3 py-2 text-xs font-semibold text-[#fff7e8] transition hover:bg-[#523029] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#f0be45] sm:w-auto">
                <Download size={14} /> Backup
              </button>
              {backupMenuOpen && (
                <div id="sidebar-backup-menu" className="z-10 w-full rounded-2xl border border-[#6c3a31] bg-[#fffaf0] p-2 shadow-[0_18px_40px_rgba(0,0,0,0.22)] lg:absolute lg:left-0 lg:top-11">
                  <button type="button" onClick={() => { exportJson(); setBackupMenuOpen(false); }} className="flex w-full items-center justify-start rounded-xl px-3 py-2 text-sm font-semibold text-stone-800 hover:bg-stone-100 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#b7412e]">
                    Export Backup
                  </button>
                  <button type="button" onClick={() => backupFileInputRef.current?.click()} className="flex w-full items-center justify-start rounded-xl px-3 py-2 text-sm font-semibold text-stone-800 hover:bg-stone-100 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#b7412e]">
                    Import Backup
                  </button>
                  <input ref={backupFileInputRef} type="file" accept="application/json,.json" onChange={(e) => { importBackupJson(e); setBackupMenuOpen(false); }} className="hidden" />
                </div>
              )}
              {backupMessage && <p className="max-w-sm text-xs font-medium text-[#d8c7b5]">{backupMessage}</p>}
            </div>
          </div>
          </div>
        </aside>

        <main className="min-w-0 space-y-4 rounded-[2rem] border border-[#eadfce] bg-[#f6efe2] p-3 shadow-[0_24px_70px_rgba(0,0,0,0.22)] md:p-5">
          <div className={`premium-panel overflow-hidden rounded-3xl border border-[#eadfce] bg-[#fffaf0] shadow-sm ${["stock","sales"].includes(activeTab)?"hidden":""}`}>
            {activeTab === "dashboard" ? (
              <div className="flex h-2">
                <div className="flex-1 bg-[#b7412e]" />
                <div className="flex-1 bg-[#e06b2c]" />
                <div className="flex-1 bg-[#f0be45]" />
                <div className="flex-1 bg-[#1f9d99]" />
              </div>
            ) : (
              <div className={`h-2 ${activeModule?.[2] || "bg-[#f0be45]"}`} />
            )}
            <div className="flex flex-col gap-2 p-4 sm:flex-row sm:items-end sm:justify-between">
              <div>
                <p className="text-xs font-semibold uppercase tracking-wide text-stone-500">ResellIt Workspace</p>
                <h1 className="mt-1 text-2xl font-semibold tracking-tight text-stone-950">{activeTitle}</h1>
              </div>
              <p className="max-w-xl text-sm text-stone-600">{activeDescription}</p>
            </div>
          </div>

          {startupLoadWarning && (
            <div role="alert" className="rounded-2xl border border-red-300 bg-red-50 p-4 text-sm font-semibold text-red-900 shadow-sm">
              {startupLoadWarning}
            </div>
          )}

        {itemFormOpen && !editingId && (
          <div className="fixed inset-0 z-50 overflow-y-auto bg-[#1f120f]/75 p-3 backdrop-blur-sm sm:p-6" onMouseDown={event=>{if(event.target===event.currentTarget)requestCloseItemEditor();}}>
            <StockIntake form={form} setForm={setForm} items={items} onSave={saveStockIntake} onClose={requestCloseItemEditor} onOpenExisting={item=>editItem(item)}/>
          </div>
        )}
        {editingId && (
          <div className="fixed inset-0 z-50 flex items-start justify-center overflow-y-auto bg-[#1f120f]/75 p-3 backdrop-blur-sm sm:p-6" onMouseDown={(event) => { if (event.target === event.currentTarget) requestCloseItemEditor(); }}>
            <div className={activeWorkflowSection === "listing" ? "w-full max-w-[1400px]" : "w-full max-w-6xl"} onMouseDown={(event) => event.stopPropagation()}>
        <form onSubmit={saveItem} className="premium-panel max-h-[calc(100vh-3rem)] overflow-y-auto rounded-3xl border border-[#eadfce] bg-[#fffaf0] p-3 shadow-[0_18px_50px_rgba(0,0,0,0.18)] md:p-4">
          <div className="mb-4 rounded-2xl border border-[#eadfce] bg-white/80 p-3 shadow-sm">
            <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <p className="text-xs font-semibold uppercase tracking-wide text-stone-500">{editingId ? "Item editor" : "New item"}</p>
              <h2 className="mt-0.5 text-base font-semibold text-neutral-950">{editingId ? form.name || "Untitled item" : "New Item"}</h2>
              <div className="mt-2 flex flex-wrap gap-2">
                <span className={`rounded-full border px-3 py-1 text-xs font-semibold ${statusBadgeClass(form)}`}>{itemStatus(form)}</span>
              </div>
            </div>
            <div className="flex flex-wrap gap-2">
              <button type="button" onClick={moveItemToPersonalCollection} className="rounded-xl border border-stone-200 bg-white px-3 py-2 text-sm font-semibold text-stone-700 hover:bg-stone-50">Move to Personal Collection</button>
              <button type="button" onClick={requestCloseItemEditor} className="rounded-xl border border-stone-200 bg-white px-3 py-2 text-sm font-semibold text-stone-700 hover:bg-stone-50">Close</button>
            </div>
            </div>
          </div>

          {(editingId || itemFormOpen) && (
            <div className="flex flex-col gap-4">
              <div className={activeWorkflowSection === "listing" ? "hidden" : "premium-card overflow-hidden rounded-3xl border border-stone-200 bg-white shadow-sm"}>
                <div className="flex h-1.5">
                  <div className="flex-1 bg-[#b7412e]" />
                  <div className="flex-1 bg-[#e06b2c]" />
                  <div className="flex-1 bg-[#f0be45]" />
                  <div className="flex-1 bg-[#1f9d99]" />
                </div>
                <div className="p-4">
                  <div className="grid grid-cols-1 gap-2 text-sm sm:grid-cols-3">
                      <div className="rounded-xl bg-stone-50 p-2"><p className="text-xs text-stone-500">Purchase</p><p className="font-semibold">{String(form.purchasePrice??"").trim()===""?"Unknown":parseIntakeMoney(form.purchasePrice).ok?money(parseIntakeMoney(form.purchasePrice).value):"Invalid amount"}</p></div>
                      <div className="rounded-xl bg-stone-50 p-2"><p className="text-xs text-stone-500">Proof</p><p className="font-semibold">{needsProofRecord(form) ? "Missing" : quickProofStatus(form)}</p></div>
                      <div className="rounded-xl bg-stone-50 p-2"><p className="text-xs text-stone-500">Listing Preparation</p><p className="font-semibold">{hasListingDraft(form) ? "Listing started" : "Needs Listing Preparation"}</p></div>
                  </div>
                </div>
              </div>

              {activeWorkflowSection === "advanced" && <div className="order-3 rounded-3xl border border-stone-200 bg-white p-4 shadow-sm">
                <div className="mb-3 flex flex-col gap-1 sm:flex-row sm:items-center sm:justify-between">
                  <h3 className="text-sm font-semibold text-stone-950">Compliance Status</h3>
                  <div className="flex flex-wrap items-center gap-2">
                    {form.id && isBusinessRelevant(form) && formTaxReadiness.eigenbelegRequired && !currentDraftEigenbeleg && (
                      <button type="button" onClick={() => generateDraftEigenbeleg(form.id)} className="rounded-xl border border-stone-200 bg-white px-3 py-1.5 text-xs font-semibold text-stone-700 hover:bg-stone-50">Generate Eigenbeleg Draft</button>
                    )}
                    <span className="w-fit rounded-full border border-stone-200 bg-stone-50 px-3 py-1 text-xs font-semibold text-stone-700">{taxReadinessStatusLabel(formTaxReadiness.status)}</span>
                  </div>
                </div>
                <div className="grid gap-2 text-sm sm:grid-cols-2 lg:grid-cols-4">
                  {[
                    ["Seller Classification", sellerClassificationLabel(form.sellerClassification)],
                    ["Business Relevance", yesNo(isBusinessRelevant(form))],
                    ["Purchase record present", yesNo(formTaxReadiness.purchaseRecordPresent)],
                    ["Evidence present", yesNo(formTaxReadiness.evidencePresent)],
                    ["Eigenbeleg required", yesNo(formTaxReadiness.eigenbelegRequired)],
                    ["Eigenbeleg present", yesNo(formTaxReadiness.eigenbelegPresent)],
                    ["Status", taxReadinessStatusLabel(formTaxReadiness.status)],
                  ].map(([label, value]) => (
                    <div key={label} className="rounded-xl bg-stone-50 p-2">
                      <p className="text-xs text-stone-500">{label}</p>
                      <p className="mt-0.5 font-semibold text-stone-900">{value}</p>
                    </div>
                  ))}
                </div>
                {currentDraftEigenbeleg && (
                  <div className="mt-4 space-y-3 rounded-2xl border border-stone-200 bg-stone-50 p-3">
                    <div className="grid gap-2 text-sm sm:grid-cols-2 lg:grid-cols-4">
                      {[
                        ["Draft status", currentDraftEigenbeleg.status],
                        ["Generated date", currentDraftEigenbeleg.createdAt || currentDraftEigenbeleg.updatedAt || "-"],
                        ["Linked purchase record", currentDraftPurchaseRecord?.id || currentDraftEigenbeleg.purchaseRecordId || "None"],
                        ["Linked item", form.name || currentDraftEigenbeleg.itemId || "-"],
                      ].map(([label, value]) => (
                        <div key={label} className="rounded-xl bg-white p-2">
                          <p className="text-xs text-stone-500">{label}</p>
                          <p className="mt-0.5 break-words font-semibold text-stone-900">{value}</p>
                        </div>
                      ))}
                    </div>
                    <div className="grid gap-3 lg:grid-cols-3">
                      <label className="block">
                        <span className="mb-1.5 block text-xs font-semibold text-neutral-600">Reason no receipt</span>
                        <textarea value={draftEigenbelegValues.reasonNoReceipt} onChange={(event) => setDraftEigenbelegForm({ ...draftEigenbelegValues, reasonNoReceipt: event.target.value })} className="min-h-24 w-full rounded-xl border border-neutral-300 bg-white px-3 py-2 text-sm outline-none transition focus:border-neutral-800 focus:ring-2 focus:ring-neutral-200" />
                      </label>
                      <label className="block">
                        <span className="mb-1.5 block text-xs font-semibold text-neutral-600">Seller description</span>
                        <textarea value={draftEigenbelegValues.sellerDescription} onChange={(event) => setDraftEigenbelegForm({ ...draftEigenbelegValues, sellerDescription: event.target.value })} className="min-h-24 w-full rounded-xl border border-neutral-300 bg-white px-3 py-2 text-sm outline-none transition focus:border-neutral-800 focus:ring-2 focus:ring-neutral-200" />
                      </label>
                      <label className="block">
                        <span className="mb-1.5 block text-xs font-semibold text-neutral-600">Acquisition description</span>
                        <textarea value={draftEigenbelegValues.acquisitionDescription} onChange={(event) => setDraftEigenbelegForm({ ...draftEigenbelegValues, acquisitionDescription: event.target.value })} className="min-h-24 w-full rounded-xl border border-neutral-300 bg-white px-3 py-2 text-sm outline-none transition focus:border-neutral-800 focus:ring-2 focus:ring-neutral-200" />
                      </label>
                    </div>
                    <div className="rounded-xl bg-white p-3">
                      <p className="text-xs font-semibold text-stone-500">Generated text</p>
                      <pre className="mt-2 max-h-72 overflow-auto whitespace-pre-wrap rounded-xl border border-stone-200 bg-stone-50 p-3 text-xs leading-5 text-stone-800">{currentDraftEigenbeleg.generatedText || "-"}</pre>
                    </div>
                    <div className="flex flex-wrap gap-2">
                      <button type="button" onClick={() => regenerateDraftEigenbeleg(form.id)} className="rounded-xl border border-stone-200 bg-white px-3 py-2 text-sm font-semibold text-stone-700 hover:bg-stone-50">Regenerate Eigenbeleg Draft</button>
                      <button type="button" onClick={saveDraftEigenbeleg} className="rounded-xl bg-stone-900 px-3 py-2 text-sm font-semibold text-amber-50 hover:bg-stone-800">Save Eigenbeleg Draft</button>
                    </div>
                  </div>
                )}
              </div>}

              <div className={activeWorkflowSection === "listing" ? "order-1 grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-6" : "order-1 grid gap-2 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-6"}>
                {workflowSections.map(([key, label, Icon, description]) => (
                  <button key={key} type="button" onClick={() => setActiveWorkflowSection(key)} className={`group rounded-2xl border p-4 text-left shadow-sm transition-all duration-150 hover:-translate-y-0.5 hover:shadow-[0_14px_30px_rgba(41,37,36,0.1)] ${activeWorkflowSection === key ? "border-[#e06b2c]/60 bg-[#e06b2c]/20 ring-2 ring-[#e06b2c]/15" : "border-stone-200 bg-white hover:border-[#f0be45]/50 hover:bg-[#f0be45]/15"}`}>
                    <div className={activeWorkflowSection === "listing" ? "hidden" : "mb-3 flex h-9 w-9 items-center justify-center rounded-xl bg-stone-900 text-amber-50 transition-colors duration-150 group-hover:bg-[#351c17]"}>
                      <Icon size={18} />
                    </div>
                    <p className="text-sm font-semibold text-stone-950">{label}</p>
                    {activeWorkflowSection !== "listing" && <p className="mt-1 text-xs leading-5 text-stone-500">{description}</p>}
                  </button>
                ))}
              </div>

              <div className="premium-panel order-2 rounded-3xl border border-stone-200 bg-white p-4 shadow-sm">
                <div className="mb-4 flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
                  <div>
                    <p className="text-xs font-semibold uppercase tracking-wide text-stone-500">Item control center</p>
                    <h3 className="text-lg font-semibold text-stone-950">{activeWorkflowSection === "listing" ? "Listing Studio" : workflowSections.find(([key]) => key === activeWorkflowSection)?.[1]}</h3>
                  </div>
                  <div className="flex flex-wrap gap-2">
                    {activeWorkflowSection !== "listing" && previousWorkflowStep && <button type="button" onClick={() => setActiveWorkflowSection(previousWorkflowStep[0])} className="rounded-xl border border-stone-200 bg-white px-3 py-2 text-sm font-semibold text-stone-700 hover:bg-stone-50">Previous step</button>}
                    {activeWorkflowSection !== "listing" && nextWorkflowStep && <button type="button" onClick={() => setActiveWorkflowSection(nextWorkflowStep[0])} className="rounded-xl border border-stone-200 bg-white px-3 py-2 text-sm font-semibold text-stone-700 hover:bg-stone-50">Next step</button>}
                    <button type="button" onClick={() => saveCurrentItem()} className="rounded-2xl bg-[#e06b2c] px-4 py-3 text-sm font-semibold text-[#24110e] shadow-[0_10px_24px_rgba(224,107,44,0.18)] hover:bg-[#f0be45]">Save Item</button>
                  </div>
                </div>

                {itemSaveErrors.length>0 && <div role="alert" className="mb-3 rounded-xl border border-red-300 bg-red-50 p-3 text-sm text-red-800">{itemSaveErrors.map(error=><p key={error}>{error}</p>)}</div>}
                {activeWorkflowSection === "item" && (
                  <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                    <Input label="Storage Location" value={form.stockLocation || ""} onChange={e=>setForm({...form,stockLocation:e.target.value})}/>
                    <Input label="Item Name" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} />
                    <Input label="Category" value={form.category} onChange={(e) => setForm({ ...form, category: e.target.value })} />
                    <Select label="Operational Classification" value={form.classification || DEFAULT_CLASSIFICATION} onChange={(e) => setForm({ ...form, classification: e.target.value, ebayFeeMode: e.target.value === "Private Sale / Personal Collection" ? DEFAULT_EBAY_FEE_MODE : form.ebayFeeMode })}>
                      {classificationOptions.map((classification) => <option key={classification} value={classification}>{operationalClassificationLabel(classification)}</option>)}
                    </Select>
                    {["Draft", "Listed"].includes(itemStatusValue(form)) ? (
                      <Select label="Status" value={itemStatusValue(form)} onChange={(e) => setForm({ ...form, status: e.target.value })}>
                        <option>Draft</option><option>Listed</option>
                      </Select>
                    ) : (
                      <div className="rounded-xl border border-stone-200 bg-stone-50 px-3 py-2">
                        <p className="text-xs font-semibold text-stone-600">Status</p>
                        <p className="mt-1 text-sm font-semibold text-stone-900">{itemStatus(form)}</p>
                        <p className="mt-1 text-xs text-stone-500">Manage post-sale status in Sales Hub.</p>
                      </div>
                    )}
                    <IncludedAccessoriesEditor value={form.includedAccessories} onChange={(includedAccessories) => setForm({ ...form, includedAccessories })} />
                  </div>
                )}

                {activeWorkflowSection === "research" && (
                  <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
                      <Select label="Tested Status" value={form.testedStatus || "Not specified"} onChange={(e) => setForm({ ...form, testedStatus: e.target.value })}>{testedStatusOptions.map((status) => <option key={status}>{status}</option>)}</Select>
                      <Select label="Condition Grade" value={form.conditionGrade || ""} onChange={(e) => setForm({ ...form, conditionGrade: e.target.value })}><option value="">Select condition</option>{conditionGradeOptions.map((grade) => <option key={grade}>{grade}</option>)}</Select>
                      <label className="block sm:col-span-2"><span className="mb-1.5 block text-xs font-semibold text-neutral-600">Defects & Wear</span><textarea value={form.defectsNotes || ""} onChange={(e) => setForm({ ...form, defectsNotes: e.target.value })} className="min-h-20 w-full rounded-xl border border-neutral-300 bg-white px-3 py-2 text-sm outline-none transition focus:border-neutral-800 focus:ring-2 focus:ring-neutral-200" /></label>
                      <label className="block sm:col-span-2"><span className="mb-1.5 block text-xs font-semibold text-neutral-600">Condition Notes</span><textarea value={form.conditionNotes || ""} onChange={(e) => setForm({ ...form, conditionNotes: e.target.value })} className="min-h-20 w-full rounded-xl border border-neutral-300 bg-white px-3 py-2 text-sm outline-none transition focus:border-neutral-800 focus:ring-2 focus:ring-neutral-200" /></label>
                      <div className="sm:col-span-2 lg:col-span-4">
                        <ChecklistGrid
                          title="Defect Disclosure"
                          items={defectDisclosureItems}
                          value={normalizeBooleanRecord(form.defectDisclosure, defaultDefectDisclosure)}
                          onChange={(defectDisclosure) => setForm({ ...form, defectDisclosure })}
                        />
                      </div>
                  </div>
                )}

                {activeWorkflowSection === "listing" && (
                  <EbayStudio
                    key={editingId || "new-item"}
                    classificationLabel={operationalClassificationLabel(itemClassification(form))}
                    statusLabel={itemStatus(form)}
                    form={form}
                    setForm={setForm}
                    formListingLabels={formListingLabels}
                    formListingSectionHeadings={formListingSectionHeadings}
                    conditionDefectsLabel={conditionDefectsLabel}
                    listingChecksOpen={listingChecksOpen}
                    listingAdvancedDetailsOpen={listingAdvancedDetailsOpen}
                    listingConditionHelpersOpen={listingConditionHelpersOpen}
                    listingAdditionalNotesOpen={listingAdditionalNotesOpen}
                    listingLanguageOpen={listingLanguageOpen}
                    listingAdvancedOutputOpen={listingAdvancedOutputOpen}
                    conditionGradeOptions={conditionGradeOptions}
                    testedStatusOptions={testedStatusOptions}
                    defectDisclosureItems={defectDisclosureItems}
                    defaultDefectDisclosure={defaultDefectDisclosure}
                    languageOptions={languageOptions}
                    ListingReadinessBadge={ListingReadinessBadge}
                    ListingCompleteness={ListingCompleteness}
                    ListingWarningsPanel={ListingWarningsPanel}
                    ChecklistGrid={ChecklistGrid}
                    sanitizeHtmlPreview={sanitizeHtmlPreview}
                    onToggleListingChecks={() => setListingChecksOpen(!listingChecksOpen)}
                    onToggleListingAdvancedDetails={() => setListingAdvancedDetailsOpen(!listingAdvancedDetailsOpen)}
                    onToggleListingConditionHelpers={() => setListingConditionHelpersOpen(!listingConditionHelpersOpen)}
                    onToggleListingAdditionalNotes={() => setListingAdditionalNotesOpen(!listingAdditionalNotesOpen)}
                    onToggleListingLanguage={() => setListingLanguageOpen(!listingLanguageOpen)}
                    onToggleListingAdvancedOutput={() => setListingAdvancedOutputOpen(!listingAdvancedOutputOpen)}
                    onGenerateFullListingPack={generateFullListingPack}
                    onUpdateListingTitle={updateListingTitle}
                    onCopyText={copyText}
                  />
                )}

                {activeWorkflowSection === "proof" && (
                  <div className="space-y-4">
                    <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-stone-200 bg-stone-50 p-3">
                      <div><p className="text-xs font-semibold uppercase tracking-wide text-stone-500">Compliance indicator</p><p className="mt-1 text-sm text-stone-600">Detailed readiness is available in Advanced.</p></div>
                      <span className="rounded-full border border-stone-200 bg-white px-3 py-1 text-xs font-semibold text-stone-700">{taxReadinessStatusLabel(formTaxReadiness.status)}</span>
                    </div>
                    <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                      <Select label="Proof Type" value={form.proofType || "Eigenbeleg"} onChange={(e) => setForm({ ...form, proofType: e.target.value })}>{proofTypes.map((type) => <option key={type}>{type}</option>)}</Select>
                      <Select label="Proof Status" value={quickProofStatus(form)} onChange={(e) => updateQuickProofStatus(e.target.value)}><option>Proof available</option><option>External proof recorded</option><option>Eigenbeleg needed</option><option>Missing proof</option></Select>
                      <Input label="Proof Date" type="date" value={form.proofDate || form.purchaseDate} onChange={(e) => setForm({ ...form, proofDate: e.target.value })} />
                      <Input label="Proof Amount (€)" value={form.proofAmount || ""} onChange={(e) => setForm({ ...form, proofAmount: e.target.value })} />
                      <Select label="Proof Stored Externally" value={form.proofStoredExternally || "No"} onChange={(e) => setForm({ ...form, proofStoredExternally: e.target.value })}><option>Yes</option><option>No</option></Select>
                      <Input label="Proof File Name" value={form.proofFileName || ""} onChange={(e) => setForm({ ...form, proofFileName: e.target.value })} />
                      <Input label="Proof Folder Location" className="sm:col-span-2" value={form.proofFolderLocation || ""} onChange={(e) => setForm({ ...form, proofFolderLocation: e.target.value })} />
                      <Input label="No Receipt Reason" value={form.noReceiptReason || ""} onChange={(e) => setForm({ ...form, noReceiptReason: e.target.value })} />
                    </div>
                    <textarea value={form.proofNotes || ""} onChange={(e) => setForm({ ...form, proofNotes: e.target.value })} className="min-h-20 w-full rounded-xl border border-neutral-300 bg-white px-3 py-2 text-sm outline-none transition focus:border-neutral-800 focus:ring-2 focus:ring-neutral-200" placeholder="Proof notes..." />
                    {needsEigenbeleg(form) && <div className="rounded-2xl bg-neutral-50 p-3"><pre className="max-h-44 overflow-auto whitespace-pre-wrap text-xs text-neutral-700">{form.stockIntakeVersion && (!form.purchaseDate || String(form.purchasePrice??"").trim()==="") ? "Self-receipt not ready: record the actual acquisition date and cost first." : eigenbelegText(form)}</pre><button type="button" onClick={() => copyEigenbeleg(form)} className="mt-2 rounded-xl border border-neutral-300 px-3 py-2 text-sm font-semibold text-neutral-700 hover:bg-neutral-50">Copy Eigenbeleg</button></div>}
                  </div>
                )}

                {activeWorkflowSection === "purchase" && (
                  <div className="grid gap-3 lg:grid-cols-2">
                    <Input label="Purchase Date" type="date" value={form.purchaseDate} onChange={(e) => setForm({ ...form, purchaseDate: e.target.value })} />
                    <Input label="Purchase Price (€)" value={form.purchasePrice} onChange={(e) => setForm({ ...form, purchasePrice: e.target.value })} />
                    <Select label="Source Type" value={form.sourceType} onChange={(e) => setForm({ ...form, sourceType: e.target.value })}><option value="">Unknown / not recorded</option><option>Flea market</option><option>Second-hand shop</option><option>Private seller</option><option>Online marketplace</option><option>Gift / inherited</option><option>Other</option></Select>
                    <Input label="Source / Seller" value={form.sourceName} onChange={(e) => setForm({ ...form, sourceName: e.target.value })} />
                    <Input label="Purchase Location" value={form.sourceLocation} onChange={(e) => setForm({ ...form, sourceLocation: e.target.value })} />
                    <Select label="Payment Method" value={form.paymentMethod || ""} onChange={(e) => setForm({ ...form, paymentMethod: e.target.value })}><option value="">Unknown / not recorded</option><option>Cash</option><option>Card</option><option>PayPal</option><option>Bank transfer</option><option>Other</option></Select>
                    <Select label="Proof Status" value={quickProofStatus(form)} onChange={(e) => updateQuickProofStatus(e.target.value)}><option>Proof available</option><option>External proof recorded</option><option>Eigenbeleg needed</option><option>Missing proof</option></Select>
                    <label className="block lg:col-span-2"><span className="mb-1.5 block text-xs font-semibold text-neutral-600">Purchase Notes</span><textarea value={form.notes || ""} onChange={(e) => setForm({ ...form, notes: e.target.value })} className="min-h-24 w-full rounded-xl border border-neutral-300 bg-white px-3 py-2 text-sm outline-none transition focus:border-neutral-800 focus:ring-2 focus:ring-neutral-200" /></label>
                  </div>
                )}

                {activeWorkflowSection === "advanced" && (
                  <div className="space-y-4">
                    <div className="grid gap-3 sm:grid-cols-2">
                      <Select label="Seller Classification" value={form.sellerClassification || "private"} onChange={(e) => setForm({ ...form, sellerClassification: e.target.value })}>{sellerClassificationOptions.map(([value, label]) => <option key={value} value={value}>{label}</option>)}</Select>
                      <Input label="Legacy Image Name" value={form.proofImageName || ""} onChange={(e) => setForm({ ...form, proofImageName: e.target.value })} />
                    </div>
                    <label className="block rounded-2xl border border-stone-200 bg-stone-50 p-3">
                      <span className="mb-1.5 block text-xs font-semibold text-neutral-600">Legacy Image Attachment</span>
                      <input type="file" accept="image/*" onChange={handleProofImageUpload} className="block w-full rounded-xl border border-neutral-300 bg-white px-3 py-2 text-sm file:mr-3 file:rounded-lg file:border-0 file:bg-neutral-950 file:px-3 file:py-1.5 file:text-sm file:font-semibold file:text-white" />
                      <p className="mt-1 text-xs text-neutral-500">Compatibility only. Prefer file/folder references in Records & Proof.</p>
                    </label>
                    {hasPriceResearch(form) && (
                      <details className="rounded-2xl border border-stone-200 bg-stone-50 p-3">
                        <summary className="cursor-pointer text-sm font-semibold text-stone-800">Imported / Existing Research</summary>
                        <p className="mt-2 text-xs text-stone-500">Read-only compatibility view. Market research is no longer part of normal item intake.</p>
                        <dl className="mt-3 grid gap-2 text-sm sm:grid-cols-2 lg:grid-cols-4">
                          {[
                            ["Query", form.researchQuery],
                            ["Low", form.priceResearchLow || form.researchedLowPrice],
                            ["Mid", form.priceResearchMid || form.researchedMidPrice],
                            ["High", form.priceResearchHigh || form.researchedHighPrice],
                            ["Notes", form.researchNotes || form.priceResearchNotes],
                          ].map(([label, value]) => (
                            <div key={label} className={label === "Notes" ? "sm:col-span-2 lg:col-span-4" : ""}>
                              <dt className="text-xs font-semibold text-stone-500">{label}</dt>
                              <dd className="mt-1 whitespace-pre-wrap break-words text-stone-800">{value || "—"}</dd>
                            </div>
                          ))}
                        </dl>
                      </details>
                    )}
                  </div>
                )}
              </div>

              {activeWorkflowSection === "advanced" && form.id && (
                <div className="order-4 rounded-3xl border border-red-200 bg-red-50 p-4 shadow-sm">
                  <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                    <div>
                      <h3 className="text-sm font-semibold text-red-900">Danger Zone</h3>
                      <p className="mt-1 text-xs text-red-700">Permanent delete removes the item and linked draft Eigenbelege. Finalized Eigenbelege, evidence, and purchase records remain.</p>
                    </div>
                    <button type="button" onClick={() => deleteItem(form.id)} className="rounded-xl border border-red-300 bg-white px-3 py-2 text-sm font-semibold text-red-700 hover:bg-red-100">Delete Permanently</button>
                  </div>
                </div>
              )}
            </div>
          )}

          {DISABLED_LEGACY_UI && !editingId && itemFormOpen && <div className="mt-6 space-y-4 border-t border-[#eadfce] pt-5">
            <div className="premium-panel rounded-3xl border border-stone-200 bg-white p-4 shadow-sm">
              <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
                <div>
                  <p className="text-xs font-semibold uppercase tracking-wide text-stone-500">Advanced Item Form</p>
                  <h3 className="mt-1 text-lg font-semibold text-stone-950">{activeAdvancedSection ? advancedFormSections.find(([key]) => key === activeAdvancedSection)?.[1] : "Choose a section"}</h3>
                  <p className="mt-1 text-sm text-stone-600">Use one focused section at a time. Quick Add remains available above for fast entry.</p>
                </div>
                <div className="flex flex-wrap gap-2">
                  {activeAdvancedSection && <button type="button" onClick={() => setActiveAdvancedSection("")} className="rounded-xl border border-stone-300 px-3 py-2 text-sm font-semibold text-stone-700 hover:bg-stone-50">Back to sections</button>}
                  {activeAdvancedSection && <button type="button" onClick={() => setActiveAdvancedSection("")} className="rounded-xl border border-stone-300 px-3 py-2 text-sm font-semibold text-stone-700 hover:bg-stone-50">Close section</button>}
                  <button type="submit" className="rounded-xl bg-[#e06b2c] px-4 py-2 text-sm font-semibold text-[#24110e] shadow-[0_8px_18px_rgba(224,107,44,0.18)] hover:bg-[#f0be45]">Save item</button>
                  <button type="button" onClick={() => { setItemFormOpen(false); setActiveAdvancedSection(""); }} className="rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-sm font-semibold text-red-700 hover:bg-red-100">Cancel</button>
                </div>
              </div>
              <div className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-4 xl:grid-cols-7">
                {advancedFormSections.map(([key, label, Icon, description, activeClass, hoverClass, iconClass]) => {
                  const selected = activeAdvancedSection === key;
                  return (
                  <button key={key} type="button" onClick={() => setActiveAdvancedSection(key)} className={`rounded-3xl border p-4 text-left transition-all duration-150 hover:-translate-y-0.5 hover:shadow-[0_14px_30px_rgba(41,37,36,0.09)] ${selected ? `${activeClass} ring-2` : `border-stone-200 bg-[#fffdf8] text-stone-950 ${hoverClass}`}`}>
                    <div className={`mb-3 flex h-10 w-10 items-center justify-center rounded-2xl ${selected ? "bg-white/85 text-[#351c17]" : `bg-[#351c17] ${iconClass}`}`}><Icon size={18} /></div>
                    <p className={`text-sm font-semibold ${selected ? "" : "text-stone-950"}`}>{label}</p>
                    <p className={`mt-1 text-xs leading-5 ${selected ? "opacity-85" : "text-stone-500"}`}>{description}</p>
                  </button>
                  );
                })}
              </div>
            </div>

            {activeAdvancedSection === "basic" && <>
            <FormSection title="Inventory item">
              <Input label="Item name" className="sm:col-span-2" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} placeholder="e.g. Sony CD Player" />
              <Input label="Category" value={form.category} onChange={(e) => setForm({ ...form, category: e.target.value })} placeholder="Electronics, clothing..." />
              <Select label="Classification" value={form.classification || DEFAULT_CLASSIFICATION} onChange={(e) => setForm({ ...form, classification: e.target.value, ebayFeeMode: e.target.value === "Private Sale / Personal Collection" ? DEFAULT_EBAY_FEE_MODE : form.ebayFeeMode })}>
                {classificationOptions.map((classification) => <option key={classification}>{classification}</option>)}
              </Select>
              <Select label="Status" value={form.status} onChange={(e) => setForm({ ...form, status: e.target.value })}>
                {statusOptions.map((status) => <option key={status} value={status}>{statusLabel(status)}</option>)}
                {form.status && !statusOptions.includes(form.status) && <option>{form.status}</option>}
              </Select>
              <Input label="eBay title" className="sm:col-span-2 lg:col-span-4" value={form.ebayTitle} onChange={(e) => setForm({ ...form, ebayTitle: e.target.value })} />
            </FormSection>

            <div className="rounded-2xl border border-neutral-200 bg-white p-4">
              <h3 className="text-sm font-semibold text-neutral-950">Classification helper</h3>
              <div className="mt-3 grid gap-2 sm:grid-cols-2 lg:grid-cols-4">
                {classificationHelp.map(([label, description]) => (
                  <div key={label} className="rounded-xl bg-neutral-50 p-3">
                    <p className="text-xs font-semibold text-neutral-800">{label}</p>
                    <p className="mt-1 text-xs leading-5 text-neutral-600">{description}</p>
                  </div>
                ))}
              </div>
            </div>
            </>}

            {activeAdvancedSection === "sourcing" && <FormSection title="Sourcing record and receipt evidence">
              <Select label="Source type" value={form.sourceType} onChange={(e) => setForm({ ...form, sourceType: e.target.value })}>
                <option>Flea market</option><option>Second-hand shop</option><option>Private seller</option><option>Online marketplace</option><option>Other</option>
              </Select>
              <Input label="Source / seller" value={form.sourceName} onChange={(e) => setForm({ ...form, sourceName: e.target.value })} placeholder="Shop or private seller" />
              <Input label="Location" value={form.sourceLocation} onChange={(e) => setForm({ ...form, sourceLocation: e.target.value })} placeholder="Landshut Flohmarkt" />
              <Input label="Purchase date" type="date" value={form.purchaseDate} onChange={(e) => setForm({ ...form, purchaseDate: e.target.value })} />
              <Input label="Purchase price EUR" value={form.purchasePrice} onChange={(e) => setForm({ ...form, purchasePrice: e.target.value })} />
              <Select label="Receipt available" value={form.hasReceipt} onChange={(e) => setForm({ ...form, hasReceipt: e.target.value, receiptType: e.target.value === "Yes" ? "Shop receipt" : "Eigenbeleg needed" })}>
                <option>Yes</option><option>No</option>
              </Select>
              <Select label="Payment method" value={form.paymentMethod} onChange={(e) => setForm({ ...form, paymentMethod: e.target.value })}>
                <option>Cash</option><option>Card</option><option>PayPal</option><option>Bank transfer</option><option>Other</option>
              </Select>
            </FormSection>}

            {activeAdvancedSection === "sale" && <FormSection title="Sale and shipping">
              <Input label="Sale date" type="date" value={form.saleDate} onChange={(e) => setForm({ ...form, saleDate: e.target.value })} />
              <Select label="Buyer platform" value={form.buyerPlatform || "ebay"} onChange={(e) => setForm({ ...form, buyerPlatform: e.target.value })}>
                {buyerPlatformOptions.map(([value, label]) => <option key={value} value={value}>{label}</option>)}
              </Select>
              <Input label="Final sale price EUR" value={form.finalSalePrice || ""} onChange={(e) => setForm({ ...form, finalSalePrice: e.target.value })} />
              <Input label="Shipping charged to buyer EUR" value={form.shippingChargedToBuyer || ""} onChange={(e) => setForm({ ...form, shippingChargedToBuyer: e.target.value })} />
              <Input label="Actual shipping cost EUR" value={form.actualShippingCost || form.shippingCost || ""} onChange={(e) => setForm({ ...form, actualShippingCost: e.target.value })} />
              <Input label="Packaging cost EUR" value={form.packagingCost || ""} onChange={(e) => setForm({ ...form, packagingCost: e.target.value })} />
              <Input label="Refund amount EUR" value={form.refundAmount || ""} onChange={(e) => setForm({ ...form, refundAmount: e.target.value })} />
              <Input label="Refund date" type="date" value={form.refundDate || ""} onChange={(e) => setForm({ ...form, refundDate: e.target.value })} />
              <Input label="Return postage cost EUR" value={form.returnPostageCost || ""} onChange={(e) => setForm({ ...form, returnPostageCost: e.target.value })} />
              <Input label="Refund reason" className="sm:col-span-2" value={form.refundReason || ""} onChange={(e) => setForm({ ...form, refundReason: e.target.value })} />
              <Input label="Carrier" value={form.carrier || "DHL"} onChange={(e) => setForm({ ...form, carrier: e.target.value })} />
              <Input label="Tracking number" value={form.trackingNumber || ""} onChange={(e) => setForm({ ...form, trackingNumber: e.target.value })} />
              <Input label="Shipped date" type="date" value={form.shippedDate || ""} onChange={(e) => setForm({ ...form, shippedDate: e.target.value })} />
              <Input label="Tracking notes" className="sm:col-span-2" value={form.trackingNotes || ""} onChange={(e) => setForm({ ...form, trackingNotes: e.target.value })} />
            </FormSection>}

            {activeAdvancedSection === "pricing" && <div className="space-y-4">
              <div className="rounded-2xl border border-[#f0be45]/30 bg-[#f0be45]/10 p-4">
                <p className="text-xs font-semibold uppercase tracking-wide text-[#8a6511]">Core money</p>
                <div className="mt-3 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
                  <Input label="Purchase price EUR" value={form.purchasePrice || ""} onChange={(e) => setForm({ ...form, purchasePrice: e.target.value })} />
                  {isSoldStatus(form) && <Input label="Sold price EUR" value={form.finalSalePrice || ""} onChange={(e) => setForm({ ...form, finalSalePrice: e.target.value })} />}
                  <Input label="Shipping cost EUR" value={form.actualShippingCost || form.shippingCost || ""} onChange={(e) => setForm({ ...form, actualShippingCost: e.target.value, shippingCost: e.target.value })} />
                  <Input label="Packaging cost EUR" value={form.packagingCost || ""} onChange={(e) => setForm({ ...form, packagingCost: e.target.value })} />
                  <Input label="Platform fees EUR" value={form.manualEbayFee || form.ebayFees || ""} onChange={(e) => setForm({ ...form, manualEbayFee: e.target.value, ebayFeeMode: "Manual" })} />
                </div>
                <p className="mt-3 rounded-xl bg-lime-100 p-3 text-sm font-semibold text-lime-800">Estimated/current profit: {money(itemProfitValue(form))}</p>
              </div>

              <div className="rounded-2xl border border-neutral-200 bg-white p-4">
                <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                  <div>
                    <h3 className="text-sm font-semibold text-neutral-950">Fee details (Optional)</h3>
                    <p className="mt-1 text-sm text-neutral-600">Use only when you need separate promoted, other, or business fee estimates.</p>
                  </div>
                  <button type="button" onClick={() => setAdvancedFeesOpen(!advancedFeesOpen)} className="rounded-xl border border-neutral-300 px-3 py-2 text-sm font-semibold text-neutral-700 hover:bg-neutral-50">
                    {advancedFeesOpen ? "Hide" : "Show"}
                  </button>
                </div>
                {advancedFeesOpen && (
                  <div className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
                    <Select label="eBay fee mode" value={form.ebayFeeMode || DEFAULT_EBAY_FEE_MODE} onChange={(e) => setForm({ ...form, ebayFeeMode: e.target.value })}>
                      {ebayFeeModes.map((mode) => <option key={mode}>{mode}</option>)}
                    </Select>
                    {(form.ebayFeeMode || DEFAULT_EBAY_FEE_MODE) === "Business Estimate" && (
                      <>
                        <Input label="Business fee percent" value={form.feePercent || ""} onChange={(e) => setForm({ ...form, feePercent: e.target.value })} />
                        <Input label="Business fixed fee EUR" value={form.fixedFee || ""} onChange={(e) => setForm({ ...form, fixedFee: e.target.value })} />
                        <Input label="Estimated eBay fee EUR" value={String(ebayBaseFee(form))} onChange={(e) => setForm({ ...form, estimatedEbayFee: e.target.value })} readOnly />
                      </>
                    )}
                    <Input label="Promoted listing fee EUR" value={form.promotedListingFee || ""} onChange={(e) => setForm({ ...form, promotedListingFee: e.target.value })} />
                    <Input label="Other platform fees EUR" value={form.otherPlatformFees || ""} onChange={(e) => setForm({ ...form, otherPlatformFees: e.target.value })} />
                  </div>
                )}
                {(form.ebayFeeMode || DEFAULT_EBAY_FEE_MODE) === "Business Estimate" && advancedFeesOpen && <p className="mt-3 rounded-xl bg-neutral-50 p-3 text-sm text-neutral-600">Business fee calculations are estimates until reconciled with official eBay reports.</p>}
              </div>

              <div className="rounded-2xl border border-neutral-200 bg-white p-4">
                <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
                  <div>
                    <h3 className="text-sm font-semibold text-neutral-950">Market Research (Optional)</h3>
                    <p className="mt-1 text-sm text-neutral-600">Search comps only when needed; core profit does not depend on this.</p>
                  </div>
                  <button type="button" onClick={() => setMarketResearchOpen(!marketResearchOpen)} className="rounded-xl border border-[#f0be45]/40 px-3 py-2 text-sm font-semibold text-[#72530b] hover:bg-[#f0be45]/15">{marketResearchOpen ? "Hide" : "Show"}</button>
                </div>
                {marketResearchOpen && (
                  <div className="mt-3 space-y-3">
                    <Input label="Research query" value={form.researchQuery || ""} onChange={(e) => setForm({ ...form, researchQuery: e.target.value })} placeholder={form.ebayTitle || form.name || "Search phrase"} />
                    <label className="block">
                      <span className="mb-1.5 block text-xs font-semibold text-neutral-600">Research notes</span>
                      <textarea value={form.priceResearchNotes || ""} onChange={(e) => setForm({ ...form, priceResearchNotes: e.target.value })} className="min-h-20 w-full rounded-xl border border-neutral-300 bg-white px-3 py-2 text-sm outline-none transition focus:border-neutral-800 focus:ring-2 focus:ring-neutral-200" placeholder="Condition differences, sold comps, missing parts, bundle notes..." />
                    </label>
                    <div className="flex flex-wrap gap-2">
                      {priceResearchLinks(form).map(([label, href]) => (
                        <a key={label} href={href} target="_blank" rel="noreferrer" className="rounded-xl border border-neutral-300 px-3 py-2 text-sm font-semibold text-neutral-700 hover:bg-neutral-50">{label}</a>
                      ))}
                      {priceResearchLinks(form).length === 0 && <p className="text-sm text-neutral-500">Enter an item name, eBay title, or research query to generate search links.</p>}
                    </div>
                  </div>
                )}
              </div>
            </div>}

            {activeAdvancedSection === "proof" && <>
            <FormSection title="Receipt / evidence record">
              <Select label="Proof type" value={form.proofType || "Eigenbeleg"} onChange={(e) => setForm({ ...form, proofType: e.target.value })}>
                {proofTypes.map((type) => <option key={type}>{type}</option>)}
              </Select>
              <Input label="Proof date" type="date" value={form.proofDate || form.purchaseDate} onChange={(e) => setForm({ ...form, proofDate: e.target.value })} />
              <Input label="Proof amount EUR" value={form.proofAmount || ""} onChange={(e) => setForm({ ...form, proofAmount: e.target.value })} />
              <Input label="No receipt reason" value={form.noReceiptReason || ""} onChange={(e) => setForm({ ...form, noReceiptReason: e.target.value })} placeholder="e.g. private seller did not issue receipt" />
              <Select label="Proof stored externally" value={form.proofStoredExternally || "No"} onChange={(e) => setForm({ ...form, proofStoredExternally: e.target.value })}>
                <option>Yes</option><option>No</option>
              </Select>
              <Input label="Proof file name" value={form.proofFileName || ""} onChange={(e) => setForm({ ...form, proofFileName: e.target.value })} placeholder="receipt-2026-05-17.jpg" />
              <Input label="Proof folder location" className="sm:col-span-2" value={form.proofFolderLocation || ""} onChange={(e) => setForm({ ...form, proofFolderLocation: e.target.value })} placeholder="D:\\ResellIt\\Receipts\\2026-05" />
            </FormSection>

            <div className="rounded-2xl border border-neutral-200 bg-neutral-50/70 p-4">
              <h3 className="text-sm font-semibold text-neutral-950">Proof location</h3>
              <p className="mt-1 text-sm text-neutral-600">Store original receipts/photos in your own folder system; ResellIt records where the proof is located.</p>
              <div className="mt-3 grid gap-3 md:grid-cols-[0.8fr_1.2fr]">
                <label className="block">
                  <span className="mb-1.5 block text-xs font-semibold text-neutral-600">Legacy image attachment</span>
                  <input type="file" accept="image/*" onChange={handleProofImageUpload} className="block w-full rounded-xl border border-neutral-300 bg-white px-3 py-2 text-sm file:mr-3 file:rounded-lg file:border-0 file:bg-neutral-950 file:px-3 file:py-1.5 file:text-sm file:font-semibold file:text-white" />
                  <p className="mt-1 text-xs text-neutral-500">Compatibility only. Prefer file/folder references above.</p>
                </label>
                <label className="block">
                  <span className="mb-1.5 block text-xs font-semibold text-neutral-600">Proof notes</span>
                  <textarea value={form.proofNotes || ""} onChange={(e) => setForm({ ...form, proofNotes: e.target.value })} className="min-h-20 w-full rounded-xl border border-neutral-300 bg-white px-3 py-2 text-sm outline-none transition focus:border-neutral-800 focus:ring-2 focus:ring-neutral-200" placeholder="Photo context, seller note, receipt reference, storage location..." />
                </label>
              </div>
              {form.proofImageDataUrl && (
                <div className="mt-3 flex items-center gap-3">
                  <img src={form.proofImageDataUrl} alt="Proof attachment preview" className="h-16 w-16 rounded-xl border border-neutral-200 object-cover" />
                  <p className="text-sm text-neutral-600">{form.proofImageName || "Attached image stored locally"}</p>
                </div>
              )}
            </div>
            </>}

            {activeAdvancedSection === "listing" && <div className="rounded-2xl border border-neutral-200 bg-white p-4">
              <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                <div>
                  <h3 className="text-sm font-semibold text-neutral-950">Listing Studio</h3>
                  <p className="mt-1 text-sm text-neutral-600">Prepare eBay listing copy locally. No scraping, AI API, or direct eBay connection.</p>
                </div>
                <button type="button" onClick={generateCurrentListingDraft} className="rounded-2xl bg-orange-300 px-4 py-3 text-sm font-semibold text-stone-950 shadow-[0_8px_18px_rgba(154,88,28,0.12)] hover:bg-orange-200">Generate Listing Studio output</button>
              </div>

              <div className="mt-3 flex flex-wrap gap-2">
                {listingResearchLinks(form).map(([label, href]) => (
                  <a key={label} href={href} target="_blank" rel="noreferrer" className="rounded-xl border border-neutral-300 px-3 py-2 text-sm font-semibold text-neutral-700 hover:bg-neutral-50">{label}</a>
                ))}
              </div>
              <div className="mt-4">
                <ListingCompleteness item={form} />
              </div>

              <div className="mt-4 grid gap-3 lg:grid-cols-2">
                <Select label="Language" value={normalizeListingLanguageValue(form)} onChange={(e) => setForm({ ...form, language: e.target.value, listingLanguage: languageLabel(e.target.value) })}>
                  {languageOptions.map(([value, label]) => <option key={value} value={value}>{label}</option>)}
                </Select>
                <div className="rounded-2xl border border-orange-200 bg-orange-50/60 p-3 lg:col-span-2">
                  <p className="text-xs font-semibold uppercase tracking-wide text-orange-800">{formListingSectionHeadings.productDescription}</p>
                  <p className="mt-1 text-xs leading-5 text-stone-600">Describe what the item is, important features, compatibility, and general product information.</p>
                  <div className="mt-3 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
                    <Input label="Brand" value={form.brand || ""} onChange={(e) => setForm({ ...form, brand: e.target.value })} />
                    <Input label="Model" value={form.model || ""} onChange={(e) => setForm({ ...form, model: e.target.value })} />
                    <Input label="Measurements" value={form.measurements || form.sizeSpecs || ""} onChange={(e) => setForm({ ...form, measurements: e.target.value, sizeSpecs: e.target.value })} />
                    <Input label="Colour" value={form.colour || ""} onChange={(e) => setForm({ ...form, colour: e.target.value })} />
                    <label className="block sm:col-span-2 lg:col-span-4">
                      <span className="mb-1.5 block text-xs font-semibold text-neutral-600">Product Description / About Text</span>
                      <textarea value={form.productDescriptionText || ""} onChange={(e) => setForm({ ...form, productDescriptionText: e.target.value })} className="min-h-20 w-full rounded-xl border border-neutral-300 bg-white px-3 py-2 text-sm outline-none transition focus:border-neutral-800 focus:ring-2 focus:ring-neutral-200" />
                    </label>
                    <label className="block sm:col-span-2">
                      <span className="mb-1.5 block text-xs font-semibold text-neutral-600">Compatibility / Platform info</span>
                      <textarea value={form.compatibilityInfo || ""} onChange={(e) => setForm({ ...form, compatibilityInfo: e.target.value })} className="min-h-20 w-full rounded-xl border border-neutral-300 bg-white px-3 py-2 text-sm outline-none transition focus:border-neutral-800 focus:ring-2 focus:ring-neutral-200" />
                    </label>
                    <label className="block sm:col-span-2">
                      <span className="mb-1.5 block text-xs font-semibold text-neutral-600">Key Features</span>
                      <textarea value={form.keyFeatures || ""} onChange={(e) => setForm({ ...form, keyFeatures: e.target.value })} className="min-h-20 w-full rounded-xl border border-neutral-300 bg-white px-3 py-2 text-sm outline-none transition focus:border-neutral-800 focus:ring-2 focus:ring-neutral-200" placeholder="One feature per line or comma-separated" />
                    </label>
                  </div>
                </div>
                <label className="block lg:col-span-2">
                  <span className="mb-1.5 flex flex-wrap items-center justify-between gap-2 text-xs font-semibold text-neutral-600">
                    eBay title
                    <TranslationButtons onTranslate={(target) => openTranslator(target, form.ebayTitle || form.listingTitle || generatedListingTitle(form))} />
                  </span>
                  <div className="flex flex-col gap-2 sm:flex-row">
                    <input value={form.ebayTitle || form.listingTitle || generatedListingTitle(form)} onChange={(e) => updateListingTitle(e.target.value)} className="h-10 w-full rounded-xl border border-neutral-300 bg-white px-3 text-sm outline-none transition focus:border-neutral-800 focus:ring-2 focus:ring-neutral-200" />
                    <button type="button" onClick={() => copyText("title", form.ebayTitle || form.listingTitle || generatedListingTitle(form))} className="rounded-xl border border-orange-200 bg-orange-50 px-3 py-2 text-sm font-semibold text-orange-900 hover:bg-orange-100">Copy Title</button>
                  </div>
                  <span className={`mt-1 block text-xs font-semibold ${(form.ebayTitle || form.listingTitle || generatedListingTitle(form)).length > 80 ? "text-red-700" : "text-stone-500"}`}>{(form.ebayTitle || form.listingTitle || generatedListingTitle(form)).length}/80 characters</span>
                </label>
                <div className="rounded-2xl border border-orange-200 bg-white p-3 lg:col-span-2">
                  <p className="text-xs font-semibold uppercase tracking-wide text-orange-800">{formListingLabels.condition}</p>
                  <div className="mt-3 grid gap-3 sm:grid-cols-2">
                    <Select label="Condition grade" value={form.conditionGrade || ""} onChange={(e) => setForm({ ...form, conditionGrade: e.target.value })}>
                      <option value="">Select condition</option>
                      {conditionGradeOptions.map((grade) => <option key={grade}>{grade}</option>)}
                      {form.conditionGrade && !conditionGradeOptions.includes(form.conditionGrade) && <option>{form.conditionGrade}</option>}
                    </Select>
                    <Select label="Tested status" value={form.testedStatus || "Not specified"} onChange={(e) => setForm({ ...form, testedStatus: e.target.value })}>
                      {testedStatusOptions.map((status) => <option key={status}>{status}</option>)}
                    </Select>
                    <label className="block sm:col-span-2">
                      <span className="mb-1.5 flex flex-wrap items-center justify-between gap-2 text-xs font-semibold text-neutral-600">
                        {conditionDescriptionLabel}
                        <TranslationButtons onTranslate={(target) => openTranslator(target, generatedConditionText(form))} />
                      </span>
                      <textarea value={ebayConditionText(form)} onChange={(e) => setForm({ ...form, ebay: { ...(form.ebay || {}), conditionText: e.target.value } })} className="min-h-24 w-full rounded-xl border border-neutral-300 bg-white px-3 py-2 text-sm outline-none transition focus:border-neutral-800 focus:ring-2 focus:ring-neutral-200" />
                      <span className="mt-1 block text-xs leading-5 text-stone-500">Write the exact condition shown in the eBay condition field.</span>
                    </label>
                    <div className="sm:col-span-2">
                      <ChecklistGrid
                        title="Defect disclosure"
                        items={defectDisclosureItems}
                        value={normalizeBooleanRecord(form.defectDisclosure, defaultDefectDisclosure)}
                        onChange={(defectDisclosure) => setForm({ ...form, defectDisclosure })}
                      />
                    </div>
                    <label className="block sm:col-span-2">
                      <span className="mb-1.5 flex flex-wrap items-center justify-between gap-2 text-xs font-semibold text-neutral-600">
                        {conditionDefectsLabel}
                        <TranslationButtons onTranslate={(target) => openTranslator(target, form.defectsNotes || form.conditionNotes || "")} />
                      </span>
                      <textarea value={form.defectsNotes || form.conditionNotes || ""} onChange={(e) => setForm({ ...form, defectsNotes: e.target.value, conditionNotes: "" })} className="min-h-20 w-full rounded-xl border border-neutral-300 bg-white px-3 py-2 text-sm outline-none transition focus:border-neutral-800 focus:ring-2 focus:ring-neutral-200" />
                      <span className="mt-1 block text-xs leading-5 text-stone-500">Scratches, wear, missing parts, battery condition, etc.</span>
                    </label>
                    <button type="button" onClick={() => copyListingText(form, "condition", formListingLabels.condition.toLowerCase(), generatedConditionText(form))} className="rounded-xl border border-orange-200 bg-orange-50 px-3 py-2 text-sm font-semibold text-orange-900 hover:bg-orange-100 sm:w-fit">Copy Condition Text</button>
                  </div>
                </div>
                <label className="block">
                  <span className="mb-1.5 flex flex-wrap items-center justify-between gap-2 text-xs font-semibold text-neutral-600">
                    Plain description
                    <TranslationButtons onTranslate={(target) => openTranslator(target, form.generatedPlainDescription || form.descriptionText || generateListingDraft(form).description)} />
                  </span>
                  <textarea value={form.generatedPlainDescription || form.descriptionText || ""} onChange={(e) => setForm({ ...form, generatedPlainDescription: e.target.value, descriptionText: e.target.value })} className="min-h-28 w-full rounded-xl border border-neutral-300 bg-white px-3 py-2 text-sm outline-none transition focus:border-neutral-800 focus:ring-2 focus:ring-neutral-200" />
                  <button type="button" onClick={() => copyListingText(form, "plain", formListingLabels.description.toLowerCase(), form.generatedPlainDescription || form.descriptionText || generateListingDraft(form).description)} className="mt-2 rounded-xl border border-orange-200 bg-orange-50 px-3 py-2 text-sm font-semibold text-orange-900 hover:bg-orange-100">Copy Plain Description</button>
                </label>
                <div className="rounded-xl bg-neutral-50 p-3 lg:col-span-2"><p className="text-xs font-semibold text-neutral-500">Included accessories</p><p className="mt-1 text-sm text-neutral-700">{includedAccessoryNames(form.includedAccessories, form.includedItems).join(", ") || "Not specified"}</p></div>
                <label className="block lg:col-span-2">
                  <span className="mb-1.5 flex flex-wrap items-center justify-between gap-2 text-xs font-semibold text-neutral-600">
                    HTML description
                    <TranslationButtons onTranslate={(target) => openTranslator(target, form.generatedHtmlDescription || form.htmlDescription || generateHtmlDescription(form))} />
                  </span>
                  <textarea value={form.generatedHtmlDescription || form.htmlDescription || ""} onChange={(e) => setForm({ ...form, generatedHtmlDescription: e.target.value, htmlDescription: e.target.value })} className="min-h-32 w-full rounded-xl border border-neutral-300 bg-white px-3 py-2 font-mono text-xs outline-none transition focus:border-neutral-800 focus:ring-2 focus:ring-neutral-200" />
                  <button type="button" onClick={() => copyListingText(form, "html", "HTML description", form.generatedHtmlDescription || form.htmlDescription || generateHtmlDescription(form))} className="mt-2 rounded-xl border border-orange-200 bg-orange-50 px-3 py-2 text-sm font-semibold text-orange-900 hover:bg-orange-100">Copy HTML Description</button>
                </label>
                <div className="lg:col-span-2">
                  <ChecklistGrid
                    title="Photo checklist"
                    items={photoChecklistItems}
                    value={normalizeBooleanRecord(form.photoChecklist, defaultPhotoChecklist)}
                    onChange={(photoChecklist) => setForm({ ...form, photoChecklist })}
                  />
                </div>
                {hasListingPreviewInput(form) && (
                  <div className="lg:col-span-2">
                    <p className="mb-1.5 text-xs font-semibold text-neutral-600">{formListingLabels.preview}</p>
                    <div className="max-h-80 overflow-auto rounded-xl border border-neutral-200 bg-neutral-50 p-3">
                      <div dangerouslySetInnerHTML={{ __html: sanitizeHtmlPreview(form.generatedHtmlDescription || form.htmlDescription || generateHtmlDescription(form)) }} />
                    </div>
                  </div>
                )}
              </div>

              <div className="mt-4 rounded-2xl bg-neutral-50 p-3">
                <p className="text-xs font-semibold uppercase tracking-wide text-neutral-500">Editable source fields</p>
                <div className="mt-3 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
                  <label className="block">
                    <span className="mb-1.5 flex flex-wrap items-center justify-between gap-2 text-xs font-semibold text-neutral-600">
                      Shipping notes
                      <TranslationButtons onTranslate={(target) => openTranslator(target, form.shippingNotes || "")} />
                    </span>
                    <input value={form.shippingNotes || ""} onChange={(e) => setForm({ ...form, shippingNotes: e.target.value })} className="h-10 w-full rounded-xl border border-stone-200 bg-white px-3 text-sm text-stone-900 outline-none transition-all duration-150 placeholder:text-stone-400 focus:border-orange-300 focus:ring-2 focus:ring-orange-100/70" placeholder="Tracked DHL..." />
                  </label>
                  <Input label="Research low EUR" value={form.priceResearchLow || form.researchedLowPrice || ""} onChange={(e) => setForm({ ...form, priceResearchLow: e.target.value, researchedLowPrice: e.target.value })} />
                  <Input label="Research mid EUR" value={form.priceResearchMid || form.researchedMidPrice || ""} onChange={(e) => setForm({ ...form, priceResearchMid: e.target.value, researchedMidPrice: e.target.value })} />
                  <Input label="Research high EUR" value={form.priceResearchHigh || form.researchedHighPrice || ""} onChange={(e) => setForm({ ...form, priceResearchHigh: e.target.value, researchedHighPrice: e.target.value })} />
                  <Input label="Chosen listing price EUR" value={form.chosenListingPrice || ""} onChange={(e) => setForm({ ...form, chosenListingPrice: e.target.value })} />
                  <Input label="Research notes" value={form.priceResearchNotes || ""} onChange={(e) => setForm({ ...form, priceResearchNotes: e.target.value })} />
                </div>
                <button type="button" onClick={() => copyText("shipping notes", form.shippingNotes || "")} className="mt-3 rounded-xl border border-orange-200 bg-orange-50 px-3 py-2 text-sm font-semibold text-orange-900 hover:bg-orange-100">Copy Shipping Notes</button>
              </div>
            </div>}

          {activeAdvancedSection === "notes" && <label className="mt-4 block">
            <span className="mb-1.5 block text-xs font-semibold text-neutral-600">Notes</span>
            <textarea value={form.notes} onChange={(e) => setForm({ ...form, notes: e.target.value })} className="min-h-24 w-full rounded-xl border border-neutral-300 px-3 py-2 text-sm outline-none transition focus:border-neutral-800 focus:ring-2 focus:ring-neutral-200" placeholder="Condition, missing receipt reason, storage location, defects, tax notes..." />
          </label>}

          </div>}
        </form>
            </div>
          </div>
        )}

        {unsavedChangesOpen && (
          <ModalDialog title="Unsaved changes" closeLabel="Keep Editing" onClose={keepEditingItem}>
            <p className="text-sm leading-6 text-stone-700">You have changes that haven&apos;t been saved. Discard them and close?</p>
            <div className="mt-5 flex justify-end">
              <button type="button" onClick={discardItemEditorChanges} className="rounded-xl border border-red-300 bg-white px-4 py-2 text-sm font-semibold text-red-700 hover:bg-red-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-red-600">Discard Changes</button>
            </div>
          </ModalDialog>
        )}

        {activeTab === "finance" && (
          <div className="grid gap-4">
            <div className="grid gap-4 xl:grid-cols-2">
              <section className="rounded-3xl border border-neutral-200 bg-white p-4 shadow-sm">
                <div className="flex items-center justify-between gap-3">
                  <div>
                    <h2 className="text-sm font-semibold uppercase tracking-wide text-neutral-950">Core Finance</h2>
                    <p className="mt-1 text-xs text-neutral-500">Monthly, expense, purchase, and import work.</p>
                  </div>
                  <span className="rounded-full bg-lime-50 px-3 py-1 text-xs font-semibold text-lime-800">Active</span>
                </div>
                <div className="mt-4 grid gap-3 sm:grid-cols-2">
                  <button type="button" onClick={() => { setFinanceSection("thisMonth"); setActiveFinancePanel("monthly_closing"); }} className={`rounded-2xl border p-4 text-left transition hover:-translate-y-0.5 hover:shadow-sm ${activeFinancePanel === "monthly_closing" ? "border-[#f0be45]/60 bg-[#f0be45]/20" : "border-[#f0be45]/30 bg-[#f0be45]/10 hover:border-[#f0be45]/50"}`}>
                    <p className="text-sm font-semibold text-neutral-950">Monthly Closing</p>
                    <p className="mt-1 text-xs leading-5 text-neutral-600">Month-end totals and checks.</p>
                  </button>
                  <button type="button" onClick={() => { setFinanceSection("reconciliation"); setActiveFinancePanel("expense_manager"); }} className={`rounded-2xl border p-4 text-left transition hover:-translate-y-0.5 hover:shadow-sm ${activeFinancePanel === "expense_manager" ? "border-[#f0be45]/60 bg-[#f0be45]/20" : "border-[#f0be45]/30 bg-[#f0be45]/10 hover:border-[#f0be45]/50"}`}>
                    <p className="text-sm font-semibold text-neutral-950">Expense Manager</p>
                    <p className="mt-1 text-xs leading-5 text-neutral-600">Add and review expense records.</p>
                  </button>
                  <button type="button" onClick={() => { setPurchaseManagerInitialTransactionId(""); setPurchaseManagerOpen(true); }} className="rounded-2xl border border-[#f0be45]/30 bg-[#f0be45]/10 p-4 text-left transition hover:-translate-y-0.5 hover:border-[#f0be45]/50 hover:shadow-sm">
                    <p className="text-sm font-semibold text-neutral-950">Purchases & Invoices</p>
                    <p className="mt-1 text-xs leading-5 text-neutral-600">Open the existing purchase manager.</p>
                  </button>
                  <button type="button" onClick={() => { setFinanceSection("reconciliation"); setActiveFinancePanel("ebay_reconciliation"); }} className={`rounded-2xl border p-4 text-left transition hover:-translate-y-0.5 hover:shadow-sm ${activeFinancePanel === "ebay_reconciliation" ? "border-[#f0be45]/60 bg-[#f0be45]/20" : "border-[#f0be45]/30 bg-[#f0be45]/10 hover:border-[#f0be45]/50"}`}>
                    <p className="text-sm font-semibold text-neutral-950">eBay Import & Review</p>
                    <p className="mt-1 text-xs leading-5 text-neutral-600">Import and review CSV report batches.</p>
                  </button>
                </div>
              </section>

              <section className="rounded-3xl border border-neutral-200 bg-white p-4 shadow-sm">
                <div className="flex items-center justify-between gap-3">
                  <div>
                    <h2 className="text-sm font-semibold uppercase tracking-wide text-neutral-950">Review & Preparation</h2>
                    <p className="mt-1 text-xs text-neutral-500">Data quality and year-end estimates.</p>
                  </div>
                  <span className="rounded-full bg-lime-50 px-3 py-1 text-xs font-semibold text-lime-800">Active</span>
                </div>
                <div className="mt-4 grid gap-3 sm:grid-cols-2">
                  <button type="button" onClick={() => { setFinanceSection("taxRecords"); setActiveFinancePanel("tax_records"); }} className={`rounded-2xl border p-4 text-left transition hover:-translate-y-0.5 hover:shadow-sm ${activeFinancePanel === "tax_records" ? "border-[#f0be45]/60 bg-[#f0be45]/20" : "border-[#f0be45]/30 bg-[#f0be45]/10 hover:border-[#f0be45]/50"}`}>
                    <p className="text-sm font-semibold text-neutral-950">Financial Data Issues</p>
                    <p className="mt-1 text-xs leading-5 text-neutral-600">Review missing documents, unreconciled purchases, sales gaps, and expense record issues.</p>
                  </button>
                  <button type="button" onClick={() => { setFinanceSection("yearEnd"); setActiveFinancePanel("year_end"); }} className={`rounded-2xl border p-4 text-left transition hover:-translate-y-0.5 hover:shadow-sm ${activeFinancePanel === "year_end" ? "border-[#f0be45]/60 bg-[#f0be45]/20" : "border-[#f0be45]/30 bg-[#f0be45]/10 hover:border-[#f0be45]/50"}`}>
                    <p className="text-sm font-semibold text-neutral-950">Year-End & EÜR Estimate</p>
                    <p className="mt-1 text-xs leading-5 text-neutral-600">Preparation estimate using current item-based totals.</p>
                  </button>
                </div>
              </section>

              <section className="rounded-3xl border border-neutral-200 bg-stone-50 p-4 xl:col-span-2">
                <div className="flex items-center justify-between gap-3">
                  <div>
                    <h2 className="text-sm font-semibold uppercase tracking-wide text-neutral-700">Planned</h2>
                    <p className="mt-1 text-xs text-neutral-500">Future finance outputs and matching tools.</p>
                  </div>
                  <span className="rounded-full bg-stone-100 px-3 py-1 text-xs font-semibold text-stone-600">Disabled</span>
                </div>
                <div className="mt-3 flex flex-wrap gap-2">
                  {[
                    ["Profit Report", "Detailed reporting."],
                    ["Accountant Export", "Accountant-ready package."],
                    ["Payout Matching", "Match platform payouts."],
                  ].map(([label, description]) => (
                    <button key={label} type="button" disabled title={description} className="rounded-xl border border-stone-200 bg-white px-3 py-2 text-left opacity-70">
                      <p className="text-xs font-semibold text-stone-600">{label}</p>
                    </button>
                  ))}
                </div>
              </section>
            </div>
          </div>
        )}

        {purchaseManagerOpen && (
          <PurchaseInvoiceManager
            items={items}
            transactions={purchaseTransactions}
            allocations={purchaseAllocations}
            evidenceRecords={evidenceRecords}
            onClose={() => { setPurchaseManagerOpen(false); setPurchaseManagerInitialTransactionId(""); }}
            onSaveTransaction={savePurchaseTransaction}
            onDeleteTransaction={deletePurchaseTransaction}
            onAddAllocations={addPurchaseAllocations}
            onSaveAllocation={savePurchaseAllocation}
            onRemoveAllocation={unlinkPurchaseAllocation}
            onSaveEvidence={savePurchaseEvidence}
            onCreatePurchaseWithItems={createPurchaseWithItems}
            initialTransactionId={purchaseManagerInitialTransactionId}
          />
        )}

        <section className="grid gap-4">
          {activeTab === "stock" && <WorkflowWorkspace key="stock-workspace" mode="stock" stockIntakeFocus={stockIntakeFocus} items={items} records={normalizedEbayRecords} onOpenItem={editItem} onOpenListing={item => editItem(item, "listing")} onAdd={openNewItemEditor} onGpt={openGptItemImport} onPurchases={() => {setPurchaseManagerInitialTransactionId("");setPurchaseManagerOpen(true);}} onOther={() => openSalesQueue()} onAdvanced={() => setShowStockDetails(value=>!value)} advancedOpen={showStockDetails} />}
          {activeTab === "stock" && showStockDetails && <StockWorkflow defaultOpen={true} items={items} onOpenItem={editItem} onSave={(id, stockWorkflow) => persist(items.map(item => item.id === id ? {...item,stockWorkflow} : item))} />}
          {activeTab === "stock" && (showStockDetails || gptItemImportOpen) && (
            <InventoryTable
              items={items}
              stockTimelineItems={stockTimelineItems}
              stockTimelineGroups={stockTimelineGroups}
              stockDashboard={stockDashboard}
              stockQuickFilterCounts={stockQuickFilterCounts}
              stockTimelineTotals={stockTimelineTotals}
              stockTableWidth={stockTableWidth}
              visibleStockColumnKeys={visibleStockColumnKeys}
              stockColumnWidths={stockColumnWidths}
              stockViewMode={stockViewMode}
              stockFilterMenu={stockFilterMenu}
              stockActiveFilterCount={stockActiveFilterCount}
              quickAddItem={quickAddItem}
              inventorySearch={inventorySearch}
              inventoryTimelineGrouping={inventoryTimelineGrouping}
              inventoryClassification={inventoryClassification}
              inventoryStatus={inventoryStatus}
              inventoryTimelineMonth={inventoryTimelineMonth}
              inventoryCategory={inventoryCategory}
              inventoryIssueFilter={inventoryIssueFilter}
              inventorySort={inventorySort}
              categoryOptions={categoryOptions}
              classificationOptions={classificationOptions}
              complianceReadinessByItemId={complianceReadinessByItemId}
              complianceStatusLabel={taxReadinessStatusLabel}
              sellerClassificationLabel={sellerClassificationLabel}
              statusLabel={statusLabel}
              statusOptions={statusOptions}
              stockColumnLabelMap={STOCK_COLUMN_LABEL_MAP}
              money={money}
              isSoldStatus={isSoldStatus}
              quickProofStatus={quickProofStatus}
              needsProofRecord={needsProofRecord}
              itemProfitValue={itemProfitValue}
              expectedListingValue={expectedListingValue}
              stockResizeHandle={stockResizeHandle}
              onOpenNewItemEditor={openNewItemEditor}
              onCreateGptItem={createGptImportedItem}
              gptItemImportOpen={gptItemImportOpen}
              onSetGptItemImportOpen={setGptItemImportOpen}
              gptItemDefaults={{ ...emptyItem, status: "Draft", language: "de", listingLanguage: "German" }}
              onOpenPurchaseManager={() => { setPurchaseManagerInitialTransactionId(""); setPurchaseManagerOpen(true); }}
              onCreateQuickLedgerItem={createQuickLedgerItem}
              onSetQuickAddItem={setQuickAddItem}
              onSetStockFilterMenu={setStockFilterMenu}
              onSetInventorySearch={setInventorySearch}
              onSetInventoryTimelineGrouping={setInventoryTimelineGrouping}
              onSetInventoryClassification={setInventoryClassification}
              onSetInventoryStatus={setInventoryStatus}
              onSetInventoryTimelineMonth={setInventoryTimelineMonth}
              onSetInventoryCategory={setInventoryCategory}
              onSetInventoryIssueFilter={setInventoryIssueFilter}
              onSetInventorySort={setInventorySort}
              onSetStockViewMode={setStockViewMode}
              onResetStockColumnWidths={resetStockColumnWidths}
              onUpdateItemField={updateItemField}
              onUpdateItemProofStatus={updateItemProofStatus}
              onEditItem={editItem}
              onDuplicateItem={duplicateItem}
              onMoveToPersonalCollection={moveItemToPersonalCollectionById}
              onDeleteItem={deleteItem}
            />
          )}

          {DISABLED_LEGACY_UI && activeTab === "stock" && ["needsAttention", "inventory", "readyToList"].includes(stockSection) && (
            <div className="grid gap-5">
              <SectionHeader title={stockSectionDetails[stockSection][0]} subtitle={stockSectionDetails[stockSection][1]} count={stockSectionItems.length} />

              <div className="rounded-3xl border border-[#b7412e]/10 bg-white p-5 shadow-sm">
                <div className="mb-4 flex items-center gap-3 border-b border-stone-100 pb-3">
                  <div className="h-8 w-1 rounded-full bg-[#b7412e]" />
                  <div>
                    <h3 className="text-sm font-semibold text-stone-950">Queue health</h3>
                    <p className="text-xs text-stone-500">Counts that explain why items need action.</p>
                  </div>
                </div>
                <div className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-6">
                  <StatCard icon={Package} label="Total items" value={inventoryHealth.totalItems} />
                  <StatCard icon={Euro} label="Unsold inventory value" value={money(inventoryHealth.unsoldInventoryValue)} />
                  <StatCard icon={ReceiptText} label="Missing proof" value={inventoryHealth.missingProofCount} />
                  <StatCard icon={ShoppingCart} label="Missing price research" value={inventoryHealth.missingPriceResearchCount} />
                  <StatCard icon={FileText} label="Missing listing draft" value={inventoryHealth.missingListingDraftCount} />
                  <StatCard icon={FileText} label="Review later" value={inventoryHealth.reviewLaterCount} />
                </div>
              </div>

              <div className="rounded-3xl border border-stone-200 bg-[#fffdf8] p-4 shadow-sm">
                <div className="mb-4 flex items-center gap-3 border-b border-stone-200/70 pb-3">
                  <div className="h-8 w-1 rounded-full bg-[#b7412e]/80" />
                  <div>
                    <h3 className="text-sm font-semibold text-stone-950">Inventory controls</h3>
                    <p className="text-xs text-stone-500">Search, filter, and sort this subsection without changing records.</p>
                  </div>
                </div>
                <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-4">
                  <Input label="Search inventory" value={inventorySearch} onChange={(e) => setInventorySearch(e.target.value)} placeholder="Name, category, eBay title, source..." />
                  <Select label="Classification" value={inventoryClassification} onChange={(e) => setInventoryClassification(e.target.value)}>
                    <option>All classifications</option>
                    {classificationOptions.map((classification) => <option key={classification}>{classification}</option>)}
                  </Select>
                  <Select label="Status" value={inventoryStatus} onChange={(e) => setInventoryStatus(e.target.value)}>
                    <option>All statuses</option>
                    {statusOptions.map((status) => <option key={status} value={status}>{statusLabel(status)}</option>)}
                  </Select>
                  <Select label="Sort" value={inventorySort} onChange={(e) => setInventorySort(e.target.value)}>
                    <option>Newest purchase date</option>
                    <option>Oldest purchase date</option>
                    <option>Highest expected/listing value</option>
                    <option>Highest final sale price</option>
                    <option>Highest estimated profit</option>
                    <option>Missing proof first</option>
                  </Select>
                </div>
                <div className="mt-3">
                  <button type="button" onClick={() => setAdvancedInventoryFiltersOpen(!advancedInventoryFiltersOpen)} className="rounded-xl border border-neutral-300 px-3 py-2 text-sm font-semibold text-neutral-700 hover:bg-neutral-50">
                    {advancedInventoryFiltersOpen ? "Hide advanced filters" : "Advanced filters"}
                  </button>
                </div>
                {advancedInventoryFiltersOpen && (
                  <div className="mt-3 grid gap-3 md:grid-cols-2 xl:grid-cols-4">
                    <Select label="Category" value={inventoryCategory} onChange={(e) => setInventoryCategory(e.target.value)}>
                      <option>All categories</option>
                      {categoryOptions.map((category) => <option key={category}>{category}</option>)}
                    </Select>
                    <Select label="Inventory filter" value={inventoryIssueFilter} onChange={(e) => setInventoryIssueFilter(e.target.value)}>
                      <option>All items</option>
                      <option>Missing proof</option>
                      <option>Missing price research</option>
                      <option>Missing listing draft</option>
                      <option>Review later</option>
                      <option>Sold only</option>
                      <option>Unsold only</option>
                    </Select>
                  </div>
                )}
              </div>

              <div className="rounded-3xl border border-stone-200 bg-[#fffdf8] p-4 shadow-sm">
                <div className="mb-4 flex items-center gap-3 border-b border-stone-200/70 pb-3">
                  <div className="h-8 w-1 rounded-full bg-[#b7412e]/80" />
                  <div>
                    <h3 className="text-sm font-semibold text-stone-950">{stockSectionDetails[stockSection][0]} items</h3>
                    <p className="text-xs text-stone-500">Operational item cards grouped under the selected workflow queue.</p>
                  </div>
                </div>
              <div className="grid gap-3">
                {stockSectionItems.length === 0 && <p className="rounded-3xl border border-neutral-200 bg-white p-5 text-sm text-neutral-600 shadow-sm">No inventory items match the current filters.</p>}
                {stockSectionItems.map((item) => (
                  <article key={item.id} className="premium-card rounded-2xl border border-neutral-200 bg-white p-3 shadow-sm">
                    <div className="grid gap-3 xl:grid-cols-[1fr_auto] xl:items-center">
                      <div className="grid gap-3 md:grid-cols-[1.2fr_0.8fr_0.8fr] md:items-center">
                        <div>
                          <div className="flex flex-wrap items-center gap-2">
                            <h3 className="font-semibold text-neutral-950">{item.name}</h3>
                            <span className="rounded-full bg-stone-900 px-3 py-1 text-xs font-medium text-amber-50">{itemClassification(item)}</span>
                            <span className={`rounded-full border px-3 py-1 text-xs font-semibold ${statusBadgeClass(item)}`}>{itemStatus(item)}</span>
                          </div>
                          <p className="mt-1 text-sm text-neutral-600">{item.category || "No category"} / bought {item.purchaseDate || "no date"}</p>
                        </div>
                        <div className="grid grid-cols-2 gap-2 text-sm">
                          <div className="rounded-xl bg-neutral-50 p-3"><p className="text-xs text-neutral-500">Expected</p><p className="font-semibold">{money(expectedListingValue(item))}</p></div>
                          <div className="rounded-xl bg-neutral-50 p-3"><p className="text-xs text-neutral-500">Final sale</p><p className="font-semibold">{money(finalSaleValue(item))}</p></div>
                        </div>
                        <div className="grid grid-cols-2 gap-2 text-sm">
                          <div className="rounded-xl bg-neutral-50 p-3"><p className="text-xs text-neutral-500">Profit</p><p className="font-semibold">{money(itemProfitValue(item))}</p></div>
                          <div className="rounded-xl bg-neutral-50 p-3"><p className="text-xs text-neutral-500">Health</p><p className="font-semibold">{[needsProofRecord(item) && "Proof", !hasPriceResearch(item) && "Price", !hasListingDraft(item) && "Draft", itemClassification(item) === DEFAULT_CLASSIFICATION && "Review"].filter(Boolean).join(", ") || "OK"}</p></div>
                        </div>
                      </div>
                      <div className="flex flex-wrap gap-1.5 xl:max-w-sm xl:justify-end">
                        <button type="button" onClick={() => editItem(item)} className="rounded-xl border border-neutral-300 px-3 py-1.5 text-xs font-semibold text-neutral-700 hover:bg-neutral-50">Edit</button>
                        <button type="button" onClick={() => duplicateItem(item)} className="rounded-xl border border-neutral-300 px-3 py-1.5 text-xs font-semibold text-neutral-700 hover:bg-neutral-50">Duplicate</button>
                        {["Ready to List", "Listed", "Sold", "Shipped", "Complete"].map((status) => (
                          <button key={status} type="button" onClick={() => updateItemStatus(item.id, status)} className={`rounded-xl border px-3 py-1.5 text-xs font-semibold ${itemStatusValue(item) === status ? statusBadgeClass({ status }) : "border-neutral-300 text-neutral-700 hover:bg-[#f0be45]/20"}`}>{statusLabel(status)}</button>
                        ))}
                      </div>
                    </div>
                  </article>
                ))}
              </div>
              </div>
            </div>
          )}

          {DISABLED_LEGACY_UI && activeTab === "stock" && stockSection === "listingStudio" && (
            <div className="grid gap-5">
              <SectionHeader title={stockSectionDetails.listingStudio[0]} subtitle={stockSectionDetails.listingStudio[1]} count={items.length} />

              <div className="rounded-3xl border border-[#b7412e]/10 bg-white p-5 shadow-sm">
                <div className="mb-4 flex items-center gap-3 border-b border-stone-100 pb-3">
                  <div className="h-8 w-1 rounded-full bg-[#b7412e]" />
                  <div>
                    <h3 className="text-sm font-semibold text-stone-950">Listing readiness</h3>
                    <p className="text-xs text-stone-500">Draft coverage across the current stock catalogue.</p>
                  </div>
                </div>
                <StatCard icon={FileText} label="Missing listing draft" value={inventoryHealth.missingListingDraftCount} sub={`${items.length} total items`} />
              </div>

              <div className="rounded-3xl border border-stone-200 bg-[#fffdf8] p-4 shadow-sm">
                <div className="mb-4 flex items-center gap-3 border-b border-stone-200/70 pb-3">
                  <div className="h-8 w-1 rounded-full bg-[#b7412e]/80" />
                  <div>
                    <h3 className="text-sm font-semibold text-stone-950">Listing workbench</h3>
                    <p className="text-xs text-stone-500">Open item editing to create or refine listing copy and HTML.</p>
                  </div>
                </div>
              <div className="grid gap-3">
                {items.length === 0 && <p className="rounded-3xl border border-neutral-200 bg-white p-5 text-sm text-neutral-600 shadow-sm">No items yet. Add an item first, then prepare its listing here.</p>}
                {items.map((item) => {
                  const draft = generateListingDraft(item);
                  const draftLabels = listingLabels(item);
                  const hasPlainDescription = Boolean(item.descriptionText);
                  const hasHtmlDescription = Boolean(item.htmlDescription);
                  return (
                    <article key={item.id} className="premium-card rounded-3xl border border-neutral-200 bg-white p-4 shadow-sm">
                      <div className="grid gap-4 xl:grid-cols-[1fr_auto] xl:items-start">
                        <div className="space-y-3">
                          <div className="flex flex-wrap items-center gap-2">
                            <h3 className="font-semibold text-neutral-950">{item.name}</h3>
                            <span className="rounded-full bg-stone-900 px-3 py-1 text-xs font-medium text-amber-50">{itemClassification(item)}</span>
                            <span className={`rounded-full border px-3 py-1 text-xs font-semibold ${statusBadgeClass(item)}`}>{itemStatus(item)}</span>
                          </div>
                          <div className="grid gap-2 md:grid-cols-2 xl:grid-cols-4">
                            <div className="rounded-xl bg-neutral-50 p-3">
                              <p className="text-xs font-semibold text-neutral-500">{draftLabels.title}</p>
                              <p className="mt-1 text-sm font-semibold text-neutral-900">{draft.title || draftLabels.missing}</p>
                            </div>
                            <div className="rounded-xl bg-neutral-50 p-3">
                              <p className="text-xs font-semibold text-neutral-500">{draftLabels.condition}</p>
                              <p className="mt-1 line-clamp-3 whitespace-pre-wrap text-sm text-neutral-700">{draft.condition || draftLabels.missing}</p>
                            </div>
                            <div className={`rounded-xl p-3 ${hasPlainDescription ? "bg-lime-50 text-lime-900" : "bg-red-50 text-red-800"}`}>
                              <p className="text-xs font-semibold opacity-75">{draftLabels.description}</p>
                              <p className="mt-1 text-sm font-semibold">{hasPlainDescription ? draftLabels.exists : draftLabels.missing}</p>
                            </div>
                            <div className={`rounded-xl p-3 ${hasHtmlDescription ? "bg-lime-50 text-lime-900" : "bg-red-50 text-red-800"}`}>
                              <p className="text-xs font-semibold opacity-75">HTML description</p>
                              <p className="mt-1 text-sm font-semibold">{hasHtmlDescription ? draftLabels.exists : draftLabels.missing}</p>
                            </div>
                          </div>
                        </div>
                        <button type="button" onClick={() => editItem(item)} className="inline-flex w-full items-center justify-center rounded-2xl bg-orange-300 px-4 py-3 text-sm font-semibold text-stone-950 shadow-[0_8px_18px_rgba(154,88,28,0.12)] hover:bg-orange-200 xl:w-auto">
                          {hasListingDraft(item) ? "Edit listing" : "Open Listing Studio"}
                        </button>
                      </div>
                    </article>
                  );
                })}
              </div>
              </div>
            </div>
          )}

          {activeTab === "dashboard" && (
            <div className="grid gap-4" data-testid="dashboard-command-center">
              <section className="overflow-hidden rounded-3xl border border-[#3f2b24]/40 bg-[#fff8ea] shadow-[0_18px_38px_rgba(41,37,36,0.1)]">
                <div className="h-1.5 bg-gradient-to-r from-[#b7412e] via-[#f0be45] to-[#1f9d99]" />
                <div className="p-4 sm:p-5">
                  <div className="mb-4">
                    <p className="text-xs font-bold uppercase tracking-[0.16em] text-[#8f3124]">Current Position</p>
                    <h2 className="mt-1 text-xl font-semibold text-stone-950">Your business at a glance</h2>
                  </div>
                  <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-4 2xl:grid-cols-7">
                    {[
                      ["Active Stock", dashboardPosition.activeStock, "Current inventory"],
                      ["Stock Cost", money(dashboardPosition.stockCost), "Unsold inventory"],
                      ["Listed", dashboardPosition.listed, "Listed inventory"],
                      ["Listed Value", money(dashboardPosition.listedValue), "Listed inventory"],
                      ["Sold / Complete", dashboardPosition.soldComplete, "Current statuses"],
                      ["This Month Sales", money(monthlySummary.salesTotal), "Current month"],
                      ["This Month Item Profit", money(monthlySummary.profit), "Current month"],
                    ].map(([label, value, scope]) => (
                      <div key={label} className="min-w-0 rounded-2xl border border-[#ddcdb5] bg-white/85 p-3 shadow-sm">
                        <p className="text-[10px] font-bold uppercase tracking-wide text-stone-500">{label}</p>
                        <p className="mt-1 truncate text-xl font-semibold text-stone-950 sm:text-2xl" title={String(value)}>{value}</p>
                        <p className="mt-1 text-[11px] text-stone-500">{scope}</p>
                      </div>
                    ))}
                  </div>
                </div>
              </section>

              <section className="rounded-3xl border border-stone-200 bg-white/90 p-4 shadow-sm">
                <p className="text-xs font-semibold uppercase tracking-wide text-stone-500">Primary Actions</p>
                <div className="mt-3 grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-5">
                  {[
                    ["Add Item", openNewItemEditor, "Create inventory"],
                    ["Stock Control", () => openStockQueue("all"), "Open stock register"],
                    ["Sales", () => openSalesQueue(), "Open Sales Hub"],
                    ["Finance", () => { setActiveTab("finance"); setActiveFinancePanel(null); }, "Open Finance Hub"],
                    ["Tools", () => { setActiveTab("tools"); setActiveToolPanel(null); }, "Open Tools Hub"],
                  ].map(([label, action, description]) => (
                    <button key={label} type="button" onClick={action} className="rounded-2xl border border-[#cdbb9d] bg-[#fffdf8] px-3 py-3 text-left transition hover:-translate-y-0.5 hover:border-[#6d493d] hover:bg-white hover:shadow-sm">
                      <span className="block text-sm font-semibold text-stone-950">{label}</span>
                      <span className="mt-1 block text-xs text-stone-500">{description}</span>
                    </button>
                  ))}
                </div>
              </section>

              <section className="rounded-3xl border border-[#e9c89a] bg-[#fffaf0] p-4 shadow-sm">
                <div className="flex items-end justify-between gap-3">
                  <div>
                    <p className="text-xs font-semibold uppercase tracking-wide text-[#8f3124]">Attention Needed</p>
                    <h2 className="mt-1 text-lg font-semibold text-stone-950">Work that needs a decision</h2>
                  </div>
                </div>
                {todayWorkflow.readyToList.length || dashboardSalesDataGapCount || salesWorkflow.problemItems.length || todayWorkflow.needsListing.length || todayWorkflow.missingProof.length || complianceSummary.incomplete || complianceSummary.needsEigenbeleg ? (
                  <div className="mt-3 grid gap-2 sm:grid-cols-2 xl:grid-cols-3">
                    {[
                      ["Ready for Listing", todayWorkflow.readyToList.length, () => openStockQueue("readyToList", "Ready for Listing")],
                      ["Sales Data Gaps", dashboardSalesDataGapCount, () => openSalesQueue("sales_data_gaps")],
                      ["Sales Issues", salesWorkflow.problemItems.length, () => openSalesQueue("problemItems")],
                      ["Needs Listing Preparation", todayWorkflow.needsListing.length, () => openStockQueue("needsAttention", "Needs Listing Preparation")],
                      ["Missing Proof", todayWorkflow.missingProof.length, () => openStockQueue("needsAttention", "Missing Proof")],
                      ["Compliance Issues", complianceSummary.incomplete + complianceSummary.needsEigenbeleg, () => { setActiveTab("tools"); setActiveToolPanel("compliance_center"); }],
                    ].filter(([, count]) => count > 0).map(([label, count, action]) => (
                      <button key={label} type="button" onClick={action} className="flex items-center justify-between gap-3 rounded-2xl border border-orange-200 bg-white px-3 py-2.5 text-left transition hover:border-orange-300 hover:bg-orange-50">
                        <span className="text-sm font-semibold text-stone-800">{label}</span>
                        <span className="min-w-8 rounded-full bg-[#8f3124] px-2 py-1 text-center text-xs font-bold text-white">{count}</span>
                      </button>
                    ))}
                  </div>
                ) : (
                  <p className="mt-3 rounded-2xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm font-medium text-emerald-900">Nothing currently needs attention.</p>
                )}
              </section>

              <section>
                <div className="mb-3">
                  <p className="text-xs font-semibold uppercase tracking-wide text-stone-500">Recent Activity</p>
                  <h2 className="mt-1 text-lg font-semibold text-stone-950">Latest purchases and completed sales</h2>
                </div>
                <div className="grid gap-4 lg:grid-cols-2">
                  {[
                    ["Recent Purchases", dashboardRecentPurchases, "purchaseDate", (item) => money(item.purchasePrice)],
                    ["Recent Completed Sales", dashboardRecentCompletedSales, "saleDate", (item) => money(finalSaleValue(item))],
                  ].map(([title, activityItems, dateKey, valueForItem]) => (
                    <div key={title} className="rounded-3xl border border-stone-200 bg-white/90 p-4 shadow-sm">
                      <h3 className="font-semibold text-stone-950">{title}</h3>
                      {activityItems.length ? (
                        <div className="mt-3 divide-y divide-stone-100">
                          {activityItems.map((item) => (
                            <button key={item.id} type="button" onClick={() => editItem(item)} className="flex w-full items-center justify-between gap-3 py-2.5 text-left hover:bg-stone-50">
                              <span className="min-w-0">
                                <span className="block truncate text-sm font-semibold text-stone-800" title={item.name || "Untitled item"}>{item.name || "Untitled item"}</span>
                                <span className="block text-xs text-stone-500">{item[dateKey]}</span>
                              </span>
                              <span className="shrink-0 text-sm font-semibold tabular-nums text-stone-950">{valueForItem(item)}</span>
                            </button>
                          ))}
                        </div>
                      ) : (
                        <p className="mt-3 rounded-2xl bg-stone-50 px-4 py-5 text-sm text-stone-500">No {title.toLowerCase()} to show yet.</p>
                      )}
                    </div>
                  ))}
                </div>
              </section>
            </div>
          )}

          {DISABLED_LEGACY_UI && activeTab === "dashboard" && (
            <div className="grid gap-4 lg:grid-cols-[1.2fr_0.8fr]">
              <div className="rounded-3xl border border-neutral-200 bg-white p-5 shadow-sm">
                <h2 className="text-lg font-semibold text-neutral-950">Monthly reseller dashboard</h2>
                <p className="mt-1 text-sm text-neutral-600">Working view for the current month. Use it to compare eBay sales against purchases, fees, shipping, and missing receipt records before preparing your monthly bookkeeping pack.</p>
                <div className="mt-4 grid gap-3 sm:grid-cols-2">
                  <StatCard icon={ShoppingCart} label="Sales" value={money(monthlySummary.salesTotal)} />
                  <StatCard icon={ReceiptText} label="Inventory cash spent" value={money(monthlySummary.purchaseTotal)} />
                  <StatCard icon={Euro} label="Fees + shipping" value={money(monthlySummary.feesTotal)} />
                  <StatCard icon={Package} label="Inventory items" value={items.length} sub={`${summary.sold} sold total`} />
                </div>
                <div className="mt-4 rounded-2xl border border-orange-100 bg-[#fffaf0] p-3">
                  <div className="flex flex-col gap-1 sm:flex-row sm:items-end sm:justify-between">
                    <div>
                      <h3 className="text-sm font-semibold text-neutral-950">Today workflow</h3>
                      <p className="text-xs text-neutral-500">Quick queues for the next daily actions.</p>
                    </div>
                    <button type="button" onClick={() => openStockQueue("needsAttention")} className="text-left text-xs font-semibold text-orange-700 hover:text-orange-900 sm:text-right">Open Stock Control</button>
                  </div>
                  <div className="mt-3 grid gap-2 sm:grid-cols-2 xl:grid-cols-4">
                    {[
                      ["Items to research", todayWorkflow.toResearch.length, "stock", "needsAttention", "Price checks"],
                      ["Ready to list", todayWorkflow.readyToList.length, "stock", "readyToList", "Listing queue"],
                      ["Sold not shipped", todayWorkflow.soldNotShipped.length, "sales", "awaitingShipment", "Ship next"],
                      ["Missing proof", todayWorkflow.missingProof.length, "stock", "needsAttention", "Proof gaps"],
                    ].map(([label, value, tab, section, sub]) => (
                      <button key={label} type="button" onClick={() => { if (tab === "stock") openStockQueue(section, label === "Items to research" ? "Missing price research" : label === "Missing proof" ? "Missing proof" : "All items"); else openSalesQueue(section); }} className="rounded-xl border border-stone-200 bg-white p-3 text-left transition hover:border-[#f0be45]/60 hover:bg-[#f0be45]/10">
                        <div className="flex items-start justify-between gap-2">
                          <p className="text-xs font-semibold text-stone-500">{label}</p>
                          <span className="rounded-full bg-stone-100 px-2 py-0.5 text-[11px] font-semibold text-stone-600">{sub}</span>
                        </div>
                        <p className="mt-1 text-2xl font-semibold text-stone-950">{value}</p>
                      </button>
                    ))}
                  </div>
                </div>
                <div className="mt-4 rounded-2xl border border-neutral-200 bg-neutral-50/70 p-4">
                  <h3 className="text-sm font-semibold text-neutral-950">Classification counts</h3>
                  <div className="mt-3 grid gap-3 sm:grid-cols-2">
                    {classificationOptions.map((classification) => (
                      <div key={classification} className="rounded-xl bg-white p-3">
                        <p className="text-xs font-semibold text-neutral-600">{classification}</p>
                        <p className="mt-1 text-2xl font-semibold text-neutral-950">{classificationCounts[classification] || 0}</p>
                      </div>
                    ))}
                  </div>
                </div>
              </div>
              <div className="rounded-3xl border border-neutral-200 bg-white p-5 shadow-sm">
                <h2 className="text-lg font-semibold text-neutral-950">German tax-prep checklist</h2>
                <div className="mt-4 space-y-3 text-sm text-neutral-700">
                  <p className="rounded-2xl bg-neutral-50 p-3">1. Record every sourced item with purchase date, seller/source, location, and payment method.</p>
                  <p className="rounded-2xl bg-neutral-50 p-3">2. Attach receipt status or prepare an Eigenbeleg when no formal receipt exists.</p>
                  <p className="rounded-2xl bg-neutral-50 p-3">3. Reconcile monthly eBay sales, fees, shipping, returns, and inventory status.</p>
                  <p className="rounded-2xl bg-neutral-50 p-3">4. Review EÜR-style yearly totals before sending records to tax software or a Steuerberater.</p>
                </div>
              </div>
            </div>
          )}

          {DISABLED_LEGACY_UI && (
            <div className="grid gap-5">
              <div className="rounded-3xl border border-stone-200 bg-[#fffdf8] p-5 shadow-[0_12px_32px_rgba(41,37,36,0.05)]">
                <div className="flex flex-col gap-2 md:flex-row md:items-end md:justify-between">
                  <div>
                    <div className="mb-3 h-1 w-14 rounded-full bg-[#b7412e]" />
                    <p className="text-xs font-semibold uppercase tracking-wide text-[#b7412e]">Receipt Records</p>
                    <h2 className="mt-1 text-xl font-semibold text-stone-950">Tax Proof Manager</h2>
                    <p className="mt-1 text-sm leading-6 text-stone-600">Check which purchases have a receipt record, which need attention, and where external files are stored.</p>
                  </div>
                  <p className="rounded-2xl border border-[#b7412e]/15 bg-[#b7412e]/8 px-3 py-2 text-sm font-semibold text-[#8f3124]">{items.length} items</p>
                </div>
                <div className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
                  <StatCard icon={Package} label="Total items" value={proofSummary.totalItems} />
                  <StatCard icon={ReceiptText} label="Complete" value={proofSummary.proofComplete} />
                  <StatCard icon={FileText} label="Missing Proof" value={proofSummary.missingProof} />
                  <StatCard icon={FileText} label="Eigenbeleg Needed" value={proofSummary.needsEigenbeleg} />
                  <StatCard icon={ReceiptText} label="External references" value={proofSummary.externallyStored} />
                </div>
              </div>

              <div className="rounded-3xl border border-lime-100 bg-white p-5 shadow-sm">
                <div className="mb-4 flex flex-col gap-1 border-b border-lime-100 pb-3">
                  <h3 className="text-lg font-semibold text-stone-950">Complete Records</h3>
                  <p className="text-sm text-stone-600">Items with a usable receipt record or tax proof reference.</p>
                </div>
                <div className="grid gap-3">
                  {receiptRecordGroups.complete.length === 0 && <p className="rounded-2xl bg-stone-50 p-4 text-sm text-stone-600">No complete receipt records yet.</p>}
                  {receiptRecordGroups.complete.map((item) => (
                    <article key={item.id} className="rounded-2xl border border-lime-100 bg-lime-50/45 p-4">
                      <div className="grid gap-3 lg:grid-cols-[1fr_auto] lg:items-center">
                        <div>
                          <div className="flex flex-wrap items-center gap-2">
                            <h4 className="font-semibold text-stone-950">{item.name}</h4>
                            <span className="rounded-full bg-lime-100 px-3 py-1 text-xs font-semibold text-lime-800">Complete</span>
                          </div>
                          <p className="mt-1 text-sm text-stone-600">{item.proofType || item.receiptType || "Receipt Record"} / {item.purchaseDate || "no date"} / {money(item.proofAmount || item.purchasePrice)}</p>
                        </div>
                        <button type="button" onClick={() => editItem(item)} className="rounded-xl border border-lime-200 bg-white px-3 py-2 text-sm font-semibold text-lime-800 hover:bg-lime-50">Edit record</button>
                      </div>
                    </article>
                  ))}
                </div>
              </div>

              <div className="rounded-3xl border border-[#b7412e]/15 bg-[#fffdf8] p-5 shadow-sm">
                <div className="mb-4 flex flex-col gap-1 border-b border-[#b7412e]/10 pb-3">
                  <h3 className="text-lg font-semibold text-stone-950">Needs Attention</h3>
                  <p className="text-sm text-stone-600">Missing proof, Eigenbeleg tasks, missing receipt notes, or items marked for review.</p>
                </div>
                <div className="grid gap-3">
                {receiptRecordGroups.needsAttention.length === 0 && receiptRecordGroups.expensesMissingNotes.length === 0 && <p className="rounded-2xl bg-white p-4 text-sm text-stone-600">No receipt records need attention.</p>}
                {receiptRecordGroups.needsAttention.map((item) => {
                  const eigenbelegOpen = expandedEigenbelegId === item.id;
                  const statusLabel = needsProofRecord(item) ? "Missing Proof" : needsEigenbeleg(item) ? "Eigenbeleg Needed" : "Review Needed";
                  const statusClass = needsProofRecord(item) ? "bg-red-50 text-red-700 border-red-100" : needsEigenbeleg(item) ? "bg-[#f0be45]/25 text-[#6f4e05] border-[#f0be45]/30" : "bg-orange-50 text-orange-800 border-orange-100";
                  return (
                    <article key={item.id} className="premium-card rounded-2xl border border-stone-200 bg-white p-4 shadow-sm">
                      <div className="grid gap-3 lg:grid-cols-[1fr_auto] lg:items-start">
                        <div>
                          <div className="flex flex-wrap items-center gap-2">
                            <h3 className="font-semibold text-stone-950">{item.name}</h3>
                            <span className={`rounded-full border px-3 py-1 text-xs font-semibold ${statusClass}`}>{statusLabel}</span>
                            {itemClassification(item) === DEFAULT_CLASSIFICATION && <span className="rounded-full bg-orange-50 px-3 py-1 text-xs font-semibold text-orange-800">Review Needed</span>}
                          </div>
                          <div className="mt-3 grid gap-2 text-sm sm:grid-cols-2 lg:grid-cols-3">
                            <div className="rounded-xl bg-stone-50 p-3"><p className="text-xs text-stone-500">Purchase date</p><p className="font-semibold">{item.purchaseDate || "-"}</p></div>
                            <div className="rounded-xl bg-stone-50 p-3"><p className="text-xs text-stone-500">Purchase price</p><p className="font-semibold">{money(item.purchasePrice)}</p></div>
                            <div className="rounded-xl bg-stone-50 p-3"><p className="text-xs text-stone-500">Receipt record</p><p className="font-semibold">{item.proofType || item.receiptType || "Not set"}</p></div>
                          </div>
                        </div>
                        <div className="flex flex-wrap gap-2 lg:justify-end">
                          <button type="button" onClick={() => editItem(item)} className="rounded-xl border border-stone-200 bg-white px-3 py-2 text-sm font-semibold text-stone-700 hover:bg-stone-50">Edit record</button>
                          {needsEigenbeleg(item) && <button type="button" onClick={() => setExpandedEigenbelegId(eigenbelegOpen ? null : item.id)} className="rounded-xl border border-stone-200 bg-white px-3 py-2 text-sm font-semibold text-stone-700 hover:bg-stone-50">{eigenbelegOpen ? "Hide Eigenbeleg" : "Eigenbeleg"}</button>}
                        </div>
                      </div>

                      {eigenbelegOpen && (
                        <div className="mt-4 rounded-2xl border border-stone-200 bg-stone-50 p-4">
                          <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
                            <p className="text-xs font-semibold uppercase tracking-wide text-stone-500">Eigenbeleg preview</p>
                            <div className="flex flex-wrap gap-2">
                              <button type="button" onClick={() => copyEigenbeleg(item)} className="rounded-xl border border-stone-200 bg-white px-3 py-2 text-sm font-semibold text-stone-700 hover:bg-stone-50">Copy</button>
                              <button type="button" onClick={() => window.print()} className="rounded-xl border border-stone-200 bg-white px-3 py-2 text-sm font-semibold text-stone-700 hover:bg-stone-50">Print</button>
                            </div>
                          </div>
                          <pre className="mt-3 max-h-72 overflow-auto whitespace-pre-wrap rounded-xl bg-white p-3 text-xs text-stone-700">{eigenbelegText(item)}</pre>
                        </div>
                      )}
                    </article>
                  );
                })}
                {receiptRecordGroups.expensesMissingNotes.map((expense) => (
                  <article key={expense.id} className="rounded-2xl border border-orange-100 bg-white p-4 shadow-sm">
                    <div className="grid gap-3 lg:grid-cols-[1fr_auto] lg:items-center">
                      <div>
                        <div className="flex flex-wrap items-center gap-2">
                          <h4 className="font-semibold text-stone-950">{expense.description}</h4>
                          <span className="rounded-full border border-orange-100 bg-orange-50 px-3 py-1 text-xs font-semibold text-orange-800">Missing receipt note</span>
                        </div>
                        <p className="mt-1 text-sm text-stone-600">{expense.date} / {expense.category} / {money(expense.amount)}</p>
                      </div>
                      <button type="button" onClick={() => { editExpense(expense); openFinanceQueue("expenses"); }} className="rounded-xl border border-stone-200 bg-white px-3 py-2 text-sm font-semibold text-stone-700 hover:bg-stone-50">Edit expense</button>
                    </div>
                  </article>
                ))}
                </div>
              </div>

              <div className="rounded-3xl border border-stone-200 bg-white p-5 shadow-sm">
                <div className="mb-4 flex flex-col gap-1 border-b border-stone-100 pb-3">
                  <h3 className="text-lg font-semibold text-stone-950">External File References</h3>
                  <p className="text-sm text-stone-600">Receipt files, folder references, and proof locations stored outside ResellIt.</p>
                </div>
                <div className="grid gap-3">
                  {receiptRecordGroups.externalFiles.length === 0 && <p className="rounded-2xl bg-stone-50 p-4 text-sm text-stone-600">No external receipt file references recorded.</p>}
                  {receiptRecordGroups.externalFiles.map((item) => (
                    <article key={item.id} className="rounded-2xl border border-stone-200 bg-[#fffdf8] p-4">
                      <div className="grid gap-3 lg:grid-cols-[1fr_auto] lg:items-start">
                        <div>
                          <div className="flex flex-wrap items-center gap-2">
                            <h4 className="font-semibold text-stone-950">{item.name}</h4>
                            <span className="rounded-full bg-stone-100 px-3 py-1 text-xs font-semibold text-stone-700">External reference</span>
                          </div>
                          <div className="mt-3 grid gap-2 text-sm md:grid-cols-2">
                            <div className="rounded-xl bg-white p-3"><p className="text-xs text-stone-500">File name</p><p className="break-all font-semibold">{item.proofFileName || item.proofImageName || "-"}</p></div>
                            <div className="rounded-xl bg-white p-3"><p className="text-xs text-stone-500">Folder / proof location</p><p className="break-all font-semibold">{item.proofFolderLocation || "Stored externally"}</p></div>
                          </div>
                        </div>
                        <button type="button" onClick={() => editItem(item)} className="rounded-xl border border-stone-200 bg-white px-3 py-2 text-sm font-semibold text-stone-700 hover:bg-stone-50">Edit reference</button>
                      </div>
                    </article>
                  ))}
                </div>
              </div>
            </div>
          )}

          {activeTab === "finance" && activeFinancePanel === "ebay_reconciliation" && (
            <div ref={financePanelRef} className="grid gap-5">
              <div className="flex justify-end">
                <button type="button" onClick={() => setActiveFinancePanel(null)} className="rounded-xl border border-stone-200 bg-white px-3 py-2 text-sm font-semibold text-stone-700 hover:bg-stone-50">Close</button>
              </div>
              <FinanceHeader title={financeSectionDetails.reconciliation[0]} subtitle="Import and reconcile eBay orders, payments, fees and shipping labels." meta={`${ebayImportBatches.length} imported batches`} />
              <NativeEbayImport items={items} records={normalizedEbayRecords} batches={ebayImportBatches} onStage={({batch,records}) => persistAll(items,expenses,purchaseRecords,evidenceRecords,eigenbelege,purchaseTransactions,purchaseAllocations,[...records,...normalizedEbayRecords],ebayMappingProfiles,[batch,...ebayImportBatches])} onApprove={selections => { const result=approveNativeOrders({records:normalizedEbayRecords,items,selections}); return persistAll(result.items,expenses,purchaseRecords,evidenceRecords,eigenbelege,purchaseTransactions,purchaseAllocations,result.records,ebayMappingProfiles); }} />

              <div className="rounded-3xl border border-[#f0be45]/20 bg-white p-5 shadow-sm">
                <div className="mb-4 grid gap-3 sm:grid-cols-3">
                  <StatCard icon={Download} label="Unresolved imported records" value={normalizedEbayRecords.filter(record => record.nativeKind === NATIVE_EBAY_KIND ? !record.nativePosted : record.matchStatus !== "confirmed" && record.matchStatus !== "ignored").length} sub="Records not yet reconciled" accentClass="bg-[#f0be45]" />
                  <StatCard icon={Euro} label="Imported Fee Review" value={money(monthlyClosing.platformFeeTotal)} sub="Item-derived fees for comparison" accentClass="bg-[#f0be45]" />
                  <StatCard icon={FileText} label="Estimated Proceeds After Fees & Shipping" value={money(monthlyClosing.estimatedProceedsAfterFeesShipping)} sub="Estimate only; not reconciled to actual eBay payouts" accentClass="bg-[#f0be45]" />
                </div>
                <div className="flex flex-col gap-4 lg:flex-row lg:items-start lg:justify-between">
                  <div>
                    <h2 className="text-lg font-semibold text-neutral-950">Legacy CSV import</h2>
                    <p className="mt-1 max-w-3xl text-sm text-neutral-600">Optional manual column mapping for older CSV formats. For current German eBay orders and payment reports, use the native importer above.</p>
                  </div>
                  <div className="rounded-2xl bg-neutral-50 p-4 text-sm">
                    <p className="text-xs font-semibold uppercase tracking-wide text-neutral-500">Stored batches</p>
                    <p className="mt-1 text-2xl font-semibold text-neutral-950">{ebayImportBatches.filter(batch=>batch.nativeKind!==NATIVE_EBAY_KIND).length}</p>
                  </div>
                </div>

                <div className="mt-5 grid gap-4 lg:grid-cols-[0.8fr_1.2fr]">
                  <div className="rounded-2xl border border-neutral-200 bg-neutral-50/70 p-4">
                    <h3 className="text-sm font-semibold text-neutral-950">Import batch</h3>
                    <div className="mt-3 grid gap-3">
                      <Input label="Batch month" type="month" value={importMonth} onChange={(e) => setImportMonth(e.target.value)} />
                      <label className="block">
                        <span className="mb-1.5 block text-xs font-semibold text-neutral-600">CSV file</span>
                        <input type="file" accept=".csv,text/csv" onChange={handleCsvUpload} className="block w-full rounded-xl border border-orange-100 bg-white px-3 py-2 text-sm file:mr-3 file:rounded-lg file:border-0 file:bg-stone-900 file:px-3 file:py-1.5 file:text-sm file:font-semibold file:text-amber-50" />
                      </label>
                      {csvError && <p className="rounded-xl bg-red-50 p-3 text-sm font-medium text-red-700">{csvError}</p>}
                      {csvPreview && (
                        <button type="button" onClick={saveCsvBatch} className="inline-flex items-center justify-center rounded-2xl bg-orange-300 px-4 py-3 text-sm font-semibold text-stone-950 hover:bg-orange-200">
                          Save Import Batch
                        </button>
                      )}
                    </div>
                  </div>

                  <div className="rounded-2xl border border-neutral-200 bg-white p-4">
                    <h3 className="text-sm font-semibold text-neutral-950">Step 2: Map Columns</h3>
                    <p className="mt-1 text-sm text-neutral-600">Suggested mappings are editable. Duplicate target mappings are highlighted for review.</p>
                    {csvPreview && (
                      <div className="mt-4 grid max-h-96 gap-2 overflow-y-auto sm:grid-cols-2">
                        {ebayImportTargetFields.map((target) => <div key={target}><Select label={target} value={ebayColumnMappings[target] || ""} onChange={(event) => setEbayColumnMappings({ ...ebayColumnMappings, [target]: event.target.value })}><option value="">Unmapped</option>{csvPreview.columns.map((column) => <option key={column}>{column}</option>)}</Select><p className="mt-1 text-[11px] text-stone-500">{ebayColumnMappings[target] ? "Suggested or explicitly mapped" : "Unmapped · review optional field"}</p></div>)}
                        {duplicateMappedColumns.length > 0 && <p className="rounded-xl border border-amber-200 bg-amber-50 p-3 text-sm text-amber-800 sm:col-span-2">Duplicate source mappings: {Array.from(new Set(duplicateMappedColumns)).join(", ")}. Review before import.</p>}
                        <div className="flex flex-wrap gap-2 sm:col-span-2"><button type="button" onClick={saveEbayMappingProfile} className="rounded-xl border border-stone-200 bg-white px-3 py-2 text-sm font-semibold">Save Mapping Profile</button>{ebayMappingProfiles.map((profile) => <button key={profile.id} type="button" onClick={() => setEbayColumnMappings(profile.mappings)} className="rounded-full bg-stone-100 px-3 py-1 text-xs font-semibold">Use {profile.name}</button>)}</div>
                      </div>
                    )}
                  </div>
                </div>
              </div>

              {csvPreview && (
                <div className="rounded-3xl border border-neutral-200 bg-white p-5 shadow-sm">
                  <div className="flex flex-col gap-1 sm:flex-row sm:items-end sm:justify-between">
                    <div>
                      <h2 className="text-lg font-semibold text-neutral-950">Step 3: Preview Normalized Records — {csvPreview.fileName}</h2>
                      <p className="text-sm text-neutral-600">{csvPreview.rows.length} rows detected for {importMonth}</p>
                    </div>
                    <p className="text-xs font-medium text-neutral-500">Preview shows up to 10 rows</p>
                  </div>
                  <div className="mt-4 overflow-x-auto">
                    <table className="min-w-full text-left text-sm">
                      <thead>
                        <tr className="border-b border-neutral-200">
                          {csvPreview.columns.map((column, index) => (
                            <th key={`${column}-${index}`} className="whitespace-nowrap px-3 py-2 text-xs font-semibold uppercase tracking-wide text-neutral-500">{column}</th>
                          ))}
                        </tr>
                      </thead>
                      <tbody>
                        {csvPreview.rows.slice(0, 10).map((row, index) => (
                          <tr key={index} className="border-b border-neutral-100">
                            {csvPreview.columns.map((column, columnIndex) => (
                              <td key={`${column}-${columnIndex}`} className="max-w-64 truncate px-3 py-2 text-neutral-700">{row[column]}</td>
                            ))}
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              )}

              <div className="rounded-3xl border border-neutral-200 bg-white p-5 shadow-sm">
                <h2 className="text-lg font-semibold text-neutral-950">Saved legacy CSV batches</h2>
                <div className="mt-4 grid gap-3">
                  {ebayImportBatches.filter(batch=>batch.nativeKind!==NATIVE_EBAY_KIND).length === 0 && <p className="rounded-2xl bg-neutral-50 p-4 text-sm text-neutral-600">No imported legacy CSV batches yet.</p>}
                  {ebayImportBatches.filter(batch=>batch.nativeKind!==NATIVE_EBAY_KIND).map((batch) => {
                    const records = normalizedEbayRecords.filter((record) => record.batchId === batch.id);
                    const counts = { mapped: records.filter((record) => record.mappingStatus === "mapped").length, review: records.filter((record) => record.mappingStatus === "needs_review").length, confirmed: records.filter((record) => record.matchStatus === "confirmed").length, duplicates: records.filter((record) => record.duplicateStatus !== "unique").length, ignored: records.filter((record) => record.matchStatus === "ignored").length, readyToPost: records.filter((record) => isEbaySalePostingEligible(record, items.find((item) => item.id === record.matchedItemId)) && record.posting?.sale?.status === "not_posted").length, posted: records.filter((record) => ["posted", "partially_posted"].includes(record.posting?.sale?.status)).length, postingConflicts: records.filter((record) => record.posting?.sale?.status === "posting_conflict").length, costsReady: records.filter((record) => isEbayCostPostingEligible(record, items.find((item) => item.id === record.matchedItemId)) && record.posting?.costs?.status === "not_posted").length, costsPosted: records.filter((record) => ["posted", "partially_posted"].includes(record.posting?.costs?.status)).length, costConflicts: records.filter((record) => record.posting?.costs?.status === "posting_conflict").length };
                    return (
                    <div key={batch.id} className="flex flex-col gap-3 rounded-2xl bg-neutral-50 p-4 md:flex-row md:items-center md:justify-between">
                      <div>
                        <p className="font-semibold text-neutral-950">{batch.sourceFileName}</p>
                        <p className="mt-1 text-sm text-neutral-600">{records.length || batch.rows.length} records · {counts.mapped} mapped · {counts.review} needs review · {counts.confirmed} confirmed · {counts.duplicates} duplicates · {counts.ignored} ignored</p><p className="mt-1 text-xs font-semibold text-stone-500">Sale: {counts.readyToPost} Ready · {counts.posted} Posted · {counts.postingConflicts} Conflicts</p><p className="mt-1 text-xs font-semibold text-stone-500">Costs: {counts.costsReady} Ready to Post · {counts.costsPosted} Posted · {counts.costConflicts} Cost Posting Conflicts</p>
                      </div>
                      <div className="flex gap-2"><button type="button" onClick={() => setActiveEbayBatchId(batch.id)} className="rounded-xl border border-stone-200 bg-white px-3 py-2 text-sm font-semibold">Open</button><button type="button" onClick={() => deleteCsvBatch(batch.id)} className="inline-flex items-center justify-center gap-2 rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-sm font-semibold text-red-700 hover:bg-red-100">
                        <Trash2 size={16} /> Delete
                      </button></div>
                    </div>
                  );})}
                </div>
              </div>

              {activeEbayBatchId && <section className="rounded-3xl border border-neutral-200 bg-white p-5 shadow-sm"><h2 className="text-lg font-semibold">Step 4: Match & Review</h2><p className="mt-1 text-sm text-neutral-600">Suggestions and comparisons are read-only until you explicitly confirm a match. No item fields are changed.</p><div className="mt-4 grid gap-3">{activeEbayRecords.map((record) => { const suggested = record.candidateMatches?.[0]; const matchedId = record.matchedItemId || suggested?.itemId || ""; const matchedItem = items.find((item) => item.id === matchedId); return <article key={record.id} className="rounded-2xl border border-stone-200 p-4"><div className="grid gap-3 lg:grid-cols-[1fr_auto]"><div><div className="flex flex-wrap gap-2"><span className="rounded-full bg-stone-100 px-2 py-1 text-xs font-semibold">{record.transactionType || "Unknown type"}</span><span className="rounded-full bg-stone-100 px-2 py-1 text-xs font-semibold">{record.mappingStatus}</span><span className="rounded-full bg-stone-100 px-2 py-1 text-xs font-semibold">{record.matchStatus}</span>{record.duplicateStatus !== "unique" && <span className="rounded-full bg-red-50 px-2 py-1 text-xs font-semibold text-red-700">{record.duplicateStatus}</span>}</div><h3 className="mt-2 font-semibold">{record.itemTitle || record.orderId || record.transactionId || `Row ${record.sourceRowIndex}`}</h3><p className="text-sm text-stone-600">{record.saleDate || record.orderDate || record.refundDate || record.payoutDate || "No date"} · Sale {money(record.saleAmount)} · Fees {money(number(record.platformFee) + number(record.promotedFee) + number(record.otherFee))} · Refund {money(record.refundAmount)}</p><p className="mt-1 text-sm">Suggested: {matchedItem?.name || "None"} · Confidence {suggested?.score || record.matchedSaleFieldConfidence || 0}% · {suggested?.reasons?.join(", ") || "No match reasons"}</p></div><div className="flex flex-wrap items-start gap-2"><button type="button" disabled={!matchedItem} onClick={() => updateEbayReviewRecord(record.id, { matchStatus: "confirmed", resolutionStatus: "resolved", matchedItemId: matchedItem.id, matchedSaleFieldConfidence: suggested?.score || record.matchedSaleFieldConfidence })} className="rounded-xl bg-orange-300 px-3 py-2 text-sm font-semibold disabled:opacity-40">Confirm Match</button><select aria-label="Choose Different Item" value={record.matchedItemId} onChange={(event) => updateEbayReviewRecord(record.id, { matchedItemId: event.target.value, matchStatus: event.target.value ? "suggested" : "unmatched", resolutionStatus: "open" })} className="rounded-xl border border-stone-200 bg-white px-3 py-2 text-sm"><option value="">Choose Different Item</option>{items.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}</select><button type="button" onClick={() => updateEbayReviewRecord(record.id, { matchStatus: "unmatched", matchedItemId: "", resolutionStatus: "open" })} className="rounded-xl border px-3 py-2 text-sm font-semibold">Mark Unmatched</button><button type="button" onClick={() => updateEbayReviewRecord(record.id, { matchStatus: "ignored", resolutionStatus: "ignored" })} className="rounded-xl border px-3 py-2 text-sm font-semibold">Ignore</button>{matchedItem && <button type="button" onClick={() => editItem(matchedItem)} className="rounded-xl border px-3 py-2 text-sm font-semibold">Open Item</button>}</div></div>{record.matchStatus === "confirmed" && matchedItem && <div className="mt-3 overflow-x-auto"><table className="w-full text-left text-xs"><thead><tr><th>Field</th><th>Imported eBay</th><th>Current ResellIt Item</th><th>Result</th></tr></thead><tbody>{compareEbayRecordToItem(record, matchedItem).map((comparison) => <tr key={comparison.field} className="border-t"><td className="py-2 font-semibold">{comparison.field}</td><td>{String(comparison.imported || "—")}</td><td>{String(comparison.current || "—")}</td><td className={comparison.status === "Aligned" ? "text-lime-700" : "text-amber-700"}>{comparison.status}</td></tr>)}</tbody></table></div>}</article>; })}{activeEbayRecords.length === 0 && <p className="rounded-xl bg-stone-50 p-4 text-sm">This legacy batch has no normalized records. Re-import it to use V2 review.</p>}</div></section>}
            </div>
          )}

          {activeTab === "finance" && activeFinancePanel === "ebay_reconciliation" && activeEbayBatchId && (
            <section className="rounded-3xl border border-lime-200 bg-lime-50/40 p-5 shadow-sm">
              <h2 className="text-lg font-semibold text-neutral-950">Controlled Sale Details Posting</h2>
              <p className="mt-1 text-sm text-neutral-600">Only confirmed, non-duplicate matches can enter posting review. Posting remains explicit and limited to Sale Date and Final Sale Price.</p>
              <div className="mt-4 grid gap-2">
                {activeEbayRecords.filter((record) => isEbaySalePostingEligible(record, items.find((item) => item.id === record.matchedItemId))).map((record) => {
                  const item = items.find((entry) => entry.id === record.matchedItemId);
                  return <div key={record.id} className="flex flex-col gap-2 rounded-2xl border border-lime-200 bg-white p-3 sm:flex-row sm:items-center sm:justify-between"><div><p className="font-semibold">{item.name}</p><p className="text-sm text-stone-600">{record.transactionId || record.orderId || "No transaction reference"} · {record.postingStatus.replaceAll("_", " ")} · Posted fields: {record.postedFields.join(", ") || "none"}</p></div><button type="button" onClick={() => openEbaySalePosting(record, item)} className="rounded-xl bg-lime-700 px-3 py-2 text-sm font-semibold text-white">{record.postingStatus === "not_posted" ? "Apply to Sale" : "Review Posting"}</button></div>;
                })}
                {!activeEbayRecords.some((record) => isEbaySalePostingEligible(record, items.find((item) => item.id === record.matchedItemId))) && <p className="rounded-xl bg-white p-4 text-sm text-stone-600">No confirmed records are currently eligible to post.</p>}
              </div>
            </section>
          )}

          {activeTab === "finance" && activeFinancePanel === "ebay_reconciliation" && activeEbayBatchId && (
            <section className="rounded-3xl border border-sky-200 bg-sky-50/40 p-5 shadow-sm"><h2 className="text-lg font-semibold">Controlled Fees & Shipping Posting</h2><p className="mt-1 text-sm text-stone-600">Review canonical fee and shipping targets before applying. Refunds, packaging, payouts, and legacy aliases are excluded.</p><div className="mt-4 grid gap-2">{activeEbayRecords.filter((record) => isEbayCostPostingEligible(record, items.find((item) => item.id === record.matchedItemId))).map((record) => { const item = items.find((entry) => entry.id === record.matchedItemId); return <div key={record.id} className="flex flex-col gap-2 rounded-2xl border border-sky-200 bg-white p-3 sm:flex-row sm:items-center sm:justify-between"><div><p className="font-semibold">{item.name}</p><p className="text-sm text-stone-600">{record.transactionId || record.orderId || "No transaction reference"} · {record.posting?.costs?.status || "not posted"} · Posted: {record.posting?.costs?.postedFields?.join(", ") || "none"}</p></div><button type="button" onClick={() => openEbayCostPosting(record, item)} className="rounded-xl bg-sky-700 px-3 py-2 text-sm font-semibold text-white">{record.posting?.costs?.status === "not_posted" ? "Apply Fees & Shipping" : "Review Cost Posting"}</button></div>; })}{!activeEbayRecords.some((record) => isEbayCostPostingEligible(record, items.find((item) => item.id === record.matchedItemId))) && <p className="rounded-xl bg-white p-4 text-sm">No confirmed records are currently eligible for cost posting.</p>}</div></section>
          )}

          {ebayCostPostingReviewState && (() => {
            const record = normalizedEbayRecords.find((entry) => entry.id === ebayCostPostingReviewState.recordId);
            const item = items.find((entry) => entry.id === ebayCostPostingReviewState.itemId);
            const prepared = prepareEbayCostPosting(record, item, ebayCostPostingReviewState.selectedFields);
            return <div className="fixed inset-0 z-[70] flex items-start justify-center overflow-y-auto bg-stone-950/50 p-4" role="dialog" aria-modal="true" aria-label="Apply eBay Fees and Shipping"><section className="w-full max-w-4xl rounded-3xl bg-white p-5 shadow-2xl"><div className="flex items-start justify-between gap-3"><div><p className="text-xs font-semibold uppercase tracking-wide text-sky-700">Cost Posting Review</p><h2 className="text-xl font-semibold">Apply Fees & Shipping — {item.name}</h2><p className="mt-1 text-sm text-stone-600">Reference: {record.transactionId || record.orderId || "Not recorded"}</p></div><button type="button" onClick={() => setEbayCostPostingReviewState(null)} className="rounded-xl border px-3 py-2 text-sm font-semibold">Close</button></div><div className="mt-4 overflow-x-auto"><table className="w-full text-left text-sm"><thead><tr><th className="p-2">Field</th><th className="p-2">Current ResellIt Value</th><th className="p-2">Imported eBay Value</th><th className="p-2">Status</th><th className="p-2">Apply?</th></tr></thead><tbody>{prepared.comparisons.map((comparison) => <tr key={comparison.field} className="border-t"><td className="p-2 font-semibold">{comparison.label}</td><td className="p-2">{comparison.current === "" ? "—" : money(comparison.current)}</td><td className="p-2">{comparison.imported === "" ? "—" : money(comparison.imported)}</td><td className="p-2">{comparison.status}</td><td className="p-2"><label className="flex items-center gap-2"><input type="checkbox" disabled={comparison.disabled} checked={Boolean(ebayCostPostingReviewState.selectedFields[comparison.field])} onChange={(event) => setEbayCostPostingReviewState({ ...ebayCostPostingReviewState, selectedFields: { ...ebayCostPostingReviewState.selectedFields, [comparison.field]: event.target.checked } })} />{comparison.status === "Different" ? "Use eBay Value" : "Apply"}</label></td></tr>)}</tbody></table></div><div className="mt-4 grid gap-3 sm:grid-cols-2"><div className="rounded-2xl bg-stone-50 p-4"><h3 className="font-semibold">Current</h3>{prepared.comparisons.map((comparison) => <p key={comparison.field} className="mt-1 text-sm">{comparison.label}: {comparison.current === "" ? "—" : money(comparison.current)}</p>)}</div><div className="rounded-2xl bg-sky-50 p-4"><h3 className="font-semibold">After</h3>{prepared.comparisons.map((comparison) => <p key={comparison.field} className="mt-1 text-sm">{comparison.label}: {prepared.proposedItemPatch[comparison.field] === undefined ? (comparison.current === "" ? "—" : money(comparison.current)) : money(prepared.proposedItemPatch[comparison.field])}</p>)}</div></div><p className="mt-4 rounded-xl border border-amber-200 bg-amber-50 p-3 text-sm text-amber-900">Applying these values will update current ResellIt profit and Finance estimates.</p>{prepared.validationErrors.length > 0 && <p className="mt-3 rounded-xl bg-red-50 p-3 text-sm text-red-700">{prepared.validationErrors.join(" · ")}</p>}<div className="mt-4 flex justify-end"><button type="button" disabled={prepared.validationErrors.length > 0} onClick={commitEbayCostPosting} className="rounded-xl bg-sky-700 px-5 py-3 text-sm font-semibold text-white disabled:opacity-40">Confirm Selected Changes</button></div></section></div>;
          })()}

          {ebaySalePostingReviewState && (() => {
            const record = normalizedEbayRecords.find((entry) => entry.id === ebaySalePostingReviewState.recordId);
            const item = items.find((entry) => entry.id === ebaySalePostingReviewState.itemId);
            const prepared = prepareEbaySalePosting(record, item, ebaySalePostingReviewState.selectedFields, { markSold: ebaySalePostingReviewState.markSold });
            const after = { saleDate: prepared.proposedItemPatch.saleDate ?? item.saleDate, finalSalePrice: prepared.proposedItemPatch.finalSalePrice ?? item.finalSalePrice };
            return <div className="fixed inset-0 z-[70] flex items-start justify-center overflow-y-auto bg-stone-950/50 p-4" role="dialog" aria-modal="true" aria-label="Apply eBay Sale Details"><section className="w-full max-w-3xl rounded-3xl bg-white p-5 shadow-2xl"><div className="flex items-start justify-between gap-3"><div><p className="text-xs font-semibold uppercase tracking-wide text-lime-700">Posting Review</p><h2 className="text-xl font-semibold">Apply to Sale — {item.name}</h2><p className="mt-1 text-sm text-stone-600">Reference: {record.transactionId || record.orderId || "Not recorded"}</p></div><button type="button" onClick={() => setEbaySalePostingReviewState(null)} className="rounded-xl border px-3 py-2 text-sm font-semibold">Close</button></div><div className="mt-4 overflow-x-auto"><table className="w-full text-left text-sm"><thead><tr><th className="p-2">Field</th><th className="p-2">Current ResellIt Value</th><th className="p-2">Imported eBay Value</th><th className="p-2">Status</th><th className="p-2">Apply?</th></tr></thead><tbody>{prepared.comparisons.map((comparison) => <tr key={comparison.field} className="border-t"><td className="p-2 font-semibold">{comparison.field === "saleDate" ? "Sale Date" : "Final Sale Price"}</td><td className="p-2">{comparison.current || "—"}</td><td className="p-2">{comparison.imported || "—"}</td><td className="p-2">{comparison.status}</td><td className="p-2"><label className="flex items-center gap-2"><input type="checkbox" disabled={comparison.disabled} checked={Boolean(ebaySalePostingReviewState.selectedFields[comparison.field])} onChange={(event) => setEbaySalePostingReviewState({ ...ebaySalePostingReviewState, selectedFields: { ...ebaySalePostingReviewState.selectedFields, [comparison.field]: event.target.checked } })} />{comparison.status === "Different" ? "Use eBay Value" : "Apply"}</label></td></tr>)}</tbody></table></div>{["Draft", "Listed"].includes(item.status) && <label className="mt-4 flex items-center gap-2 rounded-xl bg-stone-50 p-3 text-sm font-semibold"><input type="checkbox" checked={ebaySalePostingReviewState.markSold} onChange={(event) => setEbaySalePostingReviewState({ ...ebaySalePostingReviewState, markSold: event.target.checked })} />Mark item as Sold</label>}<div className="mt-4 grid gap-3 sm:grid-cols-2"><div className="rounded-2xl bg-stone-50 p-4"><h3 className="font-semibold">Current</h3><p className="mt-2 text-sm">Sale Date: {item.saleDate || "—"}</p><p className="text-sm">Final Sale Price: {item.finalSalePrice || "—"}</p><p className="text-sm">Status: {item.status}</p></div><div className="rounded-2xl bg-lime-50 p-4"><h3 className="font-semibold">After</h3><p className="mt-2 text-sm">Sale Date: {after.saleDate || "—"}</p><p className="text-sm">Final Sale Price: {after.finalSalePrice || "—"}</p><p className="text-sm">Status: {prepared.proposedItemPatch.status || item.status}</p></div></div>{prepared.validationErrors.length > 0 && <p className="mt-4 rounded-xl bg-amber-50 p-3 text-sm text-amber-800">{prepared.validationErrors.join(" · ")}</p>}<div className="mt-4 flex justify-end"><button type="button" disabled={prepared.validationErrors.length > 0} onClick={commitEbaySalePosting} className="rounded-xl bg-lime-700 px-5 py-3 text-sm font-semibold text-white disabled:opacity-40">Confirm Selected Changes</button></div></section></div>;
          })()}

          {activeTab === "finance" && activeFinancePanel === "tax_records" && (
            <div ref={financePanelRef} className="grid gap-5">
              <div className="flex justify-end"><button type="button" onClick={() => setActiveFinancePanel(null)} className="rounded-xl border border-stone-200 bg-white px-3 py-2 text-sm font-semibold text-stone-700 hover:bg-stone-50">Close</button></div>
              <FinanceHeader title={financeSectionDetails.taxRecords[0]} subtitle={financeSectionDetails.taxRecords[1]} meta={`${purchaseFinanceDiagnostics.integrityIssueCount + purchaseCostIssues.length + salesIssueCount + taxRecordQueues.expensesWithoutReceiptNote.length + taxRecordQueues.missingProof.length} open checks`} />

              <section className="rounded-3xl border border-[#f0be45]/20 bg-white p-5 shadow-sm">
                <h2 className="text-lg font-semibold text-neutral-950">Purchase Health</h2>
                <p className="mt-1 text-sm text-neutral-600">Read-only diagnostics. Transaction totals are not added to Finance totals, and no values are synchronized.</p>
                <div className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-6">
                  <StatCard icon={ReceiptText} label="Purchase Transactions" value={purchaseFinanceDiagnostics.counts.total} />
                  <StatCard icon={FileText} label="Balanced" value={purchaseFinanceDiagnostics.counts.balanced} />
                  <StatCard icon={Info} label="Under-allocated" value={purchaseFinanceDiagnostics.counts.underAllocated} />
                  <StatCard icon={Info} label="Over-allocated" value={purchaseFinanceDiagnostics.counts.overAllocated} />
                  <StatCard icon={Info} label="Integrity Issues" value={purchaseFinanceDiagnostics.integrityIssueCount} />
                  <StatCard icon={Euro} label="Cost Conflicts" value={purchaseFinanceDiagnostics.counts.costConflicts} />
                </div>
                <div className="mt-4 grid gap-2">
                  {purchaseFinanceDiagnostics.reconciliations.filter((entry) => entry.status !== "Balanced").map((entry) => (
                    <article key={entry.transaction.id} className="flex flex-col gap-2 rounded-2xl border border-amber-200 bg-amber-50 p-3 sm:flex-row sm:items-center sm:justify-between">
                      <div><p className="font-semibold text-neutral-950">{entry.transaction.invoiceNumber || entry.transaction.supplierName || entry.transaction.purchaseDate}</p><p className="text-sm text-neutral-600">{entry.status} · Difference {money(entry.difference)}</p></div>
                      <button type="button" onClick={() => { setPurchaseManagerInitialTransactionId(entry.transaction.id); setPurchaseManagerOpen(true); }} className="rounded-xl border border-amber-300 bg-white px-3 py-2 text-sm font-semibold text-amber-900">Open Purchase</button>
                    </article>
                  ))}
                  {purchaseFinanceDiagnostics.reconciliations.every((entry) => entry.status === "Balanced") && purchaseFinanceDiagnostics.integrityIssueCount === 0 && <p className="rounded-2xl bg-neutral-50 p-4 text-sm text-neutral-600">No purchase reconciliation or integrity issues.</p>}
                  {Object.entries(purchaseFinanceDiagnostics.integrity).flatMap(([type, issues]) => issues.map((issue, index) => {
                    const transactionId = issue.purchaseTransactionId || issue.transactionId || (type === "duplicateTransactionIds" ? issue : "");
                    return <article key={`${type}-${index}`} className="flex flex-col gap-2 rounded-2xl bg-neutral-50 p-3 sm:flex-row sm:items-center sm:justify-between"><div><p className="font-semibold text-neutral-950">{type.replace(/([A-Z])/g, " $1")}</p><p className="text-sm text-neutral-600">{transactionId || issue.id || "Reference needs review"}</p></div>{purchaseTransactions.some((transaction) => transaction.id === transactionId) && <button type="button" onClick={() => { setPurchaseManagerInitialTransactionId(transactionId); setPurchaseManagerOpen(true); }} className="rounded-xl border border-stone-200 bg-white px-3 py-2 text-sm font-semibold">Open Purchase</button>}</article>;
                  }))}
                </div>
              </section>

              <section className="rounded-3xl border border-neutral-200 bg-white p-5 shadow-sm">
                <h3 className="text-lg font-semibold text-neutral-950">Item & Allocation Cost Review</h3>
                <p className="mt-1 text-sm text-neutral-600">Compares allocated purchase cost with the authoritative item purchase cost. Numeric equivalents such as 10 and 10.00 are aligned.</p>
                <div className="mt-4 grid gap-2">
                  {purchaseCostIssues.length === 0 && <p className="rounded-2xl bg-neutral-50 p-4 text-sm text-neutral-600">No item/allocation cost conflicts.</p>}
                  {purchaseCostIssues.map((issue) => (
                    <article key={issue.allocationId} className="rounded-2xl border border-orange-100 bg-orange-50/50 p-3"><div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between"><div><p className="font-semibold text-neutral-950">{issue.itemName} · {issue.status}</p><p className="mt-1 text-sm text-neutral-600">Item cost: {issue.itemPurchaseCost === "" ? "Missing" : money(issue.itemPurchaseCost)} · Allocated: {issue.allocatedPurchaseCost === "" ? "Missing" : money(issue.allocatedPurchaseCost)} · Purchase: {issue.purchaseLabel}</p></div><div className="flex gap-2">{items.some((item) => item.id === issue.itemId) && <button type="button" onClick={() => editItem(items.find((item) => item.id === issue.itemId))} className="rounded-xl border border-stone-200 bg-white px-3 py-2 text-sm font-semibold">Open Item</button>}{purchaseTransactions.some((transaction) => transaction.id === issue.purchaseTransactionId) && <button type="button" onClick={() => { setPurchaseManagerInitialTransactionId(issue.purchaseTransactionId); setPurchaseManagerOpen(true); }} className="rounded-xl border border-stone-200 bg-white px-3 py-2 text-sm font-semibold">Open Purchase</button>}</div></div></article>
                  ))}
                </div>
              </section>

              <div className="grid gap-4 lg:grid-cols-3">
                <section className="rounded-3xl border border-neutral-200 bg-white p-5 shadow-sm"><h3 className="font-semibold text-neutral-950">Sales Issues</h3><p className="mt-2 text-3xl font-semibold">{salesIssueCount}</p><button type="button" onClick={() => openSalesQueue("sales_data_gaps")} className="mt-3 text-sm font-semibold text-[#9c481b]">Open Sales Data Gaps</button></section>
                <section className="rounded-3xl border border-neutral-200 bg-white p-5 shadow-sm"><h3 className="font-semibold text-neutral-950">Expense Issues</h3><p className="mt-2 text-3xl font-semibold">{taxRecordQueues.expensesWithoutReceiptNote.length}</p><button type="button" onClick={() => openFinanceQueue("expenses")} className="mt-3 text-sm font-semibold text-[#9c481b]">Open Expense Manager</button></section>
                <section className="rounded-3xl border border-neutral-200 bg-white p-5 shadow-sm"><h3 className="font-semibold text-neutral-950">Record & Proof Issues</h3><p className="mt-2 text-3xl font-semibold">{taxRecordQueues.missingProof.length}</p><p className="mt-1 text-sm text-neutral-600">Transaction documents missing: {purchaseFinanceDiagnostics.counts.missingDocuments}. This is readiness information, not a requirement for private purchases.</p><div className="mt-3 flex flex-wrap gap-2">{purchaseFinanceDiagnostics.evidenceReadiness.map((entry) => <button key={entry.transactionId} type="button" onClick={() => { setPurchaseManagerInitialTransactionId(entry.transactionId); setPurchaseManagerOpen(true); }} className={`rounded-full border px-2.5 py-1 text-xs font-semibold ${entry.documentPresent ? "border-lime-200 bg-lime-50 text-lime-800" : "border-amber-200 bg-amber-50 text-amber-800"}`}>{entry.documentPresent ? "Document Present" : "Missing Document"}</button>)}</div><button type="button" onClick={() => openStockQueue("needsAttention", "Missing Proof")} className="mt-3 text-sm font-semibold text-[#9c481b]">Open Missing Proof</button></section>
              </div>
            </div>
          )}

          {activeTab === "sales" && <WorkflowWorkspace key="sales-workspace" mode="sales" items={items} records={normalizedEbayRecords} onOpenItem={editItem} onOther={() => openStockQueue("all")} onImport={() => openFinanceQueue("reconciliation")} onAdvanced={() => { if(showSalesDetails || activeSalesPanel){setShowSalesDetails(false);setActiveSalesPanel(null);setSalesEditItemId(null);}else setShowSalesDetails(true); }} advancedOpen={Boolean(showSalesDetails || activeSalesPanel)} />}
          {activeTab === "sales" && (showSalesDetails || activeSalesPanel || salesEditItemId) && (
            <div className="grid gap-4">
              <section className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
                <StatCard icon={ShoppingCart} label="Sold" value={salesWorkflow.counts.Sold || 0} accentClass="bg-[#e06b2c]" />
                <StatCard icon={ShoppingCart} label="Completed Sales" value={salesWorkflow.counts.Complete || 0} accentClass="bg-[#e06b2c]" />
                <StatCard icon={RotateCcw} label="Returns & Refunds" value={salesWorkflow.problemItems.length} accentClass="bg-[#e06b2c]" />
                <StatCard icon={Euro} label="Estimated Item Profit" value={money(summary.profit)} accentClass="bg-[#e06b2c]" />
              </section>

              <div className="grid gap-4 xl:grid-cols-2">
                <section className="rounded-3xl border border-neutral-200 bg-white p-4 shadow-sm">
                  <div className="flex items-center justify-between gap-3">
                    <div>
                      <h2 className="text-sm font-semibold uppercase tracking-wide text-neutral-950">Sales Activity</h2>
                      <p className="mt-1 text-xs text-neutral-500">Sold, completed, and returned item queues.</p>
                    </div>
                    <span className="rounded-full bg-lime-50 px-3 py-1 text-xs font-semibold text-lime-800">Active</span>
                  </div>
                  <div className="mt-4 grid gap-3 sm:grid-cols-2">
                    <button type="button" onClick={() => { setSalesEditItemId(null); setActiveSalesPanel("sold_items"); }} className={`rounded-2xl border p-4 text-left transition hover:-translate-y-0.5 hover:shadow-sm ${activeSalesPanel === "sold_items" ? "border-[#e06b2c]/60 bg-[#e06b2c]/15" : "border-[#e06b2c]/25 bg-[#e06b2c]/8 hover:border-[#e06b2c]/45"}`}>
                      <p className="text-sm font-semibold text-neutral-950">Sold Items</p>
                      <p className="mt-1 text-xs leading-5 text-neutral-600">Items marked sold but not complete.</p>
                    </button>
                    <button type="button" onClick={() => { setSalesEditItemId(null); setActiveSalesPanel("completed_sales"); }} className={`rounded-2xl border p-4 text-left transition hover:-translate-y-0.5 hover:shadow-sm ${activeSalesPanel === "completed_sales" ? "border-[#e06b2c]/60 bg-[#e06b2c]/15" : "border-[#e06b2c]/25 bg-[#e06b2c]/8 hover:border-[#e06b2c]/45"}`}>
                      <p className="text-sm font-semibold text-neutral-950">Completed Sales</p>
                      <p className="mt-1 text-xs leading-5 text-neutral-600">Complete items with sales and profit information.</p>
                    </button>
                    <button type="button" onClick={() => { setSalesEditItemId(null); setActiveSalesPanel("returns_refunds"); }} className={`rounded-2xl border p-4 text-left transition hover:-translate-y-0.5 hover:shadow-sm ${activeSalesPanel === "returns_refunds" ? "border-[#e06b2c]/60 bg-[#e06b2c]/15" : "border-[#e06b2c]/25 bg-[#e06b2c]/8 hover:border-[#e06b2c]/45"}`}>
                      <p className="text-sm font-semibold text-neutral-950">Returns & Refunds</p>
                      <p className="mt-1 text-xs leading-5 text-neutral-600">Returned or reversed sales.</p>
                    </button>
                  </div>
                </section>

                <section className="rounded-3xl border border-neutral-200 bg-white p-4 shadow-sm">
                  <div className="flex items-center justify-between gap-3">
                    <div>
                      <h2 className="text-sm font-semibold uppercase tracking-wide text-neutral-950">Sales Review</h2>
                      <p className="mt-1 text-xs text-neutral-500">Data quality and profit review queues.</p>
                    </div>
                    <span className="rounded-full bg-lime-50 px-3 py-1 text-xs font-semibold text-lime-800">Active</span>
                  </div>
                  <div className="mt-4 grid gap-3 sm:grid-cols-2">
                    <button type="button" onClick={() => { setSalesEditItemId(null); setActiveSalesPanel("sales_data_gaps"); }} className={`rounded-2xl border p-4 text-left transition hover:-translate-y-0.5 hover:shadow-sm ${activeSalesPanel === "sales_data_gaps" ? "border-[#e06b2c]/60 bg-[#e06b2c]/15" : "border-[#e06b2c]/25 bg-[#e06b2c]/8 hover:border-[#e06b2c]/45"}`}>
                      <p className="text-sm font-semibold text-neutral-950">Sales Data Gaps</p>
                      <p className="mt-1 text-xs leading-5 text-neutral-600">Existing field gaps for sold items.</p>
                    </button>
                    <button type="button" onClick={() => { setSalesEditItemId(null); setActiveSalesPanel("profit_review"); }} className={`rounded-2xl border p-4 text-left transition hover:-translate-y-0.5 hover:shadow-sm ${activeSalesPanel === "profit_review" ? "border-[#e06b2c]/60 bg-[#e06b2c]/15" : "border-[#e06b2c]/25 bg-[#e06b2c]/8 hover:border-[#e06b2c]/45"}`}>
                      <p className="text-sm font-semibold text-neutral-950">Profit Review</p>
                      <p className="mt-1 text-xs leading-5 text-neutral-600">Negative profit, missing costs, and shipping outliers.</p>
                    </button>
                  </div>
                </section>

                <section className="rounded-3xl border border-neutral-200 bg-white p-4 shadow-sm xl:col-span-2">
                  <div className="flex items-center justify-between gap-3">
                    <div>
                      <h2 className="text-sm font-semibold uppercase tracking-wide text-neutral-950">Platform Data</h2>
                      <p className="mt-1 text-xs text-neutral-500">Use the existing eBay CSV import and reconciliation tools.</p>
                    </div>
                    <span className="rounded-full bg-lime-50 px-3 py-1 text-xs font-semibold text-lime-800">Active</span>
                  </div>
                  <div className="mt-4 grid gap-3 sm:grid-cols-2">
                    <button type="button" onClick={() => { setActiveSalesPanel(null); openFinanceQueue("reconciliation"); }} className="rounded-2xl border border-orange-200 bg-orange-50 p-4 text-left transition hover:-translate-y-0.5 hover:border-orange-300 hover:bg-orange-100 hover:shadow-sm">
                      <p className="text-sm font-semibold text-orange-950">eBay Import & Review</p>
                      <p className="mt-1 text-xs leading-5 text-orange-900/75">Open the existing Finance CSV import and review area.</p>
                    </button>
                  </div>
                </section>
              </div>

              {activeSalesPanel && (
                <section ref={salesPanelRef} className="rounded-3xl border border-[#e06b2c]/25 bg-white p-5 shadow-sm">
                  <div className="mb-4 flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
                    <div>
                      <p className="text-xs font-semibold uppercase tracking-wide text-[#9c481b]">Sales Panel</p>
                      <h2 className="mt-1 text-lg font-semibold text-neutral-950">
                        {{
                          sold_items: "Sold Items",
                          completed_sales: "Completed Sales",
                          returns_refunds: "Returns & Refunds",
                          sales_data_gaps: "Sales Data Gaps",
                          profit_review: "Profit Review",
                        }[activeSalesPanel]}
                      </h2>
                    </div>
                    <button type="button" onClick={() => { setActiveSalesPanel(null); setSalesEditItemId(null); }} className="rounded-xl border border-stone-200 bg-white px-3 py-2 text-sm font-semibold text-stone-700 hover:bg-stone-50">Close</button>
                  </div>

                  {["sold_items", "completed_sales", "returns_refunds"].includes(activeSalesPanel) && (
                    <div className="grid gap-4">
                      {[
                        activeSalesPanel === "sold_items" && ["Sold items", salesWorkflow.soldItems],
                        activeSalesPanel === "completed_sales" && ["Completed sales", salesWorkflow.completedSales],
                        activeSalesPanel === "returns_refunds" && ["Returns & Refunds", salesWorkflow.problemItems],
                      ].filter(Boolean).map(([groupLabel, groupItems]) => (
                        <section key={groupLabel} className="rounded-2xl border border-[#eadfce] bg-[#fffaf0] p-4">
                          <div className="flex flex-col gap-1 border-b border-[#eadfce] pb-2 sm:flex-row sm:items-center sm:justify-between">
                            <h4 className="text-sm font-semibold uppercase tracking-wide text-[#8a3915]">{groupLabel}</h4>
                            <span className="text-xs font-semibold text-neutral-500">{groupItems.length} items</span>
                          </div>
                          <div className="mt-3 divide-y divide-[#eadfce] rounded-xl border border-[#eadfce] bg-white">
                            {groupItems.length === 0 && <p className="p-4 text-sm text-neutral-500">No items to review.</p>}
                            {groupItems.map((item) => (
                              <article key={item.id} className="p-3">
                                <div className="grid gap-3 lg:grid-cols-[1fr_2fr_auto] lg:items-start">
                                  <div>
                                    <div className="flex flex-wrap items-center gap-2">
                                      <h4 className="text-sm font-semibold text-neutral-950">{item.name || "Untitled item"}</h4>
                                      <span className={`rounded-full border px-2.5 py-0.5 text-[11px] font-semibold ${statusBadgeClass(item)}`}>{itemStatus(item)}</span>
                                    </div>
                                    <p className="mt-1 text-xs text-neutral-500">Sold {item.saleDate || "date not set"}</p>
                                    <p className="mt-1 text-xs font-semibold text-neutral-600">{buyerPlatformLabel(item.buyerPlatform)}</p>
                                  </div>

                                  <div className="grid gap-2 text-xs text-neutral-700 sm:grid-cols-3 xl:grid-cols-5">
                                    <p><span className="block font-semibold uppercase tracking-wide text-neutral-500">Sale price</span>{money(finalSaleValue(item))}</p>
                                    <p><span className="block font-semibold uppercase tracking-wide text-neutral-500">Purchase cost</span>{money(item.purchasePrice)}</p>
                                    <p><span className="block font-semibold uppercase tracking-wide text-neutral-500">Platform fees</span>{money(platformFees(item))}</p>
                                    <p><span className="block font-semibold uppercase tracking-wide text-neutral-500">Buyer shipping</span>{money(shippingChargedValue(item))}</p>
                                    <p><span className="block font-semibold uppercase tracking-wide text-neutral-500">Actual shipping</span>{money(actualShippingValue(item))}</p>
                                    <p><span className="block font-semibold uppercase tracking-wide text-neutral-500">Packaging</span>{money(packagingCostValue(item))}</p>
                                    <p><span className="block font-semibold uppercase tracking-wide text-neutral-500">Refund</span>{refundValue(item) ? money(refundValue(item)) : "-"}</p>
                                    <p><span className="block font-semibold uppercase tracking-wide text-neutral-500">Net profit</span><strong className={itemProfitValue(item) >= 0 ? "text-lime-800" : "text-red-700"}>{money(itemProfitValue(item))}</strong></p>
                                    <p><span className="block font-semibold uppercase tracking-wide text-neutral-500">Sale date</span>{item.saleDate || "-"}</p>
                                    <p><span className="block font-semibold uppercase tracking-wide text-neutral-500">Platform</span>{buyerPlatformLabel(item.buyerPlatform)}</p>
                                  </div>

                                  <div className="flex flex-wrap justify-start gap-2 lg:justify-end">
                                    <button type="button" onClick={() => setSalesEditItemId(item.id)} className="rounded-lg border border-neutral-300 px-2.5 py-1.5 text-[11px] font-semibold text-neutral-700 hover:bg-neutral-50">Edit Sale</button>
                                  </div>
                                </div>
                              </article>
                            ))}
                          </div>
                        </section>
                      ))}
                    </div>
                  )}

                  {activeSalesPanel === "sales_data_gaps" && (
                    <div className="grid gap-3 lg:grid-cols-2">
                      {[
                        ["Missing sale date", salesDataGapQueues.missingSaleDate],
                        ["Missing final sale price", salesDataGapQueues.missingFinalSalePrice],
                        ["Missing platform fees", salesDataGapQueues.missingPlatformFees],
                        ["Missing actual shipping cost", salesDataGapQueues.missingActualShippingCost],
                        ["Missing refund reason", salesDataGapQueues.missingRefundReason],
                      ].map(([label, queue]) => (
                        <div key={label} className="rounded-2xl border border-stone-200 bg-stone-50 p-3">
                          <div className="flex items-center justify-between gap-2">
                            <h4 className="text-sm font-semibold text-stone-950">{label}</h4>
                            <span className="rounded-full bg-white px-2 py-1 text-xs font-semibold text-stone-600">{queue.length}</span>
                          </div>
                          <div className="mt-3 space-y-2">
                            {queue.length === 0 && <p className="rounded-xl bg-white p-3 text-sm text-stone-500">No items.</p>}
                            {queue.map((item) => (
                              <div key={item.id} className="rounded-xl bg-white p-3">
                                <p className="text-sm font-semibold text-stone-950">{item.name || "Untitled item"}</p>
                                <p className="mt-1 text-xs text-stone-500">{itemStatus(item)} / {buyerPlatformLabel(item.buyerPlatform)} / {money(itemProfitValue(item))}</p>
                                <button type="button" onClick={() => setSalesEditItemId(item.id)} className="mt-2 rounded-lg border border-stone-200 bg-white px-2.5 py-1.5 text-xs font-semibold text-stone-700 hover:bg-stone-50">Edit Sale</button>
                              </div>
                            ))}
                          </div>
                        </div>
                      ))}
                    </div>
                  )}

                  {activeSalesPanel === "profit_review" && (
                    <div className="grid gap-3 lg:grid-cols-3">
                      {[
                        ["Negative profit items", salesProfitReviewQueues.negativeProfit],
                        ["Missing fee/shipping data", salesProfitReviewQueues.missingFeeShippingData],
                        ["High-cost outliers", salesProfitReviewQueues.highCostOutliers],
                      ].map(([label, queue]) => (
                        <div key={label} className="rounded-2xl border border-stone-200 bg-stone-50 p-3">
                          <div className="flex items-center justify-between gap-2">
                            <h4 className="text-sm font-semibold text-stone-950">{label}</h4>
                            <span className="rounded-full bg-white px-2 py-1 text-xs font-semibold text-stone-600">{queue.length}</span>
                          </div>
                          <div className="mt-3 space-y-2">
                            {queue.length === 0 && <p className="rounded-xl bg-white p-3 text-sm text-stone-500">No items.</p>}
                            {queue.map((item) => (
                              <div key={item.id} className="rounded-xl bg-white p-3">
                                <p className="text-sm font-semibold text-stone-950">{item.name || "Untitled item"}</p>
                                <p className="mt-1 text-xs text-stone-500">Profit {money(itemProfitValue(item))} / Fees {money(platformFees(item))} / Shipping {money(actualShippingValue(item))}</p>
                                <button type="button" onClick={() => setSalesEditItemId(item.id)} className="mt-2 rounded-lg border border-stone-200 bg-white px-2.5 py-1.5 text-xs font-semibold text-stone-700 hover:bg-stone-50">Edit Sale</button>
                              </div>
                            ))}
                          </div>
                        </div>
                      ))}
                    </div>
                  )}

                  {salesEditItem && (
                    <div className="mt-5 rounded-2xl border border-[#e06b2c]/25 bg-[#fffaf0] p-4">
                      <div className="flex flex-col gap-3 border-b border-[#eadfce] pb-3 sm:flex-row sm:items-start sm:justify-between">
                        <div>
                          <p className="text-xs font-semibold uppercase tracking-wide text-[#9c481b]">Sale Details</p>
                          <h4 className="mt-1 text-base font-semibold text-neutral-950">{salesEditItem.name || "Untitled item"}</h4>
                          <p className="mt-1 text-xs text-neutral-600">Edit sale, fee, shipping cost, refund, and completion fields for this item.</p>
                        </div>
                        <button type="button" onClick={() => setSalesEditItemId(null)} className="rounded-xl border border-stone-200 bg-white px-3 py-2 text-sm font-semibold text-stone-700 hover:bg-stone-50">Close</button>
                      </div>
                      <div className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
                        <Input label="Sale Date" type="date" value={salesEditItem.saleDate || ""} onChange={(e) => updateItemField(salesEditItem.id, "saleDate", e.target.value)} />
                        <Input label="Final Sale Price (€)" value={salesEditItem.finalSalePrice || ""} onChange={(e) => updateItemField(salesEditItem.id, "finalSalePrice", e.target.value)} />
                        <Select label="Buyer Platform" value={salesEditItem.buyerPlatform || "ebay"} onChange={(e) => updateItemField(salesEditItem.id, "buyerPlatform", e.target.value)}>
                          {buyerPlatformOptions.map(([value, label]) => <option key={value} value={value}>{label}</option>)}
                        </Select>
                        <Select label="Status" value={salesEditItem.status || "Sold"} onChange={(e) => updateItemField(salesEditItem.id, "status", e.target.value)}>
                          {salesStatusOptions.map((status) => <option key={status}>{status}</option>)}
                          {salesEditItem.status && !salesStatusOptions.includes(salesEditItem.status) && <option>{salesEditItem.status}</option>}
                        </Select>
                        <Input label="Shipping Charged to Buyer (€)" value={salesEditItem.shippingChargedToBuyer || ""} onChange={(e) => updateItemField(salesEditItem.id, "shippingChargedToBuyer", e.target.value)} />
                        <Input label="Actual Shipping Cost (€)" value={salesEditItem.actualShippingCost || salesEditItem.shippingCost || ""} onChange={(e) => updateItemFields(salesEditItem.id, { actualShippingCost: e.target.value, shippingCost: e.target.value })} />
                        <Input label="Packaging Cost (€)" value={salesEditItem.packagingCost || ""} onChange={(e) => updateItemField(salesEditItem.id, "packagingCost", e.target.value)} />
                        <Input label="Platform Fees (€)" value={salesEditItem.manualEbayFee || salesEditItem.ebayFees || ""} onChange={(e) => updateItemFields(salesEditItem.id, { manualEbayFee: e.target.value, ebayFeeMode: "Manual" })} />
                        <Input label="Refund Amount (€)" value={salesEditItem.refundAmount || ""} onChange={(e) => updateItemField(salesEditItem.id, "refundAmount", e.target.value)} />
                        <Input label="Refund Date" type="date" value={salesEditItem.refundDate || ""} onChange={(e) => updateItemField(salesEditItem.id, "refundDate", e.target.value)} />
                        <Input label="Return Postage Cost (€)" value={salesEditItem.returnPostageCost || ""} onChange={(e) => updateItemField(salesEditItem.id, "returnPostageCost", e.target.value)} />
                        <Input label="Refund Reason" value={salesEditItem.refundReason || ""} onChange={(e) => updateItemField(salesEditItem.id, "refundReason", e.target.value)} />
                      </div>
                    </div>
                  )}
                </section>
              )}
            </div>
          )}

          {activeTab === "finance" && activeFinancePanel === "monthly_closing" && (
            <div ref={financePanelRef} id="monthly-closing-summary" className="grid gap-5 print:block">
              <div className="flex justify-end print:hidden">
                <button type="button" onClick={() => setActiveFinancePanel(null)} className="rounded-xl border border-stone-200 bg-white px-3 py-2 text-sm font-semibold text-stone-700 hover:bg-stone-50">Close</button>
              </div>
              <FinanceHeader title={`Monthly Closing — ${monthLabel(closingMonth)}`} subtitle="Selected-month reseller activity and estimated performance." meta={closingMonth} />

              <div className="rounded-3xl border border-[#f0be45]/20 bg-white p-5 shadow-sm">
                <div className="mb-4 flex flex-col gap-1 border-b border-[#f0be45]/20 pb-3">
                  <h3 className="text-lg font-semibold text-neutral-950">Monthly performance</h3>
                  <p className="text-sm text-neutral-600">Fast view of what came in, what went out, and what may still need matching.</p>
                </div>
                <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
                  <StatCard icon={ShoppingCart} label="Gross Revenue" value={money(monthlyClosing.grossRevenue)} accentClass="bg-[#f0be45]" />
                  <StatCard icon={ReceiptText} label="Expenses" value={money(monthlyClosing.expenseTotal)} accentClass="bg-[#f0be45]" />
                  <StatCard icon={Euro} label="Estimated Net Profit" value={money(monthlyClosing.profitEstimate)} accentClass="bg-[#f0be45]" />
                  <StatCard icon={Package} label="Sold Items" value={monthlyClosing.soldCount} accentClass="bg-[#f0be45]" />
                  <StatCard icon={FileText} label="Estimated Proceeds After Fees & Shipping" value={money(monthlyClosing.estimatedProceedsAfterFeesShipping)} sub="Estimate only; not reconciled to actual eBay payouts" accentClass="bg-[#f0be45]" />
                </div>
              </div>

              <div className="rounded-3xl border border-neutral-200 bg-white p-5 shadow-sm print:border-0 print:shadow-none">
                <div className="flex flex-col gap-4 lg:flex-row lg:items-end lg:justify-between">
                  <div>
                    <h2 className="text-lg font-semibold text-neutral-950">Month-end organizer</h2>
                    <p className="mt-1 max-w-3xl text-sm text-neutral-600">Export or print the monthly pack when sales, fees, shipping, expenses, and receipt records have been checked.</p>
                  </div>
                  <div className="grid gap-2 sm:grid-cols-[180px_auto_auto]">
                    <Input label="Closing month" type="month" value={closingMonth} onChange={(e) => setClosingMonth(e.target.value)} />
                    <button type="button" onClick={exportMonthlyClosingJson} className="inline-flex items-center justify-center rounded-2xl bg-orange-300 px-4 py-3 text-sm font-semibold text-stone-950 hover:bg-orange-200 print:hidden">Export JSON</button>
                    <button type="button" onClick={() => window.print()} className="inline-flex items-center justify-center rounded-2xl border border-neutral-300 bg-white px-4 py-3 text-sm font-semibold text-neutral-700 hover:bg-neutral-50 print:hidden">Print Summary</button>
                  </div>
                </div>

                <div className="mt-5 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
                  <StatCard icon={ShoppingCart} label="Sales Value" value={money(monthlyClosing.salesTotal)} sub={`${monthlyClosing.soldCount} sold items`} />
                  <StatCard icon={ReceiptText} label="Purchase Spend" value={money(monthlyClosing.purchaseTotal)} sub={`${monthlyClosing.purchasedCount} purchased items`} />
                  <StatCard icon={Euro} label="Buyer Shipping" value={money(monthlyClosing.shippingCharged)} />
                  <StatCard icon={Package} label="Actual Shipping Costs" value={money(monthlyClosing.actualShippingCosts)} />
                  <StatCard icon={Package} label="Packaging Costs" value={money(monthlyClosing.packagingCosts)} />
                  <StatCard icon={Euro} label="Returns & Refunds" value={money(monthlyClosing.refundTotal)} />
                  <StatCard icon={FileText} label="Platform Fees" value={money(monthlyClosing.platformFeeTotal)} sub="eBay/import matching" />
                  <StatCard icon={ReceiptText} label="Expenses" value={money(monthlyClosing.expenseTotal)} sub={`${monthlyClosing.expenseCount} expense records`} />
                  <StatCard icon={Euro} label="Estimated Net Profit" value={money(monthlyClosing.profitEstimate)} sub="sold item profit - expenses" />
                  <StatCard icon={ReceiptText} label="Missing Proof" value={monthlyClosing.missingProofItems.length} />
                  <StatCard icon={FileText} label="Review Later" value={monthlyClosing.reviewItems.length} sub="Unsure / Review Later" />
                </div>
                <p className="mt-4 rounded-xl bg-stone-50 p-3 text-sm text-stone-600">Returns and refunds are currently grouped by the original sale month.</p>
              </div>

              <div className="grid gap-4 lg:grid-cols-2">
                <div className="rounded-3xl border border-neutral-200 bg-white p-5 shadow-sm print:break-inside-avoid">
                  <h3 className="text-sm font-semibold text-neutral-950">Counts by classification</h3>
                  <div className="mt-3 grid gap-3 sm:grid-cols-2">
                    {classificationOptions.map((classification) => (
                      <div key={classification} className="rounded-2xl bg-neutral-50 p-4">
                        <p className="text-xs font-semibold text-neutral-600">{classification}</p>
                        <p className="mt-1 text-2xl font-semibold text-neutral-950">{monthlyClosing.classificationBreakdown[classification] || 0}</p>
                      </div>
                    ))}
                  </div>
                </div>

                <div className="rounded-3xl border border-neutral-200 bg-white p-5 shadow-sm print:break-inside-avoid">
                  <h3 className="text-sm font-semibold text-neutral-950">Closing checks</h3>
                  <div className="mt-3 grid gap-3">
                    <div className="rounded-2xl bg-neutral-50 p-4">
                      <p className="text-xs font-semibold uppercase tracking-wide text-neutral-500">Items missing proof</p>
                      {monthlyClosing.missingProofItems.length === 0 ? (
                        <p className="mt-1 text-sm text-neutral-600">No missing proof records found for this month.</p>
                      ) : (
                        <ul className="mt-2 space-y-1 text-sm text-neutral-700">
                          {monthlyClosing.missingProofItems.map((item) => <li key={item.id}>{item.name} / {itemClassification(item)}</li>)}
                        </ul>
                      )}
                    </div>
                    <div className="rounded-2xl bg-neutral-50 p-4">
                      <p className="text-xs font-semibold uppercase tracking-wide text-neutral-500">Unsure / Review Later</p>
                      {monthlyClosing.reviewItems.length === 0 ? (
                        <p className="mt-1 text-sm text-neutral-600">No review-later items found for this month.</p>
                      ) : (
                        <ul className="mt-2 space-y-1 text-sm text-neutral-700">
                          {monthlyClosing.reviewItems.map((item) => <li key={item.id}>{item.name} / {item.status}</li>)}
                        </ul>
                      )}
                    </div>
                  </div>
                </div>
              </div>
            </div>
          )}

          {activeTab === "finance" && activeFinancePanel === "expense_manager" && (
            <div ref={financePanelRef} className="grid gap-3">
              <div className="flex justify-end">
                <button type="button" onClick={() => setActiveFinancePanel(null)} className="rounded-xl border border-stone-200 bg-white px-3 py-2 text-sm font-semibold text-stone-700 hover:bg-stone-50">Close</button>
              </div>
              <ExpenseManager
              expenseForm={expenseForm}
              editingExpenseId={editingExpenseId}
              expenseMonthFilter={expenseMonthFilter}
              expenseCategoryFilter={expenseCategoryFilter}
              expenseBusinessClassificationFilter={expenseBusinessClassificationFilter}
              expenseProofFilter={expenseProofFilter}
              filteredExpenses={filteredExpenses}
              filteredExpenseTotal={filteredExpenseTotal}
              expenseCategories={expenseCategories}
              items={items}
              purchaseTransactions={purchaseTransactions}
              evidenceRecords={evidenceRecords}
              money={money}
              onSaveExpense={saveExpense}
              onSetExpenseForm={setExpenseForm}
              onCancelExpenseEdit={() => { setEditingExpenseId(null); setExpenseForm(emptyExpense); }}
              onSetExpenseMonthFilter={setExpenseMonthFilter}
              onSetExpenseCategoryFilter={setExpenseCategoryFilter}
              onSetExpenseBusinessClassificationFilter={setExpenseBusinessClassificationFilter}
              onSetExpenseProofFilter={setExpenseProofFilter}
              onEditExpense={editExpense}
              onDeleteExpense={deleteExpense}
              onSaveExpenseEvidence={saveExpenseEvidence}
              />
            </div>
          )}

          {activeTab === "finance" && activeFinancePanel === "year_end" && (
            <div ref={financePanelRef} className="grid gap-5">
              <div className="flex justify-end">
                <button type="button" onClick={() => setActiveFinancePanel(null)} className="rounded-xl border border-stone-200 bg-white px-3 py-2 text-sm font-semibold text-stone-700 hover:bg-stone-50">Close</button>
              </div>
              <FinanceHeader title="Year-End & EÜR Estimate" subtitle={financeSectionDetails.yearEnd[1]} meta={CURRENT_YEAR} />

              <p className="rounded-2xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-900">Preparation estimate only. Figures are not yet based on fully reconciled purchase transactions, classified expenses, or dated refund events.</p>

              <div className="rounded-3xl border border-[#f0be45]/20 bg-white p-5 shadow-sm">
                <div className="mb-4 flex flex-col gap-1 border-b border-[#f0be45]/20 pb-3">
                  <h2 className="text-lg font-semibold text-neutral-950">Annual tax prep totals</h2>
                  <p className="text-sm text-neutral-600">Year-to-date support overview for German reseller self-reporting. This is tax support, not legal or tax advice.</p>
                </div>
                <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
                  <StatCard icon={ReceiptText} label={`Inventory cash spent ${CURRENT_YEAR}`} value={money(yearlySummary.purchaseTotal)} accentClass="bg-[#f0be45]" />
                  <StatCard icon={ShoppingCart} label={`Gross sales ${CURRENT_YEAR}`} value={money(yearlySummary.salesTotal)} accentClass="bg-[#f0be45]" />
                  <StatCard icon={Euro} label="Fees + shipping" value={money(yearlySummary.feesTotal)} accentClass="bg-[#f0be45]" />
                  <StatCard icon={ReceiptText} label="Expenses" value={money(yearlySummary.expenseTotal)} accentClass="bg-[#f0be45]" />
                  <StatCard icon={Euro} label="Estimated EÜR profit" value={money(yearlySummary.profit)} accentClass="bg-[#f0be45]" />
                </div>
              </div>

              <div className="rounded-3xl border border-neutral-200 bg-white p-5 shadow-sm">
                <div className="mb-4 flex flex-col gap-1 border-b border-neutral-100 pb-3">
                  <h3 className="text-lg font-semibold text-neutral-950">Business-only view</h3>
                  <p className="text-sm text-neutral-600">Business-only figures currently use Operational Classification.</p>
                </div>
                <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
                  <StatCard icon={ShoppingCart} label="Business sales" value={money(yearlyBusinessSummary.salesTotal)} sub={`${yearlyBusinessSummary.soldCount} sold items`} />
                  <StatCard icon={ReceiptText} label="Business inventory cash spent" value={money(yearlyBusinessSummary.purchaseTotal)} />
                  <StatCard icon={Euro} label="Business fees + shipping" value={money(yearlyBusinessSummary.feesTotal)} />
                  <StatCard icon={ReceiptText} label="All expense records" value={money(yearlySummary.expenseTotal)} sub="Expense records are not classification-split" />
                  <StatCard icon={Euro} label="Business item profit" value={money(yearlyBusinessSummary.profit)} />
                </div>
              </div>
            </div>
          )}

          {activeTab === "tools" && (
            <div className="grid gap-4">
              <div className="grid gap-4 xl:grid-cols-2">
                <section className="rounded-3xl border border-neutral-200 bg-white p-4 shadow-sm">
                  <div className="flex items-center justify-between gap-3">
                    <div>
                      <h2 className="text-sm font-semibold uppercase tracking-wide text-neutral-950">Issues & Diagnostics</h2>
                      <p className="mt-1 text-xs text-neutral-500">Data quality and consistency checks.</p>
                    </div>
                    <span className="rounded-full bg-lime-50 px-3 py-1 text-xs font-semibold text-lime-800">Active</span>
                  </div>
                  <div className="mt-4 grid gap-3 sm:grid-cols-2">
                    <button type="button" aria-expanded={activeToolPanel === "compliance_center"} aria-controls="tools-panel-compliance-center" onClick={() => setActiveToolPanel("compliance_center")} className={`rounded-2xl border p-4 text-left transition hover:-translate-y-0.5 hover:shadow-sm ${activeToolPanel === "compliance_center" ? "border-[#1f9d99]/50 bg-[#1f9d99]/15" : "border-[#1f9d99]/25 bg-[#1f9d99]/8 hover:border-[#1f9d99]/40"}`}>
                      <p className="text-sm font-semibold text-neutral-950">Compliance Center</p>
                      <p className="mt-1 text-xs leading-5 text-neutral-600">Review item readiness queues.</p>
                    </button>
                    <button type="button" aria-expanded={activeToolPanel === "canonical_field_audit"} aria-controls="tools-panel-canonical-field-audit" onClick={() => setActiveToolPanel("canonical_field_audit")} className={`rounded-2xl border p-4 text-left transition hover:-translate-y-0.5 hover:shadow-sm ${activeToolPanel === "canonical_field_audit" ? "border-[#1f9d99]/50 bg-[#1f9d99]/15" : "border-[#1f9d99]/25 bg-[#1f9d99]/8 hover:border-[#1f9d99]/40"}`}>
                      <p className="text-sm font-semibold text-neutral-950">Canonical Field Audit</p>
                      <p className="mt-1 text-xs leading-5 text-neutral-600">Inspect legacy and canonical field conflicts without changing data.</p>
                    </button>
                  </div>
                </section>

                <section className="rounded-3xl border border-neutral-200 bg-white p-4 shadow-sm">
                  <div className="flex items-center justify-between gap-3">
                    <div>
                      <h2 className="text-sm font-semibold uppercase tracking-wide text-neutral-950">eBay Listing</h2>
                      <p className="mt-1 text-xs text-neutral-500">Listing and import work queues.</p>
                    </div>
                    <span className="rounded-full bg-lime-50 px-3 py-1 text-xs font-semibold text-lime-800">Active</span>
                  </div>
                  <div className="mt-4 grid gap-3 sm:grid-cols-2">
                    <button type="button" onClick={() => { setActiveToolPanel(null); openStockQueue("needsAttention", "Needs Listing Preparation"); }} className="rounded-2xl border border-orange-200 bg-orange-50 p-4 text-left transition hover:-translate-y-0.5 hover:border-orange-300 hover:bg-orange-100 hover:shadow-sm">
                      <p className="text-sm font-semibold text-orange-950">Open Listing Queue</p>
                      <p className="mt-1 text-xs leading-5 text-orange-900/75">Show items that need listing preparation.</p>
                    </button>
                    <button type="button" onClick={() => { setActiveToolPanel(null); openFinanceQueue("reconciliation"); }} className="rounded-2xl border border-orange-200 bg-orange-50 p-4 text-left transition hover:-translate-y-0.5 hover:border-orange-300 hover:bg-orange-100 hover:shadow-sm">
                      <p className="text-sm font-semibold text-orange-950">Open eBay Import & Review</p>
                      <p className="mt-1 text-xs leading-5 text-orange-900/75">Open existing CSV import tools.</p>
                    </button>
                  </div>
                </section>

                <section className="rounded-3xl border border-neutral-200 bg-white p-4 shadow-sm">
                  <div className="flex items-center justify-between gap-3">
                    <div>
                      <h2 className="text-sm font-semibold uppercase tracking-wide text-neutral-950">Help & Information</h2>
                      <p className="mt-1 text-xs text-neutral-500">App information and guidance.</p>
                    </div>
                    <span className="rounded-full bg-stone-100 px-3 py-1 text-xs font-semibold text-stone-600">Available</span>
                  </div>
                  <div className="mt-4 grid gap-3 sm:grid-cols-3">
                    <button type="button" onClick={() => { setActiveToolPanel(null); setActiveToolInfoModal("app_info"); }} className="rounded-2xl border border-[#1f9d99]/25 bg-[#1f9d99]/8 p-4 text-left transition hover:-translate-y-0.5 hover:border-[#1f9d99]/40 hover:shadow-sm">
                      <p className="text-sm font-semibold text-neutral-950">App Info</p>
                      <p className="mt-1 text-xs leading-5 text-neutral-600">Storage and sync status.</p>
                    </button>
                    <button type="button" onClick={() => { setActiveToolPanel(null); setActiveToolInfoModal("help"); }} className="rounded-2xl border border-[#1f9d99]/25 bg-[#1f9d99]/8 p-4 text-left transition hover:-translate-y-0.5 hover:border-[#1f9d99]/40 hover:shadow-sm">
                      <p className="text-sm font-semibold text-neutral-950">Help Guide</p>
                      <p className="mt-1 text-xs leading-5 text-neutral-600">Workflow guide.</p>
                    </button>
                    <button type="button" onClick={() => { setActiveToolPanel(null); setActiveToolInfoModal("backup_instructions"); }} className="rounded-2xl border border-[#1f9d99]/25 bg-[#1f9d99]/8 p-4 text-left transition hover:-translate-y-0.5 hover:border-[#1f9d99]/40 hover:shadow-sm">
                      <p className="text-sm font-semibold text-neutral-950">Backup Instructions</p>
                      <p className="mt-1 text-xs leading-5 text-neutral-600">Backup and restore notes.</p>
                    </button>
                  </div>
                </section>

                <section className="rounded-3xl border border-neutral-200 bg-stone-50 p-4 xl:col-span-2">
                  <div className="flex items-center justify-between gap-3">
                    <div>
                      <h2 className="text-sm font-semibold uppercase tracking-wide text-neutral-700">Planned</h2>
                      <p className="mt-1 text-xs text-neutral-500">Future reports, exports, and reusable templates.</p>
                    </div>
                    <span className="rounded-full bg-stone-100 px-3 py-1 text-xs font-semibold text-stone-600">Disabled</span>
                  </div>
                  <div className="mt-4 grid gap-4 lg:grid-cols-2">
                    <div>
                      <h3 className="text-xs font-semibold uppercase tracking-wide text-stone-600">Reports</h3>
                      <div className="mt-2 grid gap-3 sm:grid-cols-3">
                        {[
                          ["Monthly Report", "Month-end overview."],
                          ["Tax Export Package", "Accountant-ready bundle."],
                          ["Profit Summary", "Sales and cost summary."],
                        ].map(([label, description]) => (
                          <button key={label} type="button" disabled className="rounded-2xl border border-stone-200 bg-white p-4 text-left opacity-75">
                            <p className="text-sm font-semibold text-stone-700">{label}</p>
                            <p className="mt-1 text-xs leading-5 text-stone-500">{description}</p>
                          </button>
                        ))}
                      </div>
                    </div>
                    <div>
                      <h3 className="text-xs font-semibold uppercase tracking-wide text-stone-600">Templates</h3>
                      <div className="mt-2 grid gap-3 sm:grid-cols-3">
                        {[
                          ["Listing Templates", "Reusable listing structures."],
                          ["Condition Text Templates", "Saved condition wording."],
                          ["Eigenbeleg Text Templates", "Reusable self-receipt text."],
                        ].map(([label, description]) => (
                          <button key={label} type="button" disabled className="rounded-2xl border border-stone-200 bg-white p-4 text-left opacity-75">
                            <p className="text-sm font-semibold text-stone-700">{label}</p>
                            <p className="mt-1 text-xs leading-5 text-stone-500">{description}</p>
                          </button>
                        ))}
                      </div>
                    </div>
                  </div>
                </section>
              </div>

              {activeToolPanel && (
                <section ref={toolPanelRef} className="rounded-3xl border border-[#1f9d99]/25 bg-white p-5 shadow-sm">
                  <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
                    <div>
                      <p className="text-xs font-semibold uppercase tracking-wide text-[#1f9d99]">Tool Details</p>
                      {activeToolPanel === "compliance_center" && (
                        <>
                          <h2 id="tools-panel-compliance-center" className="mt-1 text-lg font-semibold text-neutral-950">Compliance Center</h2>
                          <div className="mt-3 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
                            {[
                              ["Ready", complianceSummary.ready],
                              ["Incomplete", complianceSummary.incomplete],
                              ["Needs Eigenbeleg", complianceSummary.needsEigenbeleg],
                              ["Not applicable", complianceSummary.notApplicable],
                            ].map(([label, value]) => (
                              <div key={label} className="rounded-2xl bg-stone-50 p-3">
                                <p className="text-xs font-semibold text-stone-500">{label}</p>
                                <p className="mt-1 text-xl font-semibold text-stone-950">{value}</p>
                              </div>
                            ))}
                          </div>
                          <div className="mt-4 grid gap-3 lg:grid-cols-3">
                            {[
                              ["Missing Purchase Records", complianceIssueQueues.missingPurchaseRecords],
                              ["Missing Evidence", complianceIssueQueues.missingEvidence],
                              ["Needs Eigenbeleg", complianceIssueQueues.needsEigenbeleg],
                            ].map(([label, queue]) => (
                              <div key={label} className="rounded-2xl border border-stone-200 bg-stone-50 p-3">
                                <div className="flex items-center justify-between gap-2">
                                  <h3 className="text-sm font-semibold text-stone-950">{label}</h3>
                                  <span className="rounded-full bg-white px-2 py-1 text-xs font-semibold text-stone-600">{queue.length}</span>
                                </div>
                                <div className="mt-3 space-y-2">
                                  {queue.length === 0 && <p className="rounded-xl bg-white p-3 text-sm text-stone-500">No items.</p>}
                                  {queue.map((item) => (
                                    <div key={item.id} className="rounded-xl bg-white p-3">
                                      <p className="text-sm font-semibold text-stone-950">{item.name || "Untitled item"}</p>
                                      <p className="mt-1 text-xs text-stone-500">{sellerClassificationLabel(item.sellerClassification)}</p>
                                      <button type="button" onClick={() => editItem(item)} className="mt-2 rounded-lg border border-stone-200 bg-white px-2.5 py-1.5 text-xs font-semibold text-stone-700 hover:bg-stone-50">Open Item</button>
                                    </div>
                                  ))}
                                </div>
                              </div>
                            ))}
                          </div>
                        </>
                      )}
                      {activeToolPanel === "canonical_field_audit" && (
                        <div id="tools-panel-canonical-field-audit" className="mt-1 min-w-0">
                          <h2 className="text-lg font-semibold text-neutral-950">Canonical Field Audit</h2>
                          <p className="mt-2 rounded-xl border border-amber-200 bg-amber-50 p-3 text-sm font-semibold text-amber-900">Diagnostic only. No data is changed.</p>
                          <p className="mt-2 text-sm text-neutral-600">Audited {canonicalFieldAudit.itemCount} current in-memory items.</p>

                          <div className="mt-4 overflow-x-auto rounded-2xl border border-stone-200">
                            <table className="min-w-full text-left text-xs">
                              <thead className="bg-stone-100 text-stone-600">
                                <tr>
                                  <th className="px-3 py-2 font-semibold">Legacy → canonical</th>
                                  <th className="px-3 py-2 font-semibold">Neither</th>
                                  <th className="px-3 py-2 font-semibold">Legacy only</th>
                                  <th className="px-3 py-2 font-semibold">Canonical only</th>
                                  <th className="px-3 py-2 font-semibold">Equal</th>
                                  <th className="px-3 py-2 font-semibold text-red-700">Conflicting</th>
                                </tr>
                              </thead>
                              <tbody className="divide-y divide-stone-200 bg-white">
                                {Object.values(canonicalFieldAudit.pairs).map((pair) => (
                                  <tr key={pair.legacyPath} className={pair.counts.conflicting ? "bg-red-50" : ""}>
                                    <td className="px-3 py-2 font-mono text-[11px] font-semibold text-stone-800">{pair.legacyPath} → {pair.canonicalPath}</td>
                                    <td className="px-3 py-2 tabular-nums">{pair.counts.neitherPopulated}</td>
                                    <td className="px-3 py-2 tabular-nums">{pair.counts.legacyOnly}</td>
                                    <td className="px-3 py-2 tabular-nums">{pair.counts.canonicalOnly}</td>
                                    <td className="px-3 py-2 tabular-nums">{pair.counts.equal}</td>
                                    <td className={`px-3 py-2 tabular-nums font-bold ${pair.counts.conflicting ? "text-red-700" : "text-stone-500"}`}>{pair.counts.conflicting}</td>
                                  </tr>
                                ))}
                              </tbody>
                            </table>
                          </div>

                          <div className="mt-5 space-y-3">
                            <h3 className="text-sm font-semibold uppercase tracking-wide text-stone-700">True alias conflicts</h3>
                            {Object.values(canonicalFieldAudit.pairs).every((pair) => pair.conflicts.length === 0) && <p className="rounded-xl bg-lime-50 p-3 text-sm text-lime-900">No conflicting alias values found.</p>}
                            {Object.values(canonicalFieldAudit.pairs).flatMap((pair) => pair.conflicts.map((conflict) => ({ ...conflict, legacyPath: pair.legacyPath, canonicalPath: pair.canonicalPath }))).map((conflict) => {
                              const auditedItem = items[conflict.itemIndex];
                              return (
                                <article key={`${conflict.legacyPath}:${conflict.itemId}:${conflict.itemIndex}`} className="rounded-2xl border border-red-200 bg-red-50 p-3">
                                  <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
                                    <div className="min-w-0">
                                      <p className="text-sm font-semibold text-red-950">{conflict.itemName || "Untitled item"}</p>
                                      <p className="mt-1 break-all text-xs text-red-800">Item ID: {conflict.itemId || "(missing)"}</p>
                                      <div className="mt-2 grid gap-2 lg:grid-cols-2">
                                        <p className="break-all rounded-xl bg-white p-2 text-xs text-stone-700"><strong>{conflict.legacyPath}:</strong> {auditValue(conflict.legacyValue)}</p>
                                        <p className="break-all rounded-xl bg-white p-2 text-xs text-stone-700"><strong>{conflict.canonicalPath}:</strong> {auditValue(conflict.canonicalValue)}</p>
                                      </div>
                                    </div>
                                    {auditedItem && <button type="button" onClick={() => editItem(auditedItem)} className="shrink-0 rounded-lg border border-red-300 bg-white px-3 py-2 text-xs font-semibold text-red-800 hover:bg-red-100">Open Item</button>}
                                  </div>
                                </article>
                              );
                            })}
                          </div>

                          <div className="mt-5 rounded-2xl border border-stone-200 bg-stone-50 p-4">
                            <h3 className="text-sm font-semibold uppercase tracking-wide text-stone-700">Classification Consistency</h3>
                            <p className="mt-2 text-xs leading-5 text-stone-600">Operational classification and seller/compliance treatment are different concepts. Differences are shown for review, not as canonical-field conflicts. Seller classification affects compliance treatment and is not changed by this diagnostic.</p>
                            <div className="mt-3 grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
                              {Object.entries(canonicalFieldAudit.classification.counts).map(([label, count]) => (
                                <p key={label} className={`rounded-xl bg-white p-2 text-xs ${label === "differentClassification" && count ? "font-bold text-amber-800" : "text-stone-700"}`}>{label}: <strong>{count}</strong></p>
                              ))}
                            </div>
                            <div className="mt-3 space-y-2">
                              {[...canonicalFieldAudit.classification.differentClassification.map((entry) => ({ ...entry, auditResult: "Different classification" })), ...canonicalFieldAudit.classification.reviewRequired.map((entry) => ({ ...entry, auditResult: "Review" }))].map((entry) => {
                                const auditedItem = items[entry.itemIndex];
                                return (
                                  <article key={`${entry.auditResult}:${entry.itemId}:${entry.itemIndex}`} className="rounded-xl border border-amber-200 bg-amber-50 p-3">
                                    <div className="flex flex-col gap-2 sm:flex-row sm:items-start sm:justify-between">
                                      <div>
                                        <p className="text-sm font-semibold text-stone-950">{entry.itemName || "Untitled item"} — {entry.auditResult}</p>
                                        <p className="mt-1 break-all text-xs text-stone-600">Item ID: {entry.itemId || "(missing)"}</p>
                                        <p className="mt-2 text-xs text-stone-700"><strong>classification:</strong> {auditValue(entry.classification)}</p>
                                        <p className="mt-1 text-xs text-stone-700"><strong>sellerClassification:</strong> {auditValue(entry.sellerClassification)}</p>
                                      </div>
                                      {auditedItem && <button type="button" onClick={() => editItem(auditedItem)} className="shrink-0 rounded-lg border border-stone-300 bg-white px-3 py-2 text-xs font-semibold text-stone-700 hover:bg-stone-100">Open Item</button>}
                                    </div>
                                  </article>
                                );
                              })}
                            </div>
                          </div>
                        </div>
                      )}
                    </div>
                    <button type="button" onClick={() => setActiveToolPanel(null)} className="rounded-xl border border-stone-200 bg-white px-3 py-2 text-sm font-semibold text-stone-700 hover:bg-stone-50">Close</button>
                  </div>
                </section>
              )}

              {activeToolInfoModal === "app_info" && (
                <ModalDialog title="App Info" onClose={() => setActiveToolInfoModal(null)}>
                  <div className="grid gap-3 text-sm text-neutral-700 sm:grid-cols-2">
                    <p className="rounded-2xl bg-stone-50 p-3">ResellIt stores data in this browser using localStorage.</p>
                    <p className="rounded-2xl bg-stone-50 p-3">No backend or cloud sync is connected.</p>
                  </div>
                </ModalDialog>
              )}
              {activeToolInfoModal === "help" && (
                <ModalDialog title="Help Guide" onClose={() => setActiveToolInfoModal(null)}>
                  <div className="text-sm text-neutral-700">
                    <p className="leading-6 text-neutral-600">ResellIt keeps stock, selling, and financial review work together. Start with an item, prepare it for sale, then record and review the outcome.</p>
                    <div className="mt-4 grid gap-3 sm:grid-cols-2">
                      {[
                        ["Getting Started", "Create or import an item in Stock Control, complete its details and listing preparation, then use Sales and Finance to review activity and records."],
                        ["Stock Control", "Create Draft items, review and complete their details, filter the Stock Register, and prepare listing content. Import GPT Item can also create a Draft from a pasted ResellIt Listing Package."],
                        ["Sales", "Use Sales Activity to review sold, completed, and returned items. Sales Review highlights data gaps and profit checks, while Platform Data covers imported marketplace activity."],
                        ["Finance", "Review Monthly Closing, add or check expenses in Expense Manager, manage purchases and invoices, and import and review eBay report data."],
                        ["Tools", "Open diagnostics, use eBay workflow shortcuts, or view help and app information. Reports and Templates shown under Planned are not yet available."],
                        ["AI Tools", "Use Import GPT Item in the sidebar to paste and review a Listing Package, create a new Draft stock item, and continue through the normal item-completion workflow."],
                      ].map(([title, description]) => (
                        <section key={title} className="rounded-2xl border border-[#1f9d99]/20 bg-[#1f9d99]/5 p-4">
                          <h3 className="font-semibold text-neutral-950">{title}</h3>
                          <p className="mt-1.5 leading-6 text-neutral-600">{description}</p>
                        </section>
                      ))}
                    </div>
                  </div>
                </ModalDialog>
              )}
              {activeToolInfoModal === "backup_instructions" && (
                <ModalDialog title="Backup Instructions" onClose={() => setActiveToolInfoModal(null)}>
                  <div className="text-sm text-neutral-700">
                    <p className="leading-6 text-neutral-600">A ResellIt backup is a dated JSON file you can keep outside the browser and use to restore your working records.</p>
                    <div className="mt-4 grid gap-3 sm:grid-cols-2">
                      <section className="rounded-2xl border border-[#1f9d99]/20 bg-[#1f9d99]/5 p-4">
                        <h3 className="font-semibold text-neutral-950">About Backups</h3>
                        <p className="mt-1.5 leading-6 text-neutral-600">Backups include items, expenses, purchase records and allocations, evidence metadata, Eigenbelege, normalized eBay records, and mapping profiles. External files, raw eBay import batch history, and display preferences are not bundled.</p>
                      </section>
                      <section className="rounded-2xl border border-[#1f9d99]/20 bg-[#1f9d99]/5 p-4">
                        <h3 className="font-semibold text-neutral-950">Export a Backup</h3>
                        <ol className="mt-2 space-y-1.5 leading-6 text-neutral-600">
                          <li><strong className="text-neutral-800">1.</strong> Open Backup in the left sidebar.</li>
                          <li><strong className="text-neutral-800">2.</strong> Choose Export Backup.</li>
                          <li><strong className="text-neutral-800">3.</strong> ResellIt downloads a dated JSON backup file.</li>
                        </ol>
                      </section>
                      <section className="rounded-2xl border border-[#1f9d99]/20 bg-[#1f9d99]/5 p-4">
                        <h3 className="font-semibold text-neutral-950">Restore a Backup</h3>
                        <ol className="mt-2 space-y-1.5 leading-6 text-neutral-600">
                          <li><strong className="text-neutral-800">1.</strong> Open Backup and choose Import Backup.</li>
                          <li><strong className="text-neutral-800">2.</strong> Select a ResellIt JSON backup file.</li>
                          <li><strong className="text-neutral-800">3.</strong> ResellIt checks and prepares the backup.</li>
                          <li><strong className="text-neutral-800">4.</strong> Review the item and expense counts, then confirm the restore.</li>
                        </ol>
                      </section>
                      <section className="rounded-2xl border border-stone-200 bg-stone-50 p-4">
                        <h3 className="font-semibold text-neutral-950">Good Backup Practice</h3>
                        <ul className="mt-2 space-y-1.5 leading-6 text-neutral-600">
                          <li>• Export regularly and before significant imports or data changes.</li>
                          <li>• Store backup files somewhere safe outside the browser.</li>
                          <li>• Keep more than the latest backup where practical.</li>
                        </ul>
                      </section>
                      <section className="rounded-2xl border border-amber-300 bg-amber-50 p-4 text-amber-950 sm:col-span-2">
                        <h3 className="font-semibold">Important Before Restoring</h3>
                        <p className="mt-1.5 leading-6">Restoring replaces the current ResellIt records covered by the backup; it does not merge them. Export a current backup first if you may need today’s data later. There is no automatic rollback or restore history.</p>
                      </section>
                    </div>
                  </div>
                </ModalDialog>
              )}
            </div>
          )}

          {activeTab !== "stock" && activeTab !== "sales" && activeTab !== "finance" && activeTab !== "tools" && filtered.map((item) => {
            const itemProfit = itemProfitValue(item);
            const classification = itemClassification(item);
            const proofExpanded = expandedProofId === item.id;
            const priceExpanded = expandedCardPanel === `${item.id}:price`;
            const listingExpanded = expandedCardPanel === `${item.id}:listing`;
            const feeExpanded = expandedCardPanel === `${item.id}:fees`;
            const proofStatus = needsProofRecord(item) ? "Missing proof" : "Proof recorded";
            const listingDraft = generateListingDraft(item);
            const itemListingLabels = listingLabels(item);
            return (
              <article key={item.id} className="premium-card rounded-2xl border border-neutral-200 bg-white p-3 shadow-sm">
                <div className="flex flex-col gap-3 md:flex-row md:items-start md:justify-between">
                  <div className="flex gap-3">
                    <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <h3 className="text-base font-semibold text-neutral-950 md:text-lg">{item.name}</h3>
                      <span className={`rounded-full border px-3 py-1 text-xs font-semibold ${statusBadgeClass(item)}`}>{itemStatus(item)}</span>
                      <span className="rounded-full bg-stone-900 px-3 py-1 text-xs font-medium text-amber-50">{classification}</span>
                      <span className="rounded-full bg-neutral-100 px-3 py-1 text-xs font-medium text-neutral-700">{item.category || "No category"}</span>
                    </div>
                    <p className="mt-1 text-sm text-neutral-600">{item.sourceType} / {item.sourceLocation || "No location"} / bought {item.purchaseDate}</p>
                    </div>
                  </div>
                  <div className="flex flex-wrap gap-2">
                    <button onClick={() => editItem(item)} className="inline-flex items-center gap-2 rounded-xl border border-neutral-300 px-3 py-2 text-sm font-semibold text-neutral-700 hover:bg-neutral-50"><Edit3 size={16} /> Edit</button>
                    <button onClick={() => deleteItem(item.id)} className="rounded-xl border border-red-200 bg-red-50 p-2 text-red-700 hover:bg-red-100"><Trash2 size={16} /></button>
                  </div>
                </div>

                <div className="mt-3 grid grid-cols-2 gap-2 md:grid-cols-5">
                  <div className="rounded-2xl bg-neutral-50 p-3"><p className="text-xs text-neutral-500">Purchase</p><p className="mt-1 font-semibold">{money(item.purchasePrice)}</p></div>
                  <div className="rounded-2xl bg-neutral-50 p-3"><p className="text-xs text-neutral-500">Listing</p><p className="mt-1 font-semibold">{money(item.chosenListingPrice || item.expectedSalePrice)}</p></div>
                  {isSoldStatus(item) && <div className="rounded-2xl bg-neutral-50 p-3"><p className="text-xs text-neutral-500">Final sale</p><p className="mt-1 font-semibold">{money(finalSaleValue(item))}</p></div>}
                  <div className={`rounded-2xl border p-3 ${proofBadgeClass(item)}`}><p className="text-xs opacity-75">Proof</p><p className="mt-1 font-semibold">{proofStatus}</p></div>
                  <div className="col-span-2 rounded-2xl bg-lime-100 p-3 text-lime-900 md:col-span-1"><p className="text-xs text-lime-700">Profit</p><p className="mt-1 font-semibold">{money(itemProfit)}</p></div>
                </div>

                <div className="mt-3 flex flex-wrap gap-1.5">
                  <button type="button" onClick={() => setExpandedCardPanel(priceExpanded ? "" : `${item.id}:price`)} className="rounded-xl border border-neutral-300 px-3 py-1.5 text-xs font-semibold text-neutral-700 hover:bg-neutral-50">{priceExpanded ? "Hide price" : "Price"}</button>
                  <button type="button" onClick={() => setExpandedCardPanel(listingExpanded ? "" : `${item.id}:listing`)} className="rounded-xl border border-neutral-300 px-3 py-1.5 text-xs font-semibold text-neutral-700 hover:bg-neutral-50">{listingExpanded ? "Hide listing" : "Listing"}</button>
                  <button type="button" onClick={() => setExpandedProofId(proofExpanded ? null : item.id)} className="rounded-xl border border-neutral-300 px-3 py-1.5 text-xs font-semibold text-neutral-700 hover:bg-neutral-50">{proofExpanded ? "Hide proof" : "Proof"}</button>
                  <button type="button" onClick={() => setExpandedCardPanel(feeExpanded ? "" : `${item.id}:fees`)} className="rounded-xl border border-neutral-300 px-3 py-1.5 text-xs font-semibold text-neutral-700 hover:bg-neutral-50">{feeExpanded ? "Hide fees" : "Fees"}</button>
                </div>

                {priceExpanded && <div className="mt-3 rounded-2xl border border-neutral-200 bg-white p-4">
                  <div className="flex flex-col gap-3 lg:flex-row lg:items-start lg:justify-between">
                    <div>
                      <p className="text-xs font-semibold uppercase tracking-wide text-neutral-500">Price research</p>
                      <p className="mt-1 text-sm text-neutral-600">Use sold/completed listings where possible; active listings are asking prices, not confirmed sale prices.</p>
                      <div className="mt-3 grid grid-cols-2 gap-2 text-sm md:grid-cols-4">
                        <div className="rounded-xl bg-neutral-50 p-3"><p className="text-xs text-neutral-500">Low</p><p className="font-semibold">{money(item.priceResearchLow || item.researchedLowPrice)}</p></div>
                        <div className="rounded-xl bg-neutral-50 p-3"><p className="text-xs text-neutral-500">Mid</p><p className="font-semibold">{money(item.priceResearchMid || item.researchedMidPrice)}</p></div>
                        <div className="rounded-xl bg-neutral-50 p-3"><p className="text-xs text-neutral-500">High</p><p className="font-semibold">{money(item.priceResearchHigh || item.researchedHighPrice)}</p></div>
                        <div className="rounded-xl bg-stone-100 p-3 text-stone-900"><p className="text-xs text-stone-500">Chosen</p><p className="font-semibold">{money(item.chosenListingPrice || item.expectedSalePrice)}</p></div>
                      </div>
                      {item.priceResearchNotes && <p className="mt-3 text-sm text-neutral-600">{item.priceResearchNotes}</p>}
                      {item.priceResearchUpdatedAt && <p className="mt-2 text-xs text-neutral-500">Updated: {new Date(item.priceResearchUpdatedAt).toLocaleString("de-DE")}</p>}
                    </div>
                    <div className="flex flex-wrap gap-2 lg:max-w-sm lg:justify-end">
                      {priceResearchLinks(item).map(([label, href]) => (
                        <a key={label} href={href} target="_blank" rel="noreferrer" className="rounded-xl border border-neutral-300 px-3 py-2 text-sm font-semibold text-neutral-700 hover:bg-neutral-50">{label}</a>
                      ))}
                    </div>
                  </div>
                </div>}

                {listingExpanded && (
                  <div className="mt-3 rounded-2xl border border-neutral-200 bg-white p-4">
                    <div className="flex flex-col gap-3 lg:flex-row lg:items-start lg:justify-between">
                      <div>
                        <p className="text-xs font-semibold uppercase tracking-wide text-neutral-500">Listing Studio</p>
                        <p className="mt-1 font-semibold text-neutral-950">{listingDraft.title}</p>
                        <p className="mt-2 whitespace-pre-wrap text-sm text-neutral-600">{listingDraft.condition}</p>
                        {listingCopyBlockReason(item, "html") && <p role="alert" className="mt-2 text-sm font-semibold text-amber-800">{listingCopyBlockReason(item, "html")} Open the item editor to review.</p>}
                      </div>
                      <div className="flex flex-wrap gap-2">
                        <button type="button" onClick={() => copyText(itemListingLabels.title.toLowerCase(), listingDraft.title)} className="rounded-xl border border-neutral-300 px-3 py-2 text-sm font-semibold text-neutral-700 hover:bg-neutral-50">{itemListingLabels.copyTitle}</button>
                        <button type="button" onClick={() => copyListingText(item, "condition", itemListingLabels.condition.toLowerCase(), listingDraft.condition)} className="rounded-xl border border-neutral-300 px-3 py-2 text-sm font-semibold text-neutral-700 hover:bg-neutral-50">{itemListingLabels.copyCondition}</button>
                        <button type="button" onClick={() => copyListingText(item, "plain", itemListingLabels.description.toLowerCase(), listingDraft.description)} className="rounded-xl border border-neutral-300 px-3 py-2 text-sm font-semibold text-neutral-700 hover:bg-neutral-50">{itemListingLabels.copyDescription}</button>
                        <button type="button" onClick={() => copyListingText(item, "html", "HTML description", listingDraft.htmlDescription)} className="rounded-xl border border-neutral-300 px-3 py-2 text-sm font-semibold text-neutral-700 hover:bg-neutral-50">{itemListingLabels.copyHtmlDescription}</button>
                      </div>
                    </div>
                    <div className="mt-4 grid gap-3 lg:grid-cols-2">
                      <div className="rounded-xl bg-neutral-50 p-3">
                        <p className="text-xs font-semibold text-neutral-500">{itemListingLabels.included}</p>
                        <p className="mt-1 whitespace-pre-wrap text-sm text-neutral-700">{includedAccessoryNames(item.includedAccessories, item.includedItems).join(", ") || itemListingLabels.notSpecified}</p>
                      </div>
                      <div className="rounded-xl bg-neutral-50 p-3">
                        <p className="text-xs font-semibold text-neutral-500">Source fields</p>
                        <p className="mt-1 text-sm text-neutral-700">{[item.brand, item.model, item.sizeSpecs, item.colour, item.conditionGrade].filter(Boolean).join(" / ") || itemListingLabels.noSourceFields}</p>
                      </div>
                    </div>
                    <pre className="mt-3 max-h-44 overflow-auto whitespace-pre-wrap rounded-xl bg-neutral-50 p-3 text-xs text-neutral-700">{listingDraft.description}</pre>
                    <div className="mt-3">
                      <p className="mb-1.5 text-xs font-semibold text-neutral-500">{itemListingLabels.preview}</p>
                      <div className="max-h-80 overflow-auto rounded-xl border border-neutral-200 bg-neutral-50 p-3">
                        <div dangerouslySetInnerHTML={{ __html: sanitizeHtmlPreview(listingDraft.htmlDescription) }} />
                      </div>
                    </div>
                    <div className="mt-3 flex flex-wrap gap-2">
                      {listingResearchLinks(item).map(([label, href]) => (
                        <a key={label} href={href} target="_blank" rel="noreferrer" className="rounded-xl border border-neutral-300 px-3 py-2 text-sm font-semibold text-neutral-700 hover:bg-neutral-50">{label}</a>
                      ))}
                    </div>
                  </div>
                )}

                {feeExpanded && <div className="mt-3 rounded-2xl bg-neutral-50 p-4">
                    <p className="text-xs font-semibold uppercase tracking-wide text-neutral-500">Fee model</p>
                    <p className="mt-1 text-sm">Mode: <strong>{item.ebayFeeMode || (item.ebayFees ? "Legacy fee field" : DEFAULT_EBAY_FEE_MODE)}</strong></p>
                    <p className="mt-2 text-sm text-neutral-600">eBay/platform fees: <strong>{money(platformFees(item))}</strong></p>
                    {(item.ebayFeeMode || DEFAULT_EBAY_FEE_MODE) === "Business Estimate" && <p className="mt-2 text-xs font-medium text-neutral-500">Estimate only; reconcile with eBay report.</p>}
                  </div>}

                {proofExpanded && (
                  <div className="mt-3 rounded-2xl border border-neutral-200 bg-neutral-50 p-4">
                    <div className="grid gap-3 md:grid-cols-[0.7fr_1.3fr]">
                      <div>
                        <p className="text-xs font-semibold uppercase tracking-wide text-neutral-500">Proof details</p>
                        <p className="mt-2 text-sm">Type: <strong>{item.proofType || item.receiptType || "Eigenbeleg"}</strong></p>
                        <p className="mt-1 text-sm">Date: <strong>{item.proofDate || item.purchaseDate || "-"}</strong></p>
                        <p className="mt-1 text-sm">Amount: <strong>{money(item.proofAmount || item.purchasePrice)}</strong></p>
                        <p className="mt-1 text-sm">External proof: <strong>{item.proofStoredExternally || (item.proofFileName || item.proofFolderLocation ? "Yes" : "No")}</strong></p>
                        {item.proofFileName && <p className="mt-1 text-sm">File: <strong>{item.proofFileName}</strong></p>}
                        {item.proofFolderLocation && <p className="mt-1 text-sm break-all">Folder: <strong>{item.proofFolderLocation}</strong></p>}
                        {item.noReceiptReason && <p className="mt-2 text-sm text-neutral-600">No receipt reason: {item.noReceiptReason}</p>}
                        {item.proofImageDataUrl && (
                          <div className="mt-3">
                            <p className="text-xs font-semibold uppercase tracking-wide text-neutral-500">Legacy stored image</p>
                            <img src={item.proofImageDataUrl} alt={`${item.name} proof detail`} className="mt-2 max-h-56 rounded-2xl border border-neutral-200 object-contain" />
                          </div>
                        )}
                      </div>
                      <div>
                        <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
                          <p className="text-xs font-semibold uppercase tracking-wide text-neutral-500">Eigenbeleg draft</p>
                          <button type="button" onClick={() => copyEigenbeleg(item)} className="rounded-xl border border-neutral-300 px-3 py-2 text-sm font-semibold text-neutral-700 hover:bg-white">Copy Eigenbeleg</button>
                        </div>
                        <pre className="mt-2 max-h-64 overflow-auto whitespace-pre-wrap rounded-xl bg-white p-3 text-xs text-neutral-700">{eigenbelegText(item)}</pre>
                        {item.proofNotes && <p className="mt-3 text-sm text-neutral-600">{item.proofNotes}</p>}
                      </div>
                    </div>
                  </div>
                )}
              </article>
            );
          })}
        </section>
        </main>
      </div>
    </div>
  );
}
