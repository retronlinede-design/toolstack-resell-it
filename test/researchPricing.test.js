import test from "node:test";
import assert from "node:assert/strict";
import {newPricingScenario,calculatePricingScenario,summarizeComparables,comparableSourceKey} from "../src/researchPricing.js";
const base={asking:"10",minimum:"8",cost:"5",buyerShipping:"5",shippingCost:"6,19",packaging:"0,50",feeRate:"0",fixedFees:"0",target:"5",minutes:"15"};
test("Agfa-style scenario distinguishes gross receipts and postage shortfall",()=>{
 const r=calculatePricingScenario(base);assert.equal(r.ready,true);assert.equal(r.asking.net,331);assert.equal(r.minimum.net,131);assert.equal(r.breakEven,669);assert.equal(r.targetPrice,1169);assert.equal(r.maxAcquisition,331);assert.equal(r.asking.hourly,1324);
});
test("no invented zeros or invalid numbers; minimum must not exceed ask",()=>{
 for(const patch of [{cost:""},{shippingCost:""},{feeRate:""},{minimum:"11"},{feeRate:"101"},{cost:"-5"},{asking:"0"},{minutes:"0"},{fixedFees:"999999999"}]) assert.equal(calculatePricingScenario({...base,...patch}).ready,false);
});
test("percentage and fixed fees applied to gross; break-even exact cents",()=>{
 const r=calculatePricingScenario({...base,feeRate:"10",fixedFees:"0,30"});assert.equal(r.asking.variableFee,150);assert.equal(r.asking.net,151);assert.equal(r.breakEven,832);assert.equal(calculatePricingScenario({...base,feeRate:"100"}).breakEven,null);
});
test("prefill only known planned fields, not unknown costs or previous sale",()=>{
 const r=newPricingScenario({purchasePrice:"5",chosenListingPrice:"20",minimumAcceptPrice:"15",plannedShippingCharge:"5",actualShippingCost:"6",shippingChargedToBuyer:"7",finalSalePrice:"30"});
 assert.equal(r.cost,"5");assert.equal(r.asking,"20");assert.equal(r.minimum,"15");assert.equal(r.buyerShipping,"5");assert.equal(r.shippingCost,"");assert.equal(r.feeRate,"");
});
test("source-backed sold and asking comparisons separate; exclude unknown, duplicate, incomparable",()=>{
 const row={kind:"asking",price:"10",shipping:"5",date:"2026-12-28",condition:"Used",match:"yes",url:"https://www.ebay.de/itm/123456789012"};
 const result=summarizeComparables([row,{...row,url:"https://www.ebay.de/itm/title/123456789012?x=1"},{...row,kind:"sold",price:"18",shipping:"",url:"https://www.ebay.de/itm/123456789013"},{...row,kind:"unknown",url:"https://www.ebay.de/itm/123456789014"},{...row,match:"no",url:"https://www.ebay.de/itm/123456789015"}],"2026-12-28");
 assert.equal(result.asking.item.count,1);assert.equal(result.asking.delivered.median,1500);assert.equal(result.sold.item.median,1800);assert.equal(result.sold.delivered.count,0);assert.equal(result.review.length,3);assert.equal(comparableSourceKey("javascript:alert(1)"),"");
});

