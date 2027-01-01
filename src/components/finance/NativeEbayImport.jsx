import { useState } from "react";
import { parseGermanOrders,parseGermanPayments,makeNativeBatch,nativeOrderPatch,NATIVE_EBAY_KIND,previewLateLabels } from "../../nativeEbayImport.js";
const money=c=>c==null?"Unverified":new Intl.NumberFormat("de-DE",{style:"currency",currency:"EUR"}).format(c/100);
const box="rounded-xl border border-stone-200 bg-white p-3";
const action="rounded-xl bg-[#b7412e] px-4 py-2 text-sm font-semibold text-white disabled:opacity-40";
const evidenceLabels={status:"Legacy register status",saleDate:"Sale date",finalSalePrice:"Item sale price",salePrice:"Legacy sale price",shippingChargedToBuyer:"Buyer postage",actualShippingCost:"Shipping label",shippingCost:"Legacy shipping cost",promotedListingFee:"Advertising fees",otherPlatformFees:"Other fees",manualEbayFee:"Base fee",ebayFeeMode:"Fee mode",ebayFees:"Legacy fee",shippedDate:"Shipped date",ebayOrderId:"Order ID",ebayItemId:"Listing ID",ebayTransactionId:"Transaction ID",ebayPaidDate:"Paid date",stockWorkflow:"Recorded workflow"};
const value=v=>v==null||v===""?"Not recorded":typeof v==="object"?JSON.stringify(v):String(v);
async function readFile(file,parser){
  if(!file?.name?.toLowerCase().endsWith(".csv"))throw Error("Select an eBay CSV report.");
  if(file.size>15*1024*1024)throw Error("Report exceeds the local 15 MB safety limit; split the export by date.");
  const bytes=await file.arrayBuffer();const digest=await crypto.subtle.digest("SHA-256",bytes);
  const sha256=[...new Uint8Array(digest)].map(n=>n.toString(16).padStart(2,"0")).join("");
  return {source:{name:file.name,sha256},rows:parser(new TextDecoder("utf-8",{fatal:true}).decode(bytes))};
}
function Totals({summary}){
  return <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-4">
    {[["Orders",summary.orders],["Item sales",money(summary.itemCents)],["Buyer postage",money(summary.buyerShippingCents)],["Gross",money(summary.grossCents)],["Platform fees",money(summary.adFeeCents+summary.otherFeeCents+summary.baseFeeCents)],["Shipping labels",money(summary.labelCostCents)],["Before stock costs",money(summary.netBeforeStockCents)],["Blocked",summary.blocked]].map(([label,v])=><div key={label} className={box}><p className="text-xs font-semibold text-stone-500">{label}</p><p className="text-lg font-bold">{v}</p></div>)}
    <p className="sm:col-span-2 lg:col-span-4 text-xs text-stone-600">Payouts and purchase debits are not revenue or assumed business expenses. {summary.missingLabelCosts} orders without verified shipping-label costs; {summary.orphanCostRows} unmatched cost/event rows; {summary.extraPaymentSales} extra payment sales.</p>
  </div>;
}
export function NativeEbayImport({items,records,batches,onStage,onApprove,onLateLabels}){
  const [orders,setOrders]=useState(null),[payments,setPayments]=useState(null),[preview,setPreview]=useState(null),[error,setError]=useState(""),[busy,setBusy]=useState(false),[active,setActive]=useState(""),[overrides,setOverrides]=useState({}),[selections,setSelections]=useState({}),[message,setMessage]=useState("");
  const [late,setLate]=useState([]),[lateChecked,setLateChecked]=useState({});
  const nativeBatches=batches.filter(x=>x.nativeKind===NATIVE_EBAY_KIND),current=nativeBatches.find(x=>x.id===active)||nativeBatches[0];
  const currentRows=current?records.filter(x=>x.batchId===current.id&&x.nativeKind===NATIVE_EBAY_KIND):[];
  async function load(e,kind){
    const f=e.target.files?.[0];e.target.value="";if(!f)return;
    setError("");setMessage("");setPreview(null);setLate([]);setLateChecked({});setBusy(true);
    if(kind==="orders")setOrders(null);else setPayments(null);
    try{const parsed=await readFile(f,kind==="orders"?parseGermanOrders:parseGermanPayments);if(kind==="orders")setOrders(parsed);else setPayments(parsed);}catch(ex){setError(ex.message);}finally{setBusy(false);}
  }
  function prepare(){
    setError("");setMessage("");setPreview(null);
    try{setPreview(makeNativeBatch({orders:orders.rows,payments:payments.rows,sources:[orders.source,payments.source],items,existingRecords:records,existingBatches:batches}));}catch(e){setError(e.message);}
  }
  function stage(){
    if(!preview)return;setError("");
    try{const next=makeNativeBatch({orders:orders.rows,payments:payments.rows,sources:[orders.source,payments.source],items,existingRecords:records,existingBatches:batches});
      if(onStage(next)){setActive(next.batch.id);setPreview(null);setOrders(null);setPayments(null);setSelections({});setOverrides({});setMessage("Reports saved for review. No inventory records changed.");}else setError("Could not save reports; no inventory changes made.");
    }catch(e){setError(e.message);}
  }
  function choice(r){return Object.hasOwn(overrides,r.id)?overrides[r.id]:r.nativeOrder?.suggestedItemId||"";}
  function rowPlan(r){const selected=items.find(i=>i.id===choice(r));if(!selected)return null;try{const patch=nativeOrderPatch(r,selected);return {selected,patch,before:Object.fromEntries(Object.keys(patch).map(k=>[k,selected[k]??null]))};}catch{return null;}}
  function changeMatch(id,v){setOverrides(old=>({...old,[id]:v}));setSelections(old=>{const n={...old};delete n[id];return n;});setMessage("");}
  function mark(r,checked){const p=rowPlan(r);setSelections(old=>{const n={...old};if(!checked||!p)delete n[r.id];else n[r.id]={recordId:r.id,itemId:p.selected.id,expectedBefore:p.before};return n;});}
  function apply(){setError("");const chosen=Object.values(selections);if(!chosen.length)return;if(!window.confirm("Apply the "+chosen.length+" individually reviewed eBay sale records to this workspace? Existing non-sale item data and unmatched records remain unchanged."))return;
    try{if(onApprove(chosen)){setSelections({});setMessage(chosen.length+" sales applied. Original report references and before/after fields retained.");}else setError("Could not save approved changes.");}catch(e){setError(e.message);}}
  return <section className="rounded-2xl border border-[#ddcdb5] bg-[#fffdf8] p-4 shadow-sm">
    <p className="text-xs font-bold uppercase tracking-wider text-[#b7412e]">Native eBay reporting · Germany</p><h2 className="text-xl font-semibold">Import orders + payment transactions</h2>
    <p className="mt-1 text-sm text-stone-600">Download Alle Bestellungen and Transaktionsbericht for the same period. Original CSV files stay on your computer; only necessary order and accounting fields plus source fingerprints are stored.</p>
    <div className="mt-4 grid gap-3 sm:grid-cols-2">{[["orders","Orders CSV (Alle Bestellungen)",orders],["payments","Payment CSV (Transaktionsbericht)",payments]].map(([k,label,data])=><label key={k} className={box}><span className="text-sm font-bold">{label}</span><input aria-label={label} type="file" accept=".csv,text/csv" disabled={busy} onChange={e=>load(e,k)} className="mt-2 block w-full text-sm"/>{data&&<p className="mt-2 break-all text-xs text-green-800">{data.source.name} · {data.rows.length} valid rows</p>}</label>)}</div>
    <button type="button" className={action+" mt-3"} onClick={prepare} disabled={busy||!orders||!payments}>Preview eBay reconciliation</button>
    <div className="mt-3"><button className={action} disabled={busy||!payments} type="button" onClick={()=>{setError("");setMessage("");setLateChecked({});try{const next=previewLateLabels({payments:payments.rows,source:payments.source,records,items,batches});setLate(next);if(!next.length)setMessage("No eligible missing labels in this payment file.");}catch(e){setError(e.message);}}}>Review late shipping labels (payment CSV only)</button>{late.map(x=><label key={x.recordId} className={box+" mt-2 block"}><input type="checkbox" checked={!!lateChecked[x.recordId]} onChange={e=>setLateChecked(old=>({...old,[x.recordId]:e.target.checked}))}/> {x.title} · {x.orderId}: missing report label → {money(x.labelCents)}. Existing item charge must agree. </label>)}{late.length>0&&<button className={action} disabled={!late.some(x=>lateChecked[x.recordId])} onClick={()=>{try{if(!window.confirm("Apply only individually reviewed missing shipping labels? Original sale reports remain unchanged."))return;if(!onLateLabels({payments:payments.rows,source:payments.source,selections:late.filter(x=>lateChecked[x.recordId])}))throw Error("Save failed.");setLate([]);setLateChecked({});setMessage("Reviewed missing labels refreshed; no orders or expenses created.");}catch(e){setError(e.message);}}}>Apply reviewed shipping labels</button>}</div>
    {preview&&<div className="mt-4"><Totals summary={preview.batch.summary}/><p className="mt-3 text-sm">No inventory changes yet. Save the redacted report pair before reviewing individual matches.</p><button className={action+" mt-2"} type="button" onClick={stage}>Save reports for review</button></div>}
    {error&&<p role="alert" className="mt-3 rounded-xl bg-red-50 p-3 font-semibold text-red-800">{error}</p>}
    {message&&<p role="status" className="mt-3 rounded-xl bg-green-50 p-3 font-semibold text-green-800">{message}</p>}
    {current&&<div className="mt-5 border-t pt-4"><h3 className="text-lg font-bold">Saved report reconciliation</h3><select aria-label="Saved native report pair" value={current.id} onChange={e=>{setActive(e.target.value);setSelections({});setOverrides({});}} className="my-2 w-full rounded-lg border p-2 text-sm">{nativeBatches.map(x=><option key={x.id} value={x.id}>{x.sourceFileName}</option>)}</select><Totals summary={current.summary}/>
      <div className="sticky top-0 z-10 mt-4 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-orange-200 bg-orange-50 p-3"><span className="font-semibold">{currentRows.filter(x=>x.nativePosted).length} posted · {Object.keys(selections).length} selected · {currentRows.length} orders</span><button className={action} type="button" disabled={!Object.keys(selections).length} onClick={apply}>Apply reviewed selections</button></div>
      <div className="mt-3 space-y-3">{currentRows.map(r=>{const x=r.nativeOrder,p=rowPlan(r);if(!x)return null;
        return <article key={r.id} className={box}><div className="flex flex-wrap justify-between gap-2"><h4 className="font-semibold">{x.title}</h4><span className="rounded-full bg-stone-100 px-2 py-1 text-xs">{r.nativePosted?"Posted":x.problems.length?"Blocked":choice(r)?"Review suggested match":"Match needed"}</span></div>
          <p className="text-xs text-stone-500">{x.saleDate} · order {x.orderId} · item {x.listingId}</p><div className="mt-2 grid gap-1 text-sm grid-cols-2 sm:grid-cols-3 lg:grid-cols-5"><div>Item <b>{money(x.itemCents)}</b></div><div>Postage <b>{money(x.buyerShippingCents)}</b></div><div>Fees <b>{money(x.adFeeCents+x.otherFeeCents+(x.baseFeeCents||0))}</b></div><div>Label <b>{money(x.labelCostCents)}</b></div><div>Net <b>{money(x.grossCents-x.adFeeCents-x.otherFeeCents-(x.baseFeeCents||0)-(x.labelCostCents||0))}</b></div></div>
          {x.problems.length>0&&<p className="mt-2 text-sm font-semibold text-red-800">{x.problems.join(" · ")}</p>}
          {r.nativePosted?<p className="mt-2 text-sm text-green-800">Applied to {items.find(i=>i.id===r.postedItemId)?.name||r.postedItemId}; previous values retained in the audit.</p>:<><label className="mt-2 block text-sm font-semibold">Match inventory item<select aria-label={"Match "+x.sourceRef+" "+x.title} value={choice(r)} onChange={e=>changeMatch(r.id,e.target.value)} className="mt-1 block w-full rounded-lg border p-2 text-sm"><option value="">Unmatched / hold for review</option>{items.map(i=><option key={i.id} value={i.id}>{i.name} · {i.status}{i.listingTitle?" · "+i.listingTitle:""}</option>)}</select></label>
          {x.candidates?.length>0&&<p className="mt-1 text-xs text-stone-500">Suggested: {x.candidates.slice(0,3).map(c=>(items.find(i=>i.id===c.itemId)?.name||c.itemId)+" ("+c.reason+")").join(" / ")}</p>}
          {p&&<details className="mt-2 rounded-lg bg-stone-50 p-2"><summary className="cursor-pointer font-semibold text-sm">Review current → proposed fields</summary><dl className="mt-2 grid gap-1 text-xs">{Object.keys(p.patch).filter(k=>JSON.stringify(p.before[k])!==JSON.stringify(p.patch[k])).map(k=><div className="grid gap-1 sm:grid-cols-3 border-b py-1" key={k}><dt className="font-semibold">{evidenceLabels[k]||k}</dt><dd className="break-all">{value(p.before[k])}</dd><dd className="break-all font-semibold text-green-800">{value(p.patch[k])}</dd></div>)}</dl></details>}
          {p&&<label className="mt-2 flex items-center gap-2 text-sm font-semibold"><input type="checkbox" checked={Boolean(selections[r.id])} onChange={e=>mark(r,e.target.checked)}/>I reviewed this match and its sale changes</label>}
          {!p&&choice(r)&&<p className="text-xs text-amber-800">This selection is blocked. Review the item's existing sale reference or status.</p>}</>}</article>})}</div>
    </div>}
  </section>;
}
