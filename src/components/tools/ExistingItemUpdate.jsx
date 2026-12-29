import {useState} from "react";
import {eligibleForUpdate,itemUpdateContext,reviewExistingItemUpdate} from "../../existingItemUpdate.js";
const control="mt-1 w-full min-w-0 rounded-xl border border-[#ddcdb5] bg-white p-2 text-sm";
const primary="rounded-lg bg-[#247e77] px-4 py-2 text-sm font-bold text-white disabled:opacity-40";
const show=v=>Array.isArray(v)?v.map(r=>r.name+": "+r.value).join("\n")||"(none recorded)":String(v??"")||"(blank)";
export function ExistingItemUpdate({items,onApply,initialId=""}){
 const [id,setId]=useState(initialId),[raw,setRaw]=useState(""),[review,setReview]=useState(null),[confirmed,setConfirmed]=useState(false),[message,setMessage]=useState("");
 const candidates=items.filter(eligibleForUpdate).sort((a,b)=>String(a.name).localeCompare(String(b.name)));
 const item=candidates.find(i=>i.id===id);
 const context=item?JSON.stringify(itemUpdateContext(item),null,2):"";
 function reset(){setReview(null);setConfirmed(false);setMessage("");}
 return <div id="tools-panel-existing-item-update" className="min-w-0 w-full space-y-3">
 <h2 className="text-xl font-extrabold text-[#3c2a20]">AI-assisted Existing Item Update</h2>
 <p className="text-xs leading-5 text-stone-600">Correct one unsold draft or active record. Copy its current context, discuss the verified facts with your assistant, then paste the proposed changes. Nothing is written to eBay or published here.</p>
 <section className="rounded-xl border border-[#ddcdb5] bg-[#fffaf0] p-3 space-y-2">
 <label className="block text-xs font-bold">01 Choose the existing item<select value={id} onChange={e=>{setId(e.target.value);setRaw("");reset();}} className={control}><option value="">Select a record</option>{candidates.map(i=><option key={i.id} value={i.id}>{i.name} · {i.status} · {String(i.id).slice(-8)}</option>)}</select></label>
 {item&&<><p className="text-xs">Give the following context to your assistant. Keep the item ID, revision and currentValues unchanged; fill only changes with confirmed field values. Omit unknowns. An explicit blank clears a field. For item specifics provide the complete corrected name/value list. Purchase, classification, proof and sale records are protected.</p><button type="button" className={primary} onClick={async()=>{try{await navigator.clipboard.writeText(context);setMessage("Context copied.");}catch{setMessage("Clipboard unavailable. Select and copy the context below.");}}}>Copy item context</button><details className="text-xs"><summary className="cursor-pointer font-bold">View context JSON</summary><pre className="mt-2 max-h-52 overflow-auto whitespace-pre-wrap break-words bg-white rounded-lg p-2">{context}</pre></details></>}
 </section>
 <section className="rounded-xl border border-[#ddcdb5] p-3 space-y-2">
 <label className="block text-xs font-bold">02 Paste proposed update JSON<textarea rows={7} disabled={!item} value={raw} onChange={e=>{setRaw(e.target.value);reset();}} className={control+" font-mono"} placeholder="Paste resellit_existing_item_update JSON"/></label>
 <button type="button" disabled={!item||!raw.trim()} className={primary} onClick={()=>{reset();setReview(reviewExistingItemUpdate(raw,items,id));}}>Validate & Review</button>
 </section>
 {review&&!review.ok&&<div role="alert" className="rounded-xl bg-red-50 border border-red-200 p-3 text-xs text-red-900"><strong>Update blocked</strong><ul className="list-disc pl-4">{review.errors.map((e,i)=><li key={i}>{e}</li>)}</ul></div>}
 {review?.ok&&<section className="rounded-xl border border-[#bbd9d3] bg-[#f7fcfa] p-3 space-y-3">
 <h3 className="text-sm font-bold">03 Review {review.changes.length} changes · {review.name}</h3>
 <div className="grid gap-2">{review.changes.map(c=><article key={c.key} className="rounded-lg border border-[#ddcdb5] bg-white p-2"><h4 className="text-xs font-bold mb-1">{c.label}{c.derived?" (linked field)":""}</h4><div className="grid min-w-0 gap-2 sm:grid-cols-2"><div className="min-w-0 text-xs"><span className="font-bold text-stone-500">BEFORE</span><p className="whitespace-pre-wrap break-words">{show(c.before)}</p></div><div className="min-w-0 rounded bg-[#e6f0eb] p-1 text-xs"><span className="font-bold text-[#247e77]">AFTER</span><p className="whitespace-pre-wrap break-words">{show(c.after)}</p></div></div></article>)}</div>
 <p className="text-xs text-stone-600">All other item fields stay unchanged. Saved marketplace wording is not overwritten; review or regenerate it in Listing Studio before copying. The existing eBay report snapshot and live listing are not changed.</p>
 {review.requiresListingReview&&<p className="rounded-lg bg-amber-50 p-2 text-xs text-amber-900">Listing Studio needs a fresh review of saved output or condition wording.</p>}
 <label className="flex items-start gap-2 text-xs font-bold"><input type="checkbox" checked={confirmed} onChange={e=>setConfirmed(e.target.checked)}/>I confirmed these exact before/after changes for this existing item.</label>
 <button type="button" disabled={!confirmed} className={primary} onClick={()=>{const latest=reviewExistingItemUpdate(raw,items,id);if(!latest.ok){setReview(latest);setConfirmed(false);return;}const saved=onApply(raw,id,review.revision);if(saved){setRaw("");reset();setMessage("Reviewed changes saved to ResellIt. eBay unchanged.");}else{setConfirmed(false);setMessage("Not saved. Refresh the workspace or review again.");}}}>Apply reviewed changes</button>
 </section>}
 {message&&<p role="status" className="rounded-lg bg-[#fffaf0] p-2 text-xs font-bold">{message}</p>}
 </div>;
}
