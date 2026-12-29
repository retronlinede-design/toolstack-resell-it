import { WorkspaceBanner, BannerAction } from "../shared/WorkspaceBanner.jsx";
import { ArrowRight, ClipboardList, Download, Euro, FileText, Info, Package, ReceiptText, Search, ShoppingCart, Truck, Wrench } from "lucide-react";

const titleClass="text-[10px] font-bold uppercase tracking-[.13em] text-[#81674f]";
const panelClass="min-w-0 overflow-hidden rounded-2xl border border-[#ddcdb5] bg-[#fffdf8] shadow-sm";
function Tool({name,detail,icon:Icon,onClick,count,expanded,controls}) {
  return <button type="button" onClick={onClick} aria-expanded={expanded} aria-controls={controls} className={"flex min-w-0 w-full items-center gap-2.5 rounded-xl border p-2.5 text-left transition hover:border-[#27817b] hover:bg-[#fffaf0] focus-visible:outline-2 focus-visible:outline-[#27817b] "+(expanded?"border-[#27817b] bg-[#e6f0eb]":"border-[#e5d7c5] bg-white")}>
    <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-[#e4d7c5] bg-[#f5e9d2] text-[#70462b]">{Icon&&<Icon size={17} aria-hidden="true"/>}</span>
    <span className="min-w-0 flex-1"><strong className="block text-xs font-bold leading-4 text-[#3c2a20]">{name}</strong><small className="block text-[11px] leading-4 text-[#786553]">{detail}</small></span>
    {count!==undefined&&<span className={"shrink-0 rounded-md px-2 py-1 text-[11px] font-bold tabular-nums "+(count?"bg-[#f5e9d2] text-[#725729]":"bg-[#e2f0e9] text-[#246d65]")}>{count}</span>}
    <ArrowRight size={14} className="shrink-0 text-[#247e77]" aria-hidden="true"/>
  </button>;
}
function Group({number,title,detail,children,wide=false}) {
  return <section className={panelClass+" p-3.5 "+(wide?"lg:col-span-2":"")}><header className="mb-3"><p className={titleClass}>{number}</p><h3 className="mt-1 text-base font-extrabold text-[#3c2a20]">{title}</h3><p className="text-[11px] text-[#786553]">{detail}</p></header><div className={"grid min-w-0 gap-2 "+(wide?"sm:grid-cols-2":"")}>{children}</div></section>;
}
const roadmap = [
 ["PLANNED","Vintage product catalogue","Reusable model specifications and reference database."],
 ["PLANNED","Reports & templates","Additional reusable stock, listing, condition and self-receipt templates."],
];
export function Toolbox({dashboard,complianceSummary,activeToolPanel,onPanel,onStock,onSales,onFinance,onListingReconciliation,onGpt,onPurchase,onInfo,onExport,onImportBackup,backupMessage,batchCount}) {
 const s=dashboard.stock, v=dashboard.sales;
 const complianceCount=complianceSummary.incomplete+complianceSummary.needsEigenbeleg;
 return <div data-testid="reseller-toolbox" className="grid min-w-0 gap-3">
   <WorkspaceBanner section="tools" eyebrow="operations" title="Seller’s Toolbox" description="Work directly with your stock and report data. Shortcuts open the same records, not another database."><BannerAction primary icon={ClipboardList} onClick={()=>onStock("draft")}>Drafts ({s.drafts})</BannerAction><BannerAction icon={Download} onClick={()=>onFinance("reconciliation")}>Report batches ({batchCount})</BannerAction></WorkspaceBanner>
   <div className="grid min-w-0 items-start gap-3 lg:grid-cols-2">
     <Group number="01 · Sell" title="eBay & listing tools" detail="Prepare listings, compare marketplace records and reconcile sales.">
       <Tool name="AI-assisted Complete Intake" detail="Review one complete AI-prepared stock package." icon={Package} expanded={activeToolPanel==="complete_intake"} controls="tools-panel-complete-intake" onClick={()=>onPanel("complete_intake")}/>
       <Tool name="AI-assisted Existing Item Update" detail="Copy one item context, review exact changes, then save." icon={ClipboardList} expanded={activeToolPanel==="existing_item_update"} controls="tools-panel-existing-item-update" onClick={()=>onPanel("existing_item_update")}/>
       <Tool name="Research & Pricing" detail="Check estimated margin and compare sourced asking and sold prices." icon={Euro} expanded={activeToolPanel==="research_pricing"} controls="tools-panel-research-pricing" onClick={()=>onPanel("research_pricing")}/>
       <Tool name="Open Listing Queue" detail="Draft stock records and Listing Studio." icon={ClipboardList} count={s.drafts} onClick={()=>onStock("draft")}/>
       <Tool name="eBay Draft Exporter" detail="Download reviewed German eBay draft CSV." icon={Download} expanded={activeToolPanel==="draft_export"} controls="tools-panel-draft-export" onClick={()=>onPanel("draft_export")}/> <Tool name="Import GPT Item" detail="Review a listing package and create a draft record." icon={Package} onClick={onGpt}/>
       <Tool name="Reconcile eBay listings" detail="Match active and ended report rows to stock." icon={ShoppingCart} onClick={onListingReconciliation}/>
       <Tool name="Open eBay Import & Review" detail="Order/payment reports; count of unmatched orders." icon={Download} count={v.unmatched} onClick={()=>onFinance("reconciliation")}/>
       <Tool name="Orders & dispatch" detail="Review items awaiting shipment." icon={Truck} count={v.dispatch} onClick={()=>onSales("dispatch")}/>
     </Group>
     <Group number="02 · Review" title="Stock & data quality" detail="Review missing information without assuming the facts.">
       <Tool name="Stock & Inventory Report" detail="Read-only daily stock action queue, price differences and CSV report." icon={ClipboardList} expanded={activeToolPanel==="stock_inventory_report"} controls="tools-panel-stock-inventory-report" onClick={()=>onPanel("stock_inventory_report")}/>
       <Tool name="Stock records needing review" detail="Operational data gaps across non-collection records." icon={Search} count={s.review} onClick={()=>onStock("review")}/>
       <Tool name="Verify physical stock" detail="Confirm what you actually have in stock." icon={Package} count={s.unverifiedStock} onClick={()=>onStock("verify_stock")}/>
       <Tool name="Missing asking prices" detail="Recorded active listings without an asking price." icon={Euro} count={s.missingPrices} onClick={()=>onStock("missing_price")}/>
       <Tool name="Compliance Center" detail="Review records and evidence under the app's current rules, not legal status." icon={ReceiptText} count={complianceCount} expanded={activeToolPanel==="compliance_center"} controls="tools-panel-compliance-center" onClick={()=>onPanel("compliance_center")}/>
       <details className="rounded-xl border border-[#e5d7c5] bg-[#fffaf0] p-2.5"><summary className="cursor-pointer text-xs font-bold text-[#3c2a20]">Advanced diagnostics</summary><div className="mt-2"><Tool name="Canonical Field Audit" detail="Find conflicts in old and current record fields; read-only." icon={Wrench} expanded={activeToolPanel==="canonical_field_audit"} controls="tools-panel-canonical-field-audit" onClick={()=>onPanel("canonical_field_audit")}/></div></details>
     </Group>
     <Group number="03 · Records" title="Finance & reports" detail="Open the existing Finance workspaces; no duplicate reporting system.">
       <Tool name="Monthly closing" detail="Review current reporting month and source totals." icon={FileText} onClick={()=>onFinance("thisMonth")}/>
       <Tool name="Annual finance review" detail="Reported sales, proceeds and known item margins." icon={Euro} onClick={()=>onFinance("yearEnd")}/>
        <Tool name="Profit Report" detail="Review matched-sale margins, costs and missing records." icon={Euro} onClick={()=>onFinance("profit")}/>
       <Tool name="Private Seller Monitor" detail="Annual platform reporting indicators, source coverage and classification review." icon={ClipboardList} onClick={()=>onFinance("privateSeller")}/><Tool name="Tax Preparation Export" detail="Annual accountant review pack and downloadable schedules." icon={FileText} onClick={()=>onFinance("taxExport")}/>
       <Tool name="Financial data issues" detail="Records, proof and preparation gaps for review." icon={ReceiptText} onClick={()=>onFinance("taxRecords")}/>
       <Tool name="Purchases & invoices" detail="Review acquisition documents and allocations." icon={FileText} onClick={onPurchase}/>
       <Tool name="Expense manager" detail="Record and review actual expenses." icon={ReceiptText} onClick={()=>onFinance("expenses")}/>
     </Group>
     <Group number="04 · Support" title="Help & backup" detail="Keep the local working data safe and understand the workflow.">
       <Tool name="Export Backup" detail="Download the complete local JSON backup." icon={Download} onClick={onExport}/>
       <Tool name="Import Backup" detail="Restore a validated JSON backup. Review before replacing current records." icon={FileText} onClick={onImportBackup}/>
       {backupMessage&&<p role="status" className="rounded-lg border border-[#ddcdb5] bg-[#fffaf0] p-2.5 text-xs leading-5 text-[#3c2a20]">{backupMessage}</p>}
       <Tool name="Backup Instructions" detail="Read backup contents, safe storage and restore instructions." icon={Info} onClick={()=>onInfo("backup_instructions")}/>
       <Tool name="Help Guide" detail="Understand the current stock-to-sale workflow." icon={Info} onClick={()=>onInfo("help")}/>
       <Tool name="App Info" detail="Local browser storage and sync status." icon={Info} onClick={()=>onInfo("app_info")}/>
     </Group>
     <Group number="05 · Roadmap" title="In development" detail="Not yet available. Future tools will be added here when tested." wide>
       {roadmap.map(([state,name,detail])=><article key={name} className="flex min-w-0 items-start gap-2 rounded-xl border border-dashed border-[#d9cbb4] bg-[#f9f4e9] p-3"><span className={"mt-0.5 shrink-0 rounded-md px-2 py-1 text-[10px] font-bold "+(state==="NEXT"?"bg-[#f5e0ab] text-[#795a25]":"bg-[#e9e3d8] text-[#6e6254]")}>{state}</span><div className="min-w-0"><h4 className="text-xs font-bold text-[#3c2a20]">{name}</h4><p className="text-[11px] leading-4 text-[#786553]">{detail}</p></div></article>)}
     </Group>
   </div>
 </div>;
}
