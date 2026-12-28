import { useState } from "react";

const fmt=c=>new Intl.NumberFormat("de-DE",{style:"currency",currency:"EUR"}).format(c/100);
const names={private:"Private",business:"Business",review:"Review / other",mixed:"Mixed"};
const card="min-w-0 rounded-xl border border-[#ddcdb5] bg-[#fffdf8] p-3 shadow-sm";
function Metric({label,value,detail}){return <div className={card}><p className="text-[10px] font-bold uppercase tracking-[.12em] text-[#81674f]">{label}</p><p className="mt-1 text-[22px] font-extrabold tabular-nums text-[#247e77]">{value}</p>{detail&&<p className="mt-1 text-xs text-[#71563e]">{detail}</p>}</div>}
function Line({label,value}){return <div className="flex justify-between gap-3 border-b border-[#e9dccb] py-2 text-sm"><span>{label}</span><strong className="whitespace-nowrap">{value}</strong></div>}
export function FinanceFoundation({summary,onOpenImport,onOpenExpenses,showDetails=true}){
  const [detail,setDetail]=useState("orders");
  const {report,rows,groups,expenseGroups}=summary;
  const hasOrders=report.orderCount>0, hasPayouts=report.payoutCount>0;
  const sourced=n=>hasOrders?fmt(n):"—";
  const remaining=report.missingFees+report.missingLabels+report.excludedOrders;
  return <section className="grid min-w-0 gap-3 text-[#33251a]">
    <div className="rounded-2xl border border-[#ddcdb5] bg-[#f7ecdb] p-4 shadow-sm">
      <p className="text-xs font-bold uppercase tracking-[.15em] text-[#a85327]">Record sources separated · {summary.period}</p>
      <h2 className="mt-2 text-xl font-bold">Finance position</h2>
      <p className="mt-1 text-sm text-[#71563e]">Report-backed sales, recorded item costs and payouts are separate. No final tax profit or available bank balance is inferred.</p>
      <div className="mt-4 grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <Metric label="Reported gross sales" value={sourced(report.grossCents)} detail={report.orderCount+" unique report orders"}/>
        <Metric label="Proceeds before stock costs" value={sourced(report.proceedsBeforeStockCents)} detail="Gross less recorded platform fees and labels; before refunds and other costs"/>
        <Metric label="Reported payouts" value={hasPayouts?fmt(report.payoutCents):"—"} detail={hasPayouts?report.payoutCount+" transfers in report; "+report.payoutMatchSummary.matchedCount+" matched":"No payout rows in this period"}/>
        <Metric label="Item margin, known costs only" value={rows.length?fmt(summary.knownItemMarginCents):"—"} detail={rows.length+" recorded sold items; incomplete amounts and evidence under review"}/>
      </div>
    </div>
    <div className="grid gap-3 lg:grid-cols-2">
      <div className={card}><h3 className="font-bold">eBay report breakdown</h3>
        <Line label="Item sales" value={sourced(report.itemCents)}/><Line label="Buyer shipping" value={sourced(report.buyerShippingCents)}/><Line label="Recorded platform fees" value={sourced(report.feeCents)}/><Line label="Recorded shipping labels" value={sourced(report.labelCostCents)}/>
        <Line label="Orders posted / not posted" value={report.postedCount+" / "+report.unpostedCount}/>
        <p className="mt-2 text-xs text-[#71563e]">{!hasOrders?"No native eBay order data for the selected period.":remaining?remaining+" missing or excluded report amounts/rows; proceeds are partial.":"Unique report order amounts cover the selected imported orders, not necessarily every sale."}</p>
        <button type="button" className="mt-3 rounded-lg bg-[#27817b] px-3 py-2 text-xs font-bold text-white" onClick={onOpenImport}>Review eBay reports</button>
      </div>
      <div className={card}><h3 className="font-bold">Cash movements (report dates)</h3><Line label="Reported payouts" value={hasPayouts?fmt(report.payoutCents):"—"}/><Line label="Matched bank credits (report dates)" value={fmt(report.payoutMatchSummary.matchedCents)}/><Line label="Reported eBay purchase debits" value={report.purchaseDebitCount?fmt(report.purchaseDebitCents):"—"}/><Line label="Reported refunds & disputes" value={report.refundCount+report.disputeCount?fmt(report.refundDebitCents+report.disputeDebitCents):"—"}/><Line label="Unknown transaction amounts" value={report.unknownTransactions}/>
        <p className="mt-2 text-xs text-[#71563e]">Purchase debits are not automatically stock expenses. Only explicitly reviewed bank matches count as matched credits. Refund and dispute events use their own report dates, not the original order month.</p>
        {report.overlap&&<p className="mt-2 rounded-lg bg-amber-100 p-2 text-xs">Overlapping report rows were counted conservatively; verify payout totals against original reports.</p>}
      </div>
    </div>
    <div className={card}><h3 className="font-bold">Recorded item margins and classification</h3><p className="mt-1 text-xs text-[#71563e]">Operational categories only, not a legal or tax determination. Conflicting, legacy, excluded and pre-registration entries remain in review.</p>
      <div className="mt-3 overflow-x-auto"><table className="w-full min-w-[420px] text-left text-sm"><thead><tr>{["Classification","Sold","Gross","Known stock cost","Known-cost margin","Incomplete"].map(h=><th className="border-b border-[#dccbb5] p-2 text-xs" key={h}>{h}</th>)}</tr></thead><tbody>{groups.map(g=><tr key={g.classification}>{[names[g.classification],g.count,fmt(g.grossCents),fmt(g.stockCents),fmt(g.marginCents),g.incomplete].map((v,i)=><td key={i} className="border-b border-[#e9dccb] p-2">{v}</td>)}</tr>)}</tbody></table></div>
      <Line label="Known acquisition cost of items sold" value={fmt(summary.knownStockCostCents)}/><Line label="Recorded acquisitions dated in period" value={fmt(summary.recordedAcquisitionSpendCents)}/>
      <div className="mt-3 rounded-xl border border-amber-200 bg-amber-50 p-3 text-sm"><strong>Review before relying on margin</strong><p>{summary.missingStockCost} missing stock costs · {summary.missingPackaging} missing packaging values · {summary.missingProof} without purchase proof reference · {summary.unresolvedClassification} classification reviews · {summary.missingCostDetails} incomplete cost details · {summary.undatedSales} undated sold records (all periods).</p><p className="mt-1 text-xs">Unknown costs are omitted, not assumed zero. Recorded zero values remain recorded; verify legacy values. No additional unlinked expenses are deducted from item margin.</p></div>
    </div>
    <div className={card}><h3 className="font-bold">Other expense records</h3><p className="mt-1 text-xs text-[#71563e]">Separate from item costs and imported charges. Mixed and review expenses are not assigned to a business return. No records does not establish zero spending.</p>
      <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-4 mt-2">{expenseGroups.map(g=><Metric key={g.classification} label={names[g.classification]} value={g.count?fmt(g.totalCents):"—"} detail={g.count+" records"}/>)}</div>
      {summary.expenseFlags>0&&<p className="rounded-lg bg-amber-50 p-2 mt-2 text-sm">{summary.expenseFlags} invalid or potentially duplicated expenses omitted pending review.</p>}
      <button type="button" className="mt-3 rounded-lg bg-[#a85327] px-3 py-2 text-xs font-bold text-white" onClick={onOpenExpenses}>Review expenses</button>
    </div>
    {showDetails&&<div className={card}><h3 className="font-bold">Source and data gaps</h3><p className="mt-1 text-xs text-[#71563e]">{report.sources.length?report.sources.map(s=>s.sourceFileName||s.id).join(" · "):"No native report imported."}</p><div className="mt-2 flex flex-wrap gap-2">{[["orders","Report orders"],["cash","Cash movement rows"],["items","Recorded sold items"],["expenses","Expense checks"]].map(([key,label])=><button type="button" key={key} aria-pressed={detail===key} className={"rounded-lg border px-3 py-2 text-xs font-semibold "+(detail===key?"bg-[#dceced] border-[#27817b]":"bg-white border-[#dccbb5]")} onClick={()=>setDetail(key)}>{label}</button>)}</div>
      <div className="mt-3 max-h-80 overflow-auto"><table className="w-full min-w-[400px] text-sm text-left"><thead><tr><th className="p-2">Record</th><th className="p-2">Amount</th><th className="p-2">Review</th></tr></thead><tbody>
      {(detail==="orders"?report.orders.map(r=>({key:r.key,label:r.title+" · "+r.date,amount:fmt(r.grossCents),review:!r.posted?"Not posted":r.needsReview?"Report review":"Posted"})):detail==="cash"?report.movementRows.map(r=>({key:r.key,label:r.type+" · "+r.date,amount:r.amountCents===null?"—":fmt(r.amountCents),review:r.amountCents===null?"Amount unknown":"Report movement; see Payout matching for bank review."})):detail==="items"?rows.map(r=>({key:r.id,label:r.name,amount:fmt(r.marginCents),review:[names[r.classification],...r.missing,...(r.missingProof?["Purchase proof reference missing"]:[])].join(" · ")})):summary.expenseRows.map(r=>({key:r.id,label:r.description,amount:r.amountCents===null?"—":fmt(r.amountCents),review:r.overlap||(!r.valid?"Invalid amount or currency":names[r.classification]||"Review")}))).map(r=><tr key={r.key}><td className="border-t border-[#e9dccb] p-2">{r.label}</td><td className="border-t border-[#e9dccb] p-2 whitespace-nowrap">{r.amount}</td><td className="border-t border-[#e9dccb] p-2 text-xs">{r.review}</td></tr>)}
      </tbody></table></div></div>}
  </section>
}
