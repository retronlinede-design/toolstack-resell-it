import {useMemo,useState} from "react";
import {BarChart3,Euro,FileText,Wallet} from "lucide-react";
import {buildProfitReport,profitPeriods} from "../../profitReport.js";
import {localDate} from "../../stockIntake.js";

const fmt=c=>c===null||c===undefined?"Unknown":new Intl.NumberFormat("de-DE",{style:"currency",currency:"EUR"}).format((c===0?0:c)/100);
const box="min-w-0 rounded-2xl border border-[#ddcdb5] bg-[#fffdf8] p-4 shadow-sm";
const cap="text-[10px] font-bold uppercase tracking-[.13em] text-[#81674f]";
const btn="rounded-lg border border-[#ddcdb5] bg-white px-3 py-2 text-xs font-bold text-[#247e77] hover:bg-[#fffaf0]";
const names={private:"Private sale",business:"Business",review:"Review",mixed:"Mixed"};
const amount=(r,k)=>r.linkedCount?fmt(r[k]):"No linked sales";
function Metric({title,value,note,icon:Icon}){return <div className="min-w-0 rounded-xl border border-[#e4d7c5] bg-[#fffaf0] p-3"><div className="flex items-center justify-between gap-2"><p className={cap}>{title}</p><Icon size={16} className="shrink-0 text-[#9c7042]"/></div><p className="mt-1 text-[23px] font-extrabold tabular-nums text-[#3c2a20]">{value}</p><p className="mt-1 text-xs text-[#786553]">{note}</p></div>}
function Line({label,value,strong=false}){return <div className={"flex items-start justify-between gap-3 py-2 border-b border-[#e9dccb] "+(strong?"font-extrabold text-[#247e77]":"text-[#3c2a20]")}><dt className="text-sm">{label}</dt><dd className="text-sm font-bold tabular-nums text-right shrink-0">{value}</dd></div>}
function Tag({children,ok=false}){return <span className={"inline-flex rounded-full px-2 py-1 text-[11px] font-bold "+(ok?"bg-[#e2f0e9] text-[#246d65]":"bg-[#faeac9] text-[#765320]")}>{children}</span>}
function PanelHeader({number,title,sub,children}){return <div className="flex flex-wrap justify-between items-start gap-2 mb-3"><div><p className={cap}>{number}</p><h3 className="text-lg font-extrabold text-[#3c2a20]">{title}</h3><p className="mt-1 text-xs text-[#786553]">{sub}</p></div>{children}</div>}
export function ProfitReport({data,onClose,onFinance,onOpenItem}){
  const [basis,setBasis]=useState("year"),[year,setYear]=useState(localDate().slice(0,4)),[month,setMonth]=useState(localDate().slice(0,7)),[filter,setFilter]=useState("all"),[query,setQuery]=useState("");
  const period=basis==="year"?year:month;
  const years=useMemo(()=>profitPeriods(data),[data]);
  const r=useMemo(()=>buildProfitReport({...data,period}),[data,period]);
  const g=r.gapCounts,report=r.report;
  const visible=r.orders.filter(o=>(filter==="all"||(filter==="review"&&(!o.eligible||o.missing.length))||(filter==="linked"&&o.eligible))&&(!query.trim()||[o.title,o.orderId,o.transactionId].join(" ").toLowerCase().includes(query.trim().toLowerCase())));
  const observed=report.orderCount+report.excludedOrders;
  const coverage=observed?Math.round(r.linkedCount/observed*100):0;
  return <section className="grid gap-3 min-w-0 text-[#3c2a20]" data-testid="profit-report">
    <div className={box}>
      <PanelHeader number="FINANCE · EARNINGS" title="Profit Report" sub="Management view of reviewed sales, recorded costs and remaining gaps. Never a bank balance or tax return."><button type="button" className={btn} onClick={onClose}>Back to Finance</button></PanelHeader>
      <div className="flex flex-wrap items-end gap-3 rounded-xl border border-[#e4d7c5] bg-[#f7ede0] p-3">
        <div className="flex gap-1"><button type="button" aria-pressed={basis==="year"} className={basis==="year"?"rounded-lg bg-[#247e77] text-white px-3 py-2 text-xs font-bold":btn} onClick={()=>setBasis("year")}>Annual</button><button type="button" aria-pressed={basis==="month"} className={basis==="month"?"rounded-lg bg-[#247e77] text-white px-3 py-2 text-xs font-bold":btn} onClick={()=>setBasis("month")}>Monthly</button></div>
        {basis==="year"?<label className="grid gap-1 text-xs font-bold">Year<select value={year} onChange={e=>setYear(e.target.value)} className="rounded-lg border border-[#ddcdb5] bg-white px-3 py-2">{years.map(y=><option key={y}>{y}</option>)}</select></label>:<label className="grid gap-1 text-xs font-bold">Month<input type="month" value={month} onChange={e=>setMonth(e.target.value)} className="rounded-lg border border-[#ddcdb5] bg-white px-3 py-2"/></label>}
        <p className="ml-auto self-center text-xs text-[#786553]">{period} · Sale dates for margins, payment dates for expenses</p>
      </div>
      <div className="mt-3 grid grid-cols-2 gap-2 xl:grid-cols-4">
        <Metric title="Reported gross sales" value={report.orderCount?fmt(report.grossCents):"No orders"} note={report.orderCount+" imported orders"} icon={Euro}/>
        <Metric title="Linked sale proceeds" value={amount(r,"linkedProceedsCents")} note={r.linkedCount+" source-matched orders, after fees & labels"} icon={Wallet}/>
        <Metric title="Known-cost margin" value={r.knownMarginCents===null?"Not available":fmt(r.knownMarginCents)} note="Matched sales only; missing costs omitted" icon={BarChart3}/>
        <Metric title="After eligible expenses" value={r.afterExpensesCents===null?"Not available":fmt(r.afterExpensesCents)} note={r.expenses.length?"Provisional subtotal, not final profit":"No expense records; not final profit"} icon={FileText}/>
      </div>
      <div className="mt-3 rounded-xl border border-amber-200 bg-amber-50 p-3 text-sm"><div className="flex flex-wrap items-center justify-between gap-2"><strong>{r.hasGaps?"Incomplete — do not treat as final profit":"Recorded fields aligned — final profit not certified"}</strong><Tag>{r.linkedCount}/{observed} report orders linked ({coverage}%)</Tag></div><div className="my-2 h-2 rounded-full bg-[#decfb7] overflow-hidden"><div className="h-full bg-[#27817b]" style={{width:coverage+"%"}}/></div><p className="text-xs">The bar shows linked orders, not profit or tax readiness. Missing costs and unreviewed movements are not zero.</p></div>
    </div>
    <div className="grid gap-3 lg:grid-cols-2">
      <div className={box}><PanelHeader number="01 · Margins" title="How the subtotal is calculated" sub="Only uniquely posted and aligned report orders are included."/><dl>
        <Line label="Total report gross (all usable orders)" value={report.orderCount?fmt(report.grossCents):"No orders"}/>
        <Line label="Reported proceeds (all usable orders)" value={report.orderCount?fmt(report.proceedsBeforeStockCents):"No orders"}/>
        <Line label="Gross held outside linked margin" value={report.orderCount?fmt(report.grossCents-r.linkedGrossCents):"—"}/>
        <Line label="Linked order gross" value={amount(r,"linkedGrossCents")}/>
        <Line label="Less recorded platform fees" value={r.linkedCount?fmt(-r.linkedFeesCents):"—"}/>
        <Line label="Less recorded shipping labels" value={r.linkedCount?fmt(-r.linkedLabelsCents):"—"}/>
        <Line label="Linked proceeds" value={amount(r,"linkedProceedsCents")} strong/>
        <Line label={"Less known acquisition costs ("+g.missingStock+" unknown)"} value={r.linkedCount?fmt(-r.knownStockCents):"—"}/>
        <Line label={"Less known packaging costs ("+g.missingPackaging+" unknown)"} value={r.linkedCount?fmt(-r.knownPackagingCents):"—"}/>
        <Line label="Known-cost margin" value={r.knownMarginCents===null?"—":fmt(r.knownMarginCents)} strong/>
        <Line label="Less eligible standalone expenses" value={r.expenses.length?fmt(-r.eligibleExpenseCents):"No records"}/>
        <Line label="Provisional subtotal" value={r.afterExpensesCents===null?"—":fmt(r.afterExpensesCents)} strong/>
      </dl><p className="mt-3 text-xs text-[#786553]">Unknown components are omitted, not determined to be zero. Expenses are subtracted only when classified, referenced, independent and matched to a sale classification in this period. All other expenses remain visible for review.</p></div>
      <div className={box}><PanelHeader number="02 · Review" title="What is still missing" sub="Counts may overlap. Resolve these before relying on final earnings."/><div className="grid grid-cols-2 gap-2 mt-2">{[
        ["Excluded / unlinked orders",g.excludedOrders],["Missing acquisition cost",g.missingStock],["Missing packaging",g.missingPackaging],["Missing purchase reference",g.missingProof],["Classification reviews",g.classification],["Allocation conflicts",g.allocation],["Held expenses",g.heldExpenses],["Undated expenses (all time)",g.undatedExpenses],["Legacy dated sales",g.legacy],["Undated sold records (all time)",g.undated],["Unknown report movements",report.unknownTransactions]
      ].map(([label,count])=><div key={label} className="rounded-xl border border-[#e4d7c5] bg-white p-2"><p className="text-xs text-[#786553]">{label}</p><p className="text-xl font-extrabold">{count}</p></div>)}</div>
      <div className="mt-3 flex flex-wrap gap-2"><button type="button" className={btn} onClick={()=>onFinance("reconciliation")}>Review eBay reports</button><button type="button" className={btn} onClick={()=>onFinance("taxRecords")}>Review data gaps</button><button type="button" className={btn} onClick={()=>onFinance("expenses")}>Review expenses</button></div></div>
    </div>
    <div className={box}><PanelHeader number="03 · Classification" title="Private and business view" sub="Operational categories only. No legal classification or taxable profit determination."/>
      <div className="overflow-x-auto"><table className="w-full min-w-[510px] text-sm text-left"><thead><tr>{["Classification","Linked sales","Gross","Known-cost margin","Eligible expenses","Provisional subtotal"].map(t=><th key={t} className="text-xs p-2 border-b border-[#dccbb5]">{t}</th>)}</tr></thead><tbody>{r.groups.map(row=><tr key={row.classification}>{[names[row.classification],row.count,row.count?fmt(row.grossCents):"—",row.marginCents===null?"—":fmt(row.marginCents),fmt(row.expenseCents),row.afterExpensesCents===null?"—":fmt(row.afterExpensesCents)].map((v,i)=><td key={i} className="p-2 border-b border-[#e9dccb]">{v}</td>)}</tr>)}</tbody></table></div>
    </div>
    <div className={box}><PanelHeader number="04 · Order trace" title="Per-item profit breakdown" sub="Imported order amounts, the linked inventory item and the recorded missing components."/><div className="flex flex-wrap gap-2 mb-3"><input aria-label="Search order or item" value={query} onChange={e=>setQuery(e.target.value)} placeholder="Search title or order ID" className="min-w-0 flex-1 rounded-lg border border-[#ddcdb5] bg-white px-3 py-2 text-sm"/>{[["all","All orders"],["review","Needs review"],["linked","Linked orders"]].map(([key,title])=><button type="button" key={key} aria-pressed={filter===key} className={filter===key?"rounded-lg bg-[#247e77] text-white px-3 py-2 text-xs font-bold":btn} onClick={()=>setFilter(key)}>{title}</button>)}</div>
      <p className="text-xs text-[#786553] mb-2">{visible.length} of {r.orders.length} orders</p>
      <div className="max-h-[34rem] overflow-auto rounded-xl border border-[#e4d7c5]"><table className="w-full min-w-[780px] text-xs text-left"><thead className="bg-[#f5e9d2] sticky top-0"><tr>{["Sale / order","Gross","Fees","Labels","Acquisition","Packaging","Known margin","Review"].map(t=><th key={t} className="p-2">{t}</th>)}</tr></thead><tbody>{visible.map(o=><tr key={o.key} className="border-t border-[#e9dccb]"><td className="p-2 min-w-[180px]"><p className="font-bold">{o.title}</p><p className="text-[11px] text-[#786553]">{o.date} · {o.orderId}</p>{o.itemId&&<button type="button" className="text-[#247e77] font-bold mt-1" onClick={()=>onOpenItem(o.itemId)}>Open item</button>}</td>{[o.grossCents,o.feeIncomplete?null:o.feeCents,o.labelCostCents,o.stockCents,o.packagingCents,o.marginCents].map((v,i)=><td key={i} className="p-2 whitespace-nowrap tabular-nums">{v===null?"—":fmt(v)}</td>)}<td className="p-2 min-w-[150px]"><Tag ok={o.eligible&&!o.missing.length}>{!o.eligible?"Held":o.missing.length?"Incomplete":"Fields recorded"}</Tag><p className="mt-1 leading-4">{names[o.classification]}{[...o.problems,...o.missing].length?" · "+[...o.problems,...o.missing].join(" · "):""}</p></td></tr>)}</tbody></table>{!visible.length&&<p className="p-4 text-sm text-[#786553]">No orders match this period or filter.</p>}</div>
      {!!r.legacy.length&&<div className="mt-3 rounded-xl bg-amber-50 p-3 text-sm"><strong>Stock sales outside report-backed margin</strong>{r.legacy.map(i=><div key={i.id} className="flex justify-between gap-2 mt-1"><button type="button" onClick={()=>onOpenItem(i.id)} className="text-left text-[#247e77]">{i.name} · {i.date}</button><span>{fmt(i.amountCents)}</span></div>)}</div>}
    </div>
    <div className="grid gap-3 lg:grid-cols-2">
      <div className={box}><PanelHeader number="05 · Other costs" title="Expense review" sub="Separate costs, only eligible independent expenses deducted."/><p className="text-xs text-[#786553]">{r.expenses.length?r.expenses.length+" recorded expenses in this period":"No expense records. This does not establish zero spending."}</p>{r.expenses.map(e=><div key={e.id} className="mt-2 border border-[#e4d7c5] rounded-lg p-2"><div className="flex justify-between gap-2"><strong className="text-sm">{e.description}</strong><strong>{fmt(e.amountCents)}</strong></div><p className="text-xs">{e.date} · {e.category} · {names[e.classification]}</p><Tag ok={e.eligible}>{e.eligible?"Included":e.flags.join(" · ")}</Tag></div>)}</div>
      <div className={box}><PanelHeader number="06 · Cash & investment" title="Not profit" sub="Payouts, refunds and acquisition spending remain separate."/><dl><Line label="Reported eBay payouts" value={report.payoutCount?fmt(report.payoutCents):"No rows"}/><Line label="Matched bank credits" value={fmt(report.payoutMatchSummary.matchedCents)}/><Line label="Acquisitions recorded in period (item costs)" value={r.recordedAcquisitionCents===null?"No dated items":fmt(r.recordedAcquisitionCents)}/><Line label="Reported purchase debits (known amounts)" value={report.purchaseDebitCount?fmt(report.purchaseDebitCents):"No rows"}/><Line label="Reported refund / dispute movements" value={report.refundCount+report.disputeCount?fmt(report.refundDebitCents+report.disputeDebitCents):"No rows"}/></dl><p className="mt-2 text-xs text-[#786553]">Acquisition dates and eBay movement dates differ from sale dates. Do not add purchases to item stock costs. Refund/dispute-linked orders remain outside the margin pending review.</p><button type="button" className={btn+" mt-3"} onClick={()=>onFinance("payouts")}>Payout matching</button></div>
    </div>
  </section>;
}
