import {useState} from "react";
import { Download, ExternalLink, ClipboardList } from "lucide-react";
import {draftEligible,draftCandidate,buildEbayDraftCsv} from "../../ebayDraftExport.js";

export function EbayDraftExporter({items,onQueue}) {
 const [selected,setSelected]=useState({});
 const [exported,setExported]=useState({});
 const [message,setMessage]=useState("");
 const candidates=items.filter(draftEligible);
 const rows=candidates.map(item=>{const entry={category:item.ebayCategoryId||"",...(selected[item.id]||{})};return {item,entry,row:draftCandidate(item,entry.category)};});
 const chosen=rows.filter(({entry})=>entry.confirmed);
 const ready=chosen.length>0&&chosen.every(({row})=>!row.warnings.length&&!exported[row.id]);
 const edit=(id,change)=>{setSelected(prev=>({...prev,[id]:{...prev[id],...change}}));setMessage("");};
 function download(){
   try {
     const csv=buildEbayDraftCsv(chosen.map(({item,entry})=>({item,...entry})));
     const url=URL.createObjectURL(new Blob([csv],{type:"text/csv;charset=utf-8"}));
     const a=document.createElement("a");a.href=url;a.download="resellit-ebay-DE-drafts-"+new Date().toISOString().replace(/[:.]/g,"-")+".csv";a.click();setTimeout(()=>URL.revokeObjectURL(url),1500);
     setExported(prev=>({...prev,...Object.fromEntries(chosen.map(({item})=>[item.id,true]))}));
     setSelected(prev=>Object.fromEntries(Object.entries(prev).map(([id,value])=>[id,{...value,confirmed:false}])));setMessage("CSV downloaded for "+chosen.length+" item(s). Nothing has been uploaded or published. Check eBay drafts before exporting the same items again.");
   } catch(e){setMessage(e.message);}
 }
 return <div id="tools-panel-draft-export" className="min-w-0 grid gap-3">
   <h2 className="text-xl font-extrabold text-[#3c2a20]">eBay Draft Exporter</h2>
   <p className="text-xs text-stone-600">Prepare German eBay drafts in one CSV from your reviewed ResellIt records. No marketplace connection, no automatic publication, no stock status change.</p>
   <div className="rounded-xl border border-[#ddcdb5] bg-[#fffaf0] p-3 text-xs leading-5"><strong>1. Review & select</strong> each item below. Confirm the category ID from eBay and that the item is in stock and has no existing draft or listing.<br/><strong>2. Download CSV</strong> and import through eBay Seller Hub Reports.<br/><strong>3. Complete drafts on eBay</strong> with photos, condition, item specifics, delivery and minimum offer. Check every draft before publishing. The same SKU helps identify duplicate imports; it does not prevent eBay creating a duplicate.</div>
   <div className="flex flex-wrap gap-2"><a href="https://www.ebay.de/sh/reports/uploads" target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 rounded-lg border px-3 py-1.5 text-xs font-semibold text-[#247e77]"><ExternalLink size={14}/> eBay Reports</a><a href="https://www.ebay.de/sh/lst/drafts" target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 rounded-lg border px-3 py-1.5 text-xs font-semibold text-[#247e77]"><ExternalLink size={14}/> Check existing eBay drafts</a><button type="button" onClick={onQueue} className="inline-flex items-center gap-1 rounded-lg border px-3 py-1.5 text-xs font-semibold"><ClipboardList size={14}/> Listing Queue</button></div>
   {!rows.length&&<p className="rounded-xl border p-4 text-sm text-stone-600">No eligible unlisted or draft stock records. Complete intake first.</p>}
   {rows.map(({item,entry,row})=><article key={item.id} className="min-w-0 rounded-xl border border-[#ddcdb5] bg-[#fffdf8] p-3 grid gap-2">
      <div className="flex flex-wrap justify-between gap-2"><div><h3 className="font-bold text-sm">{item.name}</h3><p className="text-xs text-stone-600">{row.title} · {row.sku}</p></div><strong className="text-[#247e77]">{row.price?"€"+row.price:"Price missing"}</strong></div>
      <label className="grid gap-1 text-xs font-semibold max-w-56">Verified eBay category ID<input inputMode="numeric" value={entry.category||""} disabled={!!exported[row.id]} onChange={e=>edit(item.id,{category:e.target.value,confirmed:false})} className="rounded-lg border border-stone-300 px-2 py-1.5 font-normal" placeholder="Numeric category ID"/></label>
      <details className="text-xs"><summary className="cursor-pointer font-semibold">Review exported description and condition</summary><p className="mt-2 whitespace-pre-wrap break-words">{row.condition}</p><p className="mt-2 whitespace-pre-wrap break-words max-h-56 overflow-auto rounded-lg bg-stone-100 p-2">{row.plain}</p><details className="mt-2"><summary>Actual CSV HTML</summary><pre className="whitespace-pre-wrap break-words max-h-48 overflow-auto">{row.html}</pre></details></details>
      {row.warnings.length>0&&<ul className="text-xs text-amber-900 list-disc pl-4">{row.warnings.map((w,i)=><li key={i}>{w}</li>)}</ul>}
      {exported[row.id]?<p className="text-xs font-semibold text-[#247e77]">Exported in this view. Check eBay before exporting again.</p>:<label className="flex items-start gap-2 text-xs font-semibold"><input type="checkbox" checked={!!entry.confirmed} disabled={!!row.warnings.length} onChange={e=>edit(item.id,{confirmed:e.target.checked})}/><span>I reviewed the copy and category, physically have the item, and checked that no eBay draft or listing exists.</span></label>}
   </article>)}
   <div className="flex flex-wrap items-center gap-3"><button type="button" disabled={!ready} onClick={download} className="inline-flex items-center gap-2 rounded-xl bg-[#247e77] px-4 py-2 text-sm font-bold text-white disabled:opacity-40"><Download size={16}/> Download {chosen.length||""} draft CSV</button><span className="text-xs text-stone-600">{chosen.length} selected / {rows.length} eligible</span></div>
   {message&&<p role="status" className="rounded-xl bg-[#e6f0eb] p-3 text-sm text-[#246d65]">{message}</p>}
 </div>
}
