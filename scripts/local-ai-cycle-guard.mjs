// Fixture-specific conservative allowlist. Not a general-purpose code sandbox.
const compact=s=>s.replace(/\s+/g,'').replace(/'/g,'"').replace(/;}/g,'}');
export function candidateIssues(c){
 if(!c||typeof c!=='object'||Array.isArray(c)||Object.keys(c).sort().join(',')!=='newFunction,replacementLine'||typeof c.newFunction!=='string'||typeof c.replacementLine!=='string')return ['INVALID_CANDIDATE'];
 const errors=[];
 if(compact(c.newFunction)!=='functionnotifyCustomer(order){return{...order,notification:{event:"order.accepted"}}}')errors.push('NOTIFY_RESULT_SHAPE_NOT_PRESERVED');
 if(compact(c.replacementLine).replace(/;$/,'')!=='returnnotifyCustomer(saveOrder(input))')errors.push('SAVE_ORDER_CALL_NOT_PRESERVED');
 return errors
}
