import { stockWorkspace, isUnsoldStockRow, recordedNumber } from "./workspaceQueues.js";
import { listingReadiness } from "./ebayListingTemplate.js";
import { reportListingPriceCents } from "./stockWorkflow.js";
const positive=v=>{const n=recordedNumber(v);return n>0?n:null;};
export function listingWorkbenchRow(row){
 const item=row.item, report=row.values.listing==="listed"?reportListingPriceCents(item):null;
 return {chosen:positive(item.chosenListingPrice),expected:positive(item.expectedSalePrice),minimum:positive(item.minimumAcceptPrice),reported:report===null?null:report/100,observedAt:report===null?null:item.ebayListingSnapshot?.observedAt||null,readiness:listingReadiness(item),listing:row.values.listing};
}
export function nextListingCandidate(items, orderedIds, currentId){
 const start=orderedIds.indexOf(currentId);if(start<0)return null;
 const eligible=new Map(stockWorkspace(items).rows.filter(isUnsoldStockRow).map(row=>[row.id,row.item]));
 const id=orderedIds.slice(start+1).find(id=>id!==currentId&&eligible.has(id));return eligible.get(id)||null;
}
