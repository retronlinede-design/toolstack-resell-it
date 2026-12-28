// The existing status is a historical record, not proof of dispatch or payment.
export const workflowFields = {
  stock: {label:"Physical stock", options:{unknown:"Unverified", available:"In stock", reserved:"Reserved", out:"No longer held", personal:"Personal collection", returned:"Returned to stock"}},
  listing: {label:"Listing", options:{unknown:"Unverified", unlisted:"Unlisted", draft:"Draft", listed:"Active listing", ended:"Ended"}},
  order: {label:"Sale / order", options:{unknown:"Unverified", none:"No order", sold:"Sold", completed:"Completed", cancelled:"Cancelled", returned:"Returned"}},
  fulfilment: {label:"Delivery", options:{unknown:"Unverified", not_required:"Not required", awaiting_dispatch:"Awaiting dispatch", packed:"Packed", shipped:"Shipped", delivered:"Delivered", returned:"Returned"}},
  payment: {label:"Payment", options:{unknown:"Unverified", unpaid:"Unpaid", paid:"Buyer paid", payout_pending:"Payout pending", payout_received:"Payout received", partial_refund:"Partially refunded", refunded:"Refunded"}},
};
export const blankWorkflow = () => Object.fromEntries(Object.keys(workflowFields).map(key => [key,"unknown"]));
export function readWorkflow(item) {
  const values = blankWorkflow();
  const sources = {};
  const legacy = item?.status;
  // Only derive the listing/order label explicitly recorded, not real-world possession or completion of payment.
  if (legacy === "Draft") values.listing = "draft";
  if (legacy === "Listed") values.listing = "listed";
  if (["Sold","Complete","Returned"].includes(legacy)) values.order = {Sold:"sold",Complete:"completed",Returned:"returned"}[legacy];
  for (const key of Object.keys(values)) {
    if (values[key] !== "unknown") sources[key] = "Legacy status";
    if (Object.hasOwn(workflowFields[key].options, item?.stockWorkflow?.[key])) {
      values[key] = item.stockWorkflow[key];
      sources[key] = item.stockWorkflow[key] === "unknown" ? "Unverified" : "Recorded manually";
    }
    sources[key] ||= "Unverified";
  }
  const snapshot=item?.ebayListingSnapshot;if(snapshot?.listingId&&snapshot.listingId===item.ebayItemId&&values.listing===(snapshot.kind==="active"?"listed":"ended"))sources.listing="eBay report";
  return {values,sources};
}
export function normalizedWorkflowPatch(values) {
  return Object.fromEntries(Object.keys(workflowFields).filter(key=>Object.hasOwn(workflowFields[key].options,values?.[key])).map(key=>[key,values[key]]));
}
export function reportListingPriceCents(item){const x=item?.ebayListingSnapshot;return x?.kind==="active"&&x.listingId===item.ebayItemId&&Number.isSafeInteger(x.priceCents)&&x.priceCents>0?x.priceCents:null;}
export function workflowReviewReasons(item) {
  const {values:v,sources}=readWorkflow(item);
  const reasons=[];
  if (v.stock==="unknown") reasons.push("Physical stock unverified");
  if (item.stockIntakeVersion && String(item.purchasePrice ?? "").trim()==="") reasons.push("Purchase cost unknown");
  if (item.stockIntakeVersion && !item.purchaseDate) reasons.push("Acquisition date unknown");
  if (v.listing==="listed" && !(reportListingPriceCents(item)>0 || Number(item.chosenListingPrice)>0 || Number(item.expectedSalePrice)>0)) reasons.push("Asking price missing");
  if (["sold","completed","returned"].includes(v.order)) {
    if (!item.saleDate) reasons.push("Sale date missing");
    if (!(Number(item.finalSalePrice)>0 || Number(item.salePrice)>0)) reasons.push("Sale amount missing");
    if (v.payment==="unknown") reasons.push("Payment unverified");
    if (v.fulfilment==="unknown") reasons.push("Delivery unverified");
  }
  if (item.classification==="Unsure / Review Later" || (item.classification==="Private Sale / Personal Collection" && ["pre_registration","business"].includes(item.sellerClassification))) reasons.push("Classification needs review");
  if (Object.values(sources).includes("Legacy status")) reasons.push("Legacy status not confirmed");
  if (v.listing==="listed" && ["out","personal"].includes(v.stock)) reasons.push("Listed but stock unavailable");
  if (v.order==="completed" && ["unpaid","payout_pending"].includes(v.payment)) reasons.push("Completed order with payment outstanding");
  const legacy=item.status;
  if (item.stockWorkflow && ((["Draft","Listed"].includes(legacy) && ["sold","completed","returned"].includes(v.order)) || (["Sold","Complete","Returned"].includes(legacy) && v.order==="none") || (legacy==="Listed" && ["unlisted","ended","draft"].includes(v.listing) && !(v.listing==="ended"&&sources.listing==="eBay report")) || (legacy==="Draft" && v.listing==="listed"))) reasons.push("New workflow differs from legacy register");
  return reasons;
}
export const workflowQueues = [
  ["all","All records",()=>true],
  ["unlisted","Unlisted",(_,v)=>v.listing==="unlisted"],
  ["draft","Drafts",(_,v)=>v.listing==="draft"],
  ["listed","Active listings",(_,v)=>v.listing==="listed"],
  ["sold","Sold",(_,v)=>v.order==="sold"],
  ["dispatch","Awaiting dispatch",(_,v)=>["awaiting_dispatch","packed"].includes(v.fulfilment)],
  ["shipped","Shipped",(_,v)=>v.fulfilment==="shipped"],
  ["completed","Completed",(_,v)=>v.order==="completed"],
  ["returns","Returns",(_,v)=>v.order==="returned"||v.fulfilment==="returned"||["refunded","partial_refund"].includes(v.payment)],
  ["review","Needs review",item=>workflowReviewReasons(item).length>0]
];
export function filterWorkflowQueue(items, key) {
  const match=workflowQueues.find(q=>q[0]===key)?.[2] || workflowQueues[0][2];
  return items.filter(item=>match(item,readWorkflow(item).values));
}

