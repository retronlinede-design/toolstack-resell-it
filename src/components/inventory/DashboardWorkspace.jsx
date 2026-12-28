import { ArrowRight, Plus, ShoppingCart, Euro, ClipboardList } from "lucide-react";

const money=c=>c===null||c===undefined?"—":new Intl.NumberFormat("de-DE",{style:"currency",currency:"EUR"}).format(c/100);
const panel="min-w-0 overflow-hidden rounded-2xl border border-[#ddcdb5] bg-[#fffdf8] shadow-sm";
const label="text-[10px] font-bold uppercase tracking-[.12em] text-[#81674f]";
function Arrow(){return <ArrowRight size={14} aria-hidden="true" className="shrink-0"/>}
function Action({name,detail,onClick,icon:Icon,primary=false}){
  return <button type="button" onClick={onClick} title={detail} className={"inline-flex w-fit flex-none items-center gap-2 rounded-lg border px-3 py-2 text-left transition focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#27817b] "+(primary?"border-[#a5462a] bg-[#b74731] text-white":"border-[#ddcdb5] bg-[#fffaf0] text-[#39271c]")}>{Icon&&<Icon size={15} aria-hidden="true" className="shrink-0"/>}<span className="whitespace-nowrap text-xs font-bold">{name}</span></button>
}
function Metric({name,value,note,onClick,tone=""}){
  const inner=<><p className={label}>{name}</p><p className={"mt-1 text-[22px] font-extrabold leading-tight tabular-nums "+tone}>{value}</p><p className="mt-1 text-[11px] leading-4 text-[#786553]">{note}</p></>;
  const style="min-w-0 rounded-xl border border-[#e4d7c5] bg-[#fffaf0] p-3 text-left";
  return onClick?<button type="button" className={style+" hover:border-[#26817b] hover:bg-white focus-visible:outline-2 focus-visible:outline-[#26817b]"} onClick={onClick}>{inner}</button>:<div className={style}>{inner}</div>;
}
function SectionHead({step,title,detail,action,onAction}) {
  return <div className="flex flex-wrap items-end justify-between gap-2 pb-3"><div><p className={label}>{step}</p><h2 className="mt-1 text-lg font-bold text-[#3c2a20]">{title}</h2>{detail&&<p className="text-xs text-[#786553]">{detail}</p>}</div>{action&&<button type="button" onClick={onAction} className="inline-flex items-center gap-1 rounded-lg border border-[#c9b396] bg-white px-3 py-2 text-xs font-bold text-[#287971]">{action}<Arrow/></button>}</div>
}
function IncomePeriod({name,scope,onOpen,summary}){
  const r=summary.report;
  const has=r.orderCount>0,hasPayouts=r.payoutCount>0;
  const incomplete=r.missingFees+r.missingLabels+r.excludedOrders;
  return <div className="rounded-xl border border-[#ddcdb5] bg-white p-3"><div className="flex justify-between items-center gap-2"><p className="font-bold text-[#3b2b20]">{name}</p><span className="rounded-md bg-[#f1e4c9] px-2 py-1 text-[10px] font-bold text-[#745a32]">{scope}</span></div>
    <div className="mt-2 grid grid-cols-2 gap-2">
      <Metric name="Reported gross sales" value={has?money(r.grossCents):"—"} note={r.orderCount+" report orders"} onClick={onOpen} tone="text-[#267d79]"/>
      <Metric name="Proceeds before stock" value={has?money(r.proceedsBeforeStockCents):"—"} note={incomplete?"Partial source amounts":"After fees & labels; before other costs"} onClick={onOpen}/>
      <Metric name="Reported payouts" value={hasPayouts?money(r.payoutCents):"—"} note="Bank matching pending" onClick={onOpen}/>
      <Metric name="Recorded item margin" value={summary.rows.length?money(summary.knownItemMarginCents):"—"} note="Known costs only; not final profit" onClick={onOpen}/>
    </div>
    {incomplete>0&&<p className="mt-2 text-xs text-[#a5462a]">{incomplete} missing or excluded report values; review Finance.</p>}
  </div>
}
function Queue({name,count,detail,onClick,tone="neutral"}){
  return <button type="button" onClick={onClick} className="flex min-w-0 items-center gap-2 rounded-xl border border-[#e5d7c5] bg-white p-2.5 text-left hover:border-[#be9a75] hover:bg-[#fffaf0] focus-visible:outline-2 focus-visible:outline-[#27817b]"><span className={"flex h-9 min-w-9 shrink-0 items-center justify-center rounded-lg px-2 text-sm font-bold tabular-nums "+(tone==="rust"&&count?"bg-[#f4dcd4] text-[#9f3c29]":tone==="teal"?"bg-[#deeeea] text-[#246d65]":"bg-[#f5e9d2] text-[#725729]")}>{count}</span><span className="min-w-0 flex-1"><strong className="block text-xs text-[#3c2a20]">{name}</strong><small className="block text-[10px] leading-4 text-[#786553]">{detail}</small></span><Arrow/></button>
}
function Recent({title,entries,onOpen,sales=false}){
  return <div className="min-w-0 rounded-xl border border-[#e4d7c5] bg-white p-3"><h3 className="text-sm font-bold text-[#3b2b20]">{title}</h3>{entries.length?<div className="mt-2 divide-y divide-[#eee4d5]">{entries.map(r=><button type="button" key={r.id} onClick={()=>onOpen(r.id)} className="flex w-full items-center gap-2 py-2.5 text-left hover:bg-[#fffaf0]"><span className="min-w-0 flex-1"><span className="block truncate text-xs font-semibold text-[#3b2b20]" title={r.name}>{r.name}</span><small className="block text-[10px] text-[#786553]">{r.date}{sales?" · "+(r.blocked?"Review":r.posted?"Posted":"Not posted"):""}</small></span><strong className="whitespace-nowrap text-xs tabular-nums text-[#3b2b20]">{money(sales?r.grossCents:r.costCents)}</strong><Arrow/></button>)}</div>:<p className="mt-3 text-xs text-[#786553]">No dated records yet.</p>}</div>
}
export function DashboardWorkspace({model,onAdd,onGpt,onStock,onSales,onFinance,onPurchase,onOpenItem,onOpenSale,onListingReconciliation}){
  const s=model.stock,v=model.sales,a=model.annual;
  const stock=(key)=>()=>onStock(key);
  const sales=(key)=>()=>onSales(key);
  return <div className="grid min-w-0 gap-4" data-testid="dashboard-command-center">
    <section className="overflow-hidden rounded-2xl border border-[#5a3028] bg-[#42271f] text-[#fff7e6] shadow-md"><div className="h-1.5 bg-gradient-to-r from-[#b7412e] via-[#f0be45] to-[#1f9d99]"/>
      <div className="p-4 sm:p-5"><p className="text-[10px] font-bold uppercase tracking-[.2em] text-[#f0be45]">ResellIt · daily control</p><h2 className="mt-1 text-2xl font-extrabold">Your selling desk</h2><p className="mt-1 text-xs text-[#e2cdb7]">Track earnings, work the stock you have, and keep source records in order.</p>
        <div className="mt-4 flex flex-wrap items-center gap-2"><Action name="Add stock" detail="Start a new record" icon={Plus} primary onClick={onAdd}/><Action name="Import GPT item" detail="Prepare a listing" icon={ClipboardList} onClick={onGpt}/><Action name="Sales" detail="Orders and dispatch" icon={ShoppingCart} onClick={sales("orders")}/><Action name="Finance" detail="Annual review" icon={Euro} onClick={()=>onFinance("yearEnd")}/></div>
      </div>
    </section>
    <section className={panel+" p-4"}><SectionHead step="01 · Income" title="Sales performance" detail="Imported eBay report coverage, not bank balance or taxable profit." action="Open Finance" onAction={()=>onFinance("yearEnd")}/><div className="grid gap-3 lg:grid-cols-2"><IncomePeriod name="This month" scope={model.month} summary={model.monthly} onOpen={()=>onFinance("thisMonth")}/><IncomePeriod name="This year" scope={model.year} summary={a} onOpen={()=>onFinance("yearEnd")}/></div></section>
    <section className={panel+" p-4"}><SectionHead step="02 · Inventory" title="Stock to sell" detail={s.inventory+" inventory records in total · "+s.collection+" collection · physical possession not inferred"} action="Open Stock Control" onAction={stock("unsold")}/>
      <div className="grid grid-cols-2 gap-2 xl:grid-cols-4">
        <Metric name="Unsold records" value={s.unsold} note="Excludes recorded sold/returned and collection" onClick={stock("unsold")} tone="text-[#267d79]"/>
        <Metric name="Recorded active listings" value={s.listed} note={s.missingPrices+" missing recorded prices"} onClick={stock("listed")}/>
        <Metric name="Draft listings" value={s.drafts} note="Recorded draft status" onClick={stock("draft")}/>
        <Metric name="Ended listings" value={s.ended} note="Recorded ended listings; review before relisting" onClick={stock("ended")}/>
        <Metric name="Unlisted records" value={s.unlisted} note="Recorded as unlisted" onClick={stock("unlisted")}/>
        <Metric name="Known asking value" value={s.priced?money(s.askingValueCents):"—"} note={s.priced+" priced listings; latest eBay snapshot or recorded plan"} onClick={stock("listed")}/>
        <Metric name="Recorded stock cost" value={s.unsold?money(s.knownStockCostCents):"—"} note={s.unknownStockCost+" unknown costs; recorded total only"} onClick={stock("unsold")}/>
        <Metric name="Verify possession" value={s.unverifiedStock} note="Unsold stock without confirmation" tone="text-[#a5462a]" onClick={stock("verify_stock")}/>
      </div>
    </section>
    {model.listingSnapshot&&<section className={panel+" p-4"}><SectionHead step="eBay report snapshot" title="Actual marketplace listings" detail={"Observed "+new Date(model.listingSnapshot.observedAt).toLocaleString("de-DE")+" · last imported report, not a live feed."} action="Reconcile listings" onAction={onListingReconciliation}/><div className="grid grid-cols-2 gap-2 xl:grid-cols-4"><Metric name="Reported active" value={model.listingSnapshot.active} note="Original report row count"/><Metric name="Reported asking value" value={money(model.listingSnapshot.askingCents)} note="Supported fixed-price records"/><Metric name="Listings with watchers" value={model.listingSnapshot.withWatchers} note={model.listingSnapshot.watchers+" reported watchers"}/><Metric name="Applied observations" value={model.listingSnapshot.applied} note={model.listingSnapshot.missing+" local listed records without suggested match"}/></div></section>}
    <section className={panel+" p-4"}><SectionHead step="03 · Next actions" title="Work queue" detail="Start with orders and listing opportunities; review gaps before using financial totals."/>
      <div className="grid gap-2 sm:grid-cols-2 xl:grid-cols-3">
        <Queue name="Awaiting dispatch" count={v.dispatch} detail="Recorded dispatch duties" tone="rust" onClick={sales("dispatch")}/>
        <Queue name="Unmatched report orders" count={v.unmatched} detail="Review before posting" tone="rust" onClick={sales("unmatched")}/>
        <Queue name="Returns / refunds" count={v.returns} detail="Recorded return or refund states" tone="rust" onClick={sales("returns")}/>
        <Queue name="Draft listings" count={s.drafts} detail="Finish and review listing text" tone="teal" onClick={stock("draft")}/>
        <Queue name="Missing asking prices" count={s.missingPrices} detail="Active listings without a positive recorded price" tone="rust" onClick={stock("missing_price")}/>
        <Queue name="Unlisted stock" count={s.unlisted} detail="Start listing preparation" tone="teal" onClick={stock("unlisted")}/>
        <Queue name="Unverified stock" count={s.unverifiedStock} detail="Confirm possession and location" tone="rust" onClick={stock("verify_stock")}/>
        <Queue name="Legacy sales to review" count={v.legacy} detail="No linked report order" tone="rust" onClick={sales("legacy")}/>
        <Queue name="Classification review" count={a.unresolvedClassification} detail={model.year+" sold items; operational classification only"} tone="rust" onClick={()=>onFinance("yearEnd")}/>
        <Queue name="Missing purchase proof" count={a.missingProof} detail={model.year+" sold items without recorded proof references"} onClick={()=>onFinance("yearEnd")}/>
      </div>
    </section>
    <section className={panel+" p-4"}><SectionHead step="04 · Recent activity" title="Latest recorded activity" detail="Sale dates from reports; acquisitions from inventory records." action="Purchases & invoices" onAction={onPurchase}/><div className="grid gap-3 lg:grid-cols-2"><Recent title="Recent eBay orders · gross" entries={model.recentSales} sales onOpen={onOpenSale}/><Recent title="Recent acquisitions · cost" entries={model.recentPurchases} onOpen={onOpenItem}/></div></section>
  </div>
}
