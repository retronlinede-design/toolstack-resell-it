// Business-only planning schedule verified against eBay.de on 2027-01-01.
// Never used to post actual fees, alter inventory, or calculate tax liability.
export const BUSINESS_FEE_DATE='2027-01-01';
export const BUSINESS_FEE_SOURCE='https://www.ebay.de/help/selling/fees-credits-invoices/business-selling-fees?id=4809';
export const FEE_VAT_SOURCE='https://www.ebay.de/help/selling/fees-credits-invoices/umsatzsteuer-auf-ebaygebhren-fr-verkufer-und-nutzer-aus-deutschland?id=4837';
export const AD_FEE_SOURCE='https://www.ebay.de/help/selling/listings/listing-tips/promoted-listings?id=4164';
export const BUSINESS_CATEGORIES=[
 {id:'devices',label:'Cameras / TV / audio / electronics devices',code:'625 / 293 / 58058',standard:7,used:5},
 {id:'accessories',label:'Electronics / camera accessories',code:'15200 / 56169',standard:12,used:5},
 {id:'stationery',label:'Office & stationery',code:'9815',standard:14,used:5},
 {id:'watches',label:'Wristwatches / pocket watches',code:'260325',standard:11,noShopLimit:990,shopLimit:400},
 {id:'watchParts',label:'Watch parts / broader watch category',code:'260324',standard:14,noShopLimit:990,shopLimit:400},
 {id:'jewelry',label:'General watches & jewelry (parent category)',code:'281',standard:16,noShopLimit:990,shopLimit:500},
 {id:'clothing',label:'Clothing & accessories (standard)',code:'11450',standard:12,noShopLimit:990,shopLimit:990},
 {id:'media',label:'Media / books / video games (standard)',code:'11232 / 267 / 1249',standard:12,noShopLimit:990,shopLimit:990}
];
export const SHOP_PLANS=[
 {id:'none',label:'No shop',monthly:0,free:0,additional:35},
 {id:'basis',label:'Basic Shop',monthly:3995,free:400,additional:10},
 {id:'top',label:'Top Shop',monthly:7995,free:2500,additional:5},
 {id:'premium',label:'Premium Shop',monthly:29995,free:Infinity,additional:0}
];
const cents=(v,label,optional=false)=>{
 const s=String(v??'').trim().replace(',','.');
 if(optional&&!s)return null;
 if(!/^\d+(?:\.\d{1,2})?$/.test(s)||Number(s)>1000000)throw Error(label+' must be a non-negative amount with up to 2 decimals.');
 return Math.round(Number(s)*100);
};
const int=(v,label,max)=>{const s=String(v??'').trim();if(!/^\d+$/.test(s)||Number(s)>max)throw Error(label+' must be a whole number from 0 to '+max+'.');return Number(s);};
const round=(num,den)=>Math.floor((num+den/2)/den);
const gross=net=>round(net*119,100);
export function commercialRate({category,condition,plan}){
 const c=BUSINESS_CATEGORIES.find(c=>c.id===category),p=SHOP_PLANS.find(p=>p.id===plan);
 if(!c||!p||!['standard','eligibleUsed'].includes(condition))throw Error('Select a supported category, condition and shop plan.');
 return {rate:condition==='eligibleUsed'&&c.used!==undefined?c.used:c.standard,threshold:c.noShopLimit===undefined?null:(plan==='none'?c.noShopLimit:c.shopLimit)*100,aboveRate:c.noShopLimit===undefined?null:3};
}
export function monthlyShopCosts(listingEvents) {
 const count=int(listingEvents,'Monthly fixed-price listing events',100000);
 return SHOP_PLANS.map(p=>{const net=p.monthly+Math.max(0,count-p.free)*p.additional;return {...p,net,gross:gross(net)};});
}
export function businessMargin(input){
 const sale=cents(input.sale,'Item price'),shipping=cents(input.shipping,'Buyer postage'),purchase=cents(input.purchase,'Purchase cost',true),label=cents(input.label,'Label cost',true),packaging=cents(input.packaging,'Packaging cost',true),other=cents(input.other,'Other per-order costs',true);
 if(sale<=0)throw Error('Item price must be greater than zero.');
 const ad=cents(input.adRate,'Advertising rate');
 if(ad>10000)throw Error('Advertising rate cannot exceed 100%.');
 const orderTotal=sale+shipping, r=commercialRate(input);
 const first=r.threshold===null?orderTotal:Math.min(orderTotal,r.threshold),excess=orderTotal-first;
 const variable=round(first*r.rate+excess*(r.aboveRate||0),100);
 const fixed=orderTotal>1000?45:35;
 const commissionNet=variable+fixed, adNet=round(orderTotal*ad,10000);
 const monthly=monthlyShopCosts(input.monthlyListings).find(p=>p.id===input.plan);
 const orders=int(input.monthlyOrders,'Expected monthly orders',100000);
 const monthlyAllocation=orders>0?round(monthly.gross,orders):null;
 const commissionGross=gross(commissionNet),adGross=gross(adNet);
 const subtotal=orderTotal-commissionGross-adGross-(purchase??0)-(label??0)-(packaging??0)-(other??0);
 const missing=[['Purchase cost',purchase],['Label cost',label],['Packaging cost',packaging],['Other per-order costs',other],['Monthly listing allocation',monthlyAllocation]].filter(([,v])=>v===null).map(([k])=>k);
 const remainder=subtotal-(monthlyAllocation??0);
 return {orderTotal,rate:r.rate,threshold:r.threshold,aboveRate:r.aboveRate,variable,fixed,commissionNet,commissionGross,adNet,adGross,feeVat:commissionGross+adGross-commissionNet-adNet,purchase,label,packaging,other,monthlyGross:monthly.gross,monthlyAllocation,remainder,withoutAds:remainder+adGross,marginPct:100*remainder/orderTotal,missing};
}
