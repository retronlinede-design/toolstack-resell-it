// Presentation only; retain original lifecycle and verification labels.
export function statusTone(value){
 const key=String(value??"").trim().toLowerCase().replace(/_/g," ");
 if(["listed","active listing","active listings","shipped","delivered"].includes(key))return "teal";
 if(["draft","drafts","needs info","awaiting dispatch","packed","payout pending","review","needs review","pending","unpaid"].includes(key))return "gold";
 if(["sold","buyer paid","paid","posted"].includes(key))return "orange";
 if(["complete","completed","marked complete","ready","payout received","no flagged gaps"].includes(key))return "green";
 if(["returned","refunded","partially refunded","blocked","missing required fields","no report match"].includes(key))return "rust";
 return "neutral";
}
export const statusPresentation=value=>"retro-status retro-status--"+statusTone(value);
