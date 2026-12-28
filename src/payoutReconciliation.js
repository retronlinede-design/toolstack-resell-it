
import { NATIVE_EBAY_KIND } from "./nativeEbayImport.js";
import { parseIntakeMoney, localDate, validIntakeDate } from "./stockIntake.js";

const trim=v=>String(v??"").trim();
const fold=v=>trim(v).normalize("NFKC").toLowerCase().replace(/\s+/g," ");
const safeDate=(v,today=localDate())=>/^\d{4}-\d{2}-\d{2}$/.test(trim(v))&&validIntakeDate(trim(v),today);
const bankKey=r=>JSON.stringify([fold(r.accountAlias),fold(r.bankReference)]);
const signature=r=>JSON.stringify([r.type,r.sourceDate,r.currency,r.orderId??"",r.transactionId??"",r.listingId??"",r.netCents??null,r.grossCents??null]);
const cents=v=>{const p=parseIntakeMoney(v);return trim(v)&&p.ok?Math.round(Number(p.value)*100):null;};

export function payoutRows(batches=[], period="") {
  const groups=new Map();
  for(const batch of batches.filter(b=>b.nativeKind===NATIVE_EBAY_KIND)) {
    const perBatch=new Map();
    for(const row of batch.transactionRows||[]) {
      if(row.type!=="payout"||(period&&!trim(row.sourceDate).startsWith(period)))continue;
      const key=signature(row),entry=perBatch.get(key)||{row,count:0};
      entry.count++;perBatch.set(key,entry);
    }
    for(const [key,{row,count}] of perBatch) {
      const current=groups.get(key)||{key,date:row.sourceDate,currency:row.currency,amountCents:row.currency==="EUR"&&Number.isSafeInteger(row.netCents)?-row.netCents:null,count:0,sources:[]};
      current.count=Math.max(current.count,count);
      current.sources.push({id:batch.id,name:batch.sourceFileName||batch.id});
      groups.set(key,current);
    }
  }
  return [...groups.values()].map(row=>({...row,blocked:row.count!==1?"Repeated indistinguishable payout rows; review the original report.":row.sources.length!==1?"Overlapping payout sources; verify the unique transfer before matching.":!safeDate(row.date)||!(row.amountCents>0)?"Invalid or unsupported payout amount/date.":""})).sort((a,b)=>String(b.date).localeCompare(String(a.date))||a.key.localeCompare(b.key));
}
export function activePayoutMatches(reviews=[]) {
  const active=new Map();
  for(const event of reviews) {
    if(event.kind==="match")active.set(event.payoutKey,event);
    else if(event.kind==="reopen")active.delete(event.payoutKey);
  }
  return active;
}
export function assertPayoutReviews(reviews) {
  if(!Array.isArray(reviews))throw Error("Missing or invalid payoutReviews.");
  const ids=new Set(),active=new Map(),credits=new Set();
  for(const r of reviews) {
    if(!r||typeof r!=="object"||Array.isArray(r)||!trim(r.id)||!trim(r.payoutKey)||!trim(r.recordedAt)||!Number.isFinite(Date.parse(r.recordedAt))||ids.has(r.id))throw Error("Invalid or duplicate payout review event.");
    ids.add(r.id);
    if(r.kind==="match") {
      let sign;try{sign=JSON.parse(r.payoutKey);}catch{throw Error("Invalid payout source key.");}
      if(!Array.isArray(sign)||sign.length!==8||sign[0]!=="payout"||sign[2]!=="EUR"||!safeDate(sign[1])||!Number.isSafeInteger(r.amountCents)||r.amountCents<=0||r.amountCents!==-sign[6]||!safeDate(r.bankDate)||r.bankDate<sign[1]||!trim(r.accountAlias)||!trim(r.bankReference)||!trim(r.evidenceReference)||!trim(r.sourceBatchId)||active.has(r.payoutKey)||credits.has(bankKey(r)))throw Error("Invalid, duplicate or conflicting bank credit match.");
      active.set(r.payoutKey,r);credits.add(bankKey(r));
    } else if(r.kind==="reopen") {
      const old=active.get(r.payoutKey);
      if(!old||r.previousMatchId!==old.id||!trim(r.reason))throw Error("Invalid payout reopen event.");
      active.delete(r.payoutKey);credits.delete(bankKey(old));
    } else throw Error("Unknown payout review event.");
  }
  return reviews;
}
export function payoutStatus(batches=[], reviews=[], period="") {
  const active=activePayoutMatches(reviews);
  const rows=payoutRows(batches,period).map(row=>{
    const match=active.get(row.key);
    const valid=match&&!row.blocked&&match.amountCents===row.amountCents&&row.sources.some(s=>s.id===match.sourceBatchId);
    return {...row,match:match||null,status:valid?"matched":row.blocked||match?"review":"pending"};
  });
  const matched=rows.filter(r=>r.status==="matched"),known=rows.filter(r=>Number.isSafeInteger(r.amountCents)&&r.amountCents>0);
  const allKeys=new Set(payoutRows(batches).map(r=>r.key));
  return {rows,reportedCount:rows.reduce((n,r)=>n+r.count,0),reportedCents:known.reduce((n,r)=>n+r.amountCents*r.count,0),matchedCount:matched.length,matchedCents:matched.reduce((n,r)=>n+r.amountCents,0),pendingCount:rows.filter(r=>r.status!=="matched").reduce((n,r)=>n+r.count,0),reviewCount:rows.filter(r=>r.status==="review").length,orphanCount:[...active.keys()].filter(k=>!allKeys.has(k)).length};
}
export function recordPayoutMatch({batches,reviews=[],payoutKey,form,id,recordedAt=new Date().toISOString(),today=localDate()}) {
  assertPayoutReviews(reviews);
  const row=payoutStatus(batches,reviews).rows.find(r=>r.key===payoutKey);
  if(!row||row.status!=="pending")throw Error("Payout is unavailable or needs review; reopen an existing match first.");
  const amountCents=cents(form.amount),bankDate=trim(form.bankDate),accountAlias=trim(form.accountAlias),bankReference=trim(form.bankReference),evidenceReference=trim(form.evidenceReference);
  if(!safeDate(bankDate,today)||bankDate<row.date)throw Error("Enter a valid bank booking date on or after the payout date.");
  if(amountCents!==row.amountCents)throw Error("Bank credit does not match the reported payout exactly. Do not mark this transfer matched.");
  if(!accountAlias||!bankReference||!evidenceReference)throw Error("Enter an account alias, unique bank transaction reference and statement evidence reference.");
  if(!form.confirmed)throw Error("Confirm you reviewed the bank statement credit.");
  const next=[...reviews,{id,kind:"match",payoutKey,sourceBatchId:row.sources[0].id,bankDate,amountCents,accountAlias,bankReference,evidenceReference,recordedAt}];
  return assertPayoutReviews(next);
}
export function reopenPayoutMatch({reviews,payoutKey,reason,id,recordedAt=new Date().toISOString()}) {
  const match=activePayoutMatches(reviews).get(payoutKey);
  if(!match||!trim(reason))throw Error("Enter a reason for reopening the match.");
  return assertPayoutReviews([...reviews,{id,kind:"reopen",payoutKey,previousMatchId:match.id,reason:trim(reason),recordedAt}]);
}
