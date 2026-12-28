import { stockWorkspace, stockQueue, salesWorkspace } from "./workspaceQueues.js";
import { buildFinanceFoundation, moneyCents } from "./financeFoundation.js";
import { LISTING_REPORT_KIND,listingOverview } from "./listingReconciliation.js";
import { localDate } from "./stockIntake.js";

const cents=v=>v===null||v===undefined?null:Math.round(v*100);
const dateSort=(a,b)=>String(b.date||"").localeCompare(String(a.date||""))||String(a.name||"").localeCompare(String(b.name||""));
export function buildDashboard({items=[],expenses=[],records=[],batches=[],purchaseTransactions=[],payoutReviews=[],now=new Date()}={}) {
  const month=localDate(now).slice(0,7),year=month.slice(0,4);
  const input={items,expenses,records,batches,purchaseTransactions,payoutReviews};
  const monthly=buildFinanceFoundation({...input,period:month}),annual=buildFinanceFoundation({...input,period:year});
  const stock=stockWorkspace(items),sales=salesWorkspace(items,records);
  const unsold=stockQueue(stock.rows,"unsold"),listed=stockQueue(stock.rows,"listed"),priced=listed.filter(r=>r.price>0);
  const stockCost=unsold.reduce((s,r)=>s+(cents(r.cost)??0),0);
  const askingValue=priced.reduce((s,r)=>s+cents(r.price),0);
  const recentPurchases=items.filter(i=>/^\d{4}-\d{2}-\d{2}$/.test(i.purchaseDate||"")&&i.purchaseDate<=localDate(now)).map(i=>({id:i.id,name:i.name||"Untitled item",date:i.purchaseDate,costCents:moneyCents(i.purchasePrice)})).sort(dateSort).slice(0,5);
  const recentSales=sales.native.filter(r=>/^\d{4}-\d{2}-\d{2}$/.test(r.date)&&r.date<=localDate(now)).sort(dateSort).slice(0,5).map(r=>({id:r.id,name:r.name,date:r.date,grossCents:r.gross,posted:r.posted&&Boolean(r.item),blocked:r.blocked}));
  const snapshot=batches.filter(b=>b.nativeKind===LISTING_REPORT_KIND).sort((a,b)=>String(b.observedAt).localeCompare(String(a.observedAt)))[0];
  const listingSnapshot=snapshot?{observedAt:snapshot.observedAt,...listingOverview(snapshot,items),missing:listingOverview(snapshot,items).missing.length}:null;
  return {month,year,monthly,annual,listingSnapshot,stock:{inventory:stock.counts.all,unsold:unsold.length,listed:listed.length,drafts:stock.counts.draft,unlisted:stock.counts.unlisted,ended:stock.counts.ended,collection:stock.counts.collection,priced:priced.length,missingPrices:stock.counts.missing_price,askingValueCents:askingValue,knownStockCostCents:stockCost,unknownStockCost:unsold.filter(r=>r.cost===null).length,unverifiedStock:stock.counts.verify_stock,review:stock.counts.review},sales:{orders:sales.counts.orders,posted:sales.counts.posted,unmatched:sales.counts.unmatched,legacy:sales.counts.legacy,dispatch:sales.counts.dispatch,returns:sales.counts.returns},recentPurchases,recentSales};
}
