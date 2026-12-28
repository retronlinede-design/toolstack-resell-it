import { readWorkflow } from "./stockWorkflow.js";
import { generateListingDraft, listingCopyBlockReason, validListingPrice, isGermanListing } from "./ebayListingTemplate.js";

export const DRAFT_INFO = "#INFO;Version=0.0.2;Template= eBay-draft-listings-template_DE;;;;;;;";
export const DRAFT_HEADER = "Action(SiteID=Germany|Country=DE|Currency=EUR|Version=1193|CC=UTF-8);Custom label (SKU);Category ID;Title;UPC;Price;Quantity;Item photo URL;Condition ID;Description;Format";
const formula = value => /^[\s\uFEFF]*[=+\-@\t\r\n]/.test(String(value));
const cell = value => {
  const s = String(value ?? "");
  if (formula(s)) throw new Error("Unsafe spreadsheet cell");
  return /[;"\r\n]/.test(s) ? '"' + s.replaceAll('"','""') + '"' : s;
};
export function draftEligible(item) {
  const v=readWorkflow(item).values;
  return ["draft","unlisted"].includes(v.listing) &&
    ["available","unknown"].includes(v.stock) &&
    ["none","unknown"].includes(v.order) &&
    !["Listed","Sold","Complete","Returned","personal_collection"].includes(item.status) &&
    !item.ebayItemId && !item.ebayListingSnapshot?.listingId && !item.saleDate && !item.finalSalePrice && !item.salePrice;
}
export function draftCandidate(item, category="") {
  const draft=generateListingDraft(item);
  const title=draft.title.trim();
  const sku="RES-"+String(item.id ?? "");
  const rawPrice=String(item.chosenListingPrice ?? "").trim();
  const price=validListingPrice(rawPrice)?Number(rawPrice.replace(",",".")).toFixed(2):"";
  const warnings=[
    !draftEligible(item)&&"Not eligible: existing listing, sale, or unavailable stock.",
    !/^[A-Za-z0-9_-]{1,46}$/.test(String(item.id??""))&&"Missing or invalid stable stock ID.",
    !isGermanListing(item)&&"Select German in Listing Studio.",
    !String(item.productDescriptionText??"").trim()&&"Complete product details in Listing Studio.",
    !String(item.conditionGrade??"").trim()&&"Record the actual condition.",
    !draft.condition.trim()&&"Complete condition wording.",
    !title&&"Missing listing title.",
    Array.from(title).length>80&&"Title exceeds 80 characters.",
    !price&&"Set a positive asking price.",
    !/^[1-9]\d{0,11}$/.test(String(category).trim())&&"Enter a verified eBay category ID.",
    !draft.htmlDescription.trim()&&"Missing HTML description.",
    listingCopyBlockReason(item,"title"),
    listingCopyBlockReason(item,"html"),
    formula(title)&&"Unsafe title spreadsheet prefix.",
    formula(draft.htmlDescription)&&"Unsafe description spreadsheet prefix.",
    /<\s*(script|iframe|object|embed|form)\b|\bon\w+\s*=|javascript\s*:/i.test(draft.htmlDescription)&&"Unsafe active HTML; regenerate description.",
  ].filter(Boolean);
  return {id:item.id,title,sku,category:String(category).trim(),price,html:draft.htmlDescription,plain:draft.description,condition:draft.condition,warnings};
}
export function buildEbayDraftCsv(entries) {
  if (!entries.length) throw new Error("Select at least one draft.");
  const seen=new Set();
  const rows=entries.map(({item,category,confirmed})=>{
    if(!confirmed) throw new Error("Confirm physical stock, no existing eBay draft, and category before exporting.");
    const row=draftCandidate(item,category);
    if(row.warnings.length) throw new Error(row.warnings.join(" "));
    if(seen.has(row.sku)) throw new Error("Duplicate stock ID in export.");
    seen.add(row.sku);
    return ["Draft",row.sku,row.category,row.title,"",row.price,"1","","",row.html,"FixedPrice"].map(cell).join(";");
  });
  return [DRAFT_INFO,DRAFT_HEADER,...rows].join("\r\n")+"\r\n";
}
