export function refundable(startsAt,now,host=false){const start=Date.parse(startsAt);return Number.isFinite(start)&&(host||start-now>=72*60*60*1000)}
// Validate structure and pixel bounds; private documents are never rendered inline.
export function validateImage(bytes,type){
 if(!(bytes instanceof Uint8Array)||bytes.length<32||bytes.length>5*1024*1024)return false;
 const view=new DataView(bytes.buffer,bytes.byteOffset,bytes.byteLength);
 const bounded=(w,h)=>w>0&&h>0&&w<=10000&&h<=10000&&w*h<=25000000;
 if(type==='image/png'){
  if(![137,80,78,71,13,10,26,10].every((x,i)=>bytes[i]===x))return false;
  let pos=8,header=false,data=false;
  while(pos+12<=bytes.length){
   const length=view.getUint32(pos),tag=String.fromCharCode(...bytes.slice(pos+4,pos+8));
   if(length>bytes.length-pos-12)return false;
   if(!header){if(tag!=='IHDR'||length!==13||!bounded(view.getUint32(pos+8),view.getUint32(pos+12)))return false;header=true;}
   else if(tag==='IHDR')return false;
   if(tag==='IDAT')data=true;
   pos+=length+12;
   if(tag==='IEND')return length===0&&data&&pos===bytes.length;
  }
  return false;
 }
 if(type==='image/jpeg'){
  if(bytes[0]!==255||bytes[1]!==216||bytes.at(-2)!==255||bytes.at(-1)!==217)return false;
  let pos=2,dimensions=false;
  while(pos+4<=bytes.length){
   if(bytes[pos++]!==255)return false;
   while(bytes[pos]===255)pos++;
   if(pos+3>bytes.length)return false;
   const marker=bytes[pos++];
   if(marker===218)return dimensions;
   const length=view.getUint16(pos);if(length<2||pos+length>bytes.length)return false;
   if([192,193,194].includes(marker)){if(length<8||!bounded(view.getUint16(pos+5),view.getUint16(pos+3)))return false;dimensions=true;}
   pos+=length;
  }
 }
 return false;
}
export async function verifyStripeSignature(raw,header,secret,now=Date.now()){
 if(!secret||typeof raw!=='string'||raw.length>1048576)return false;
 const parts=header.split(',').map(x=>x.split('='));
 const ts=parts.find(([k])=>k==='t')?.[1];
 if(!/^\d+$/.test(ts||'')||Math.abs(now/1000-Number(ts))>300)return false;
 const key=await crypto.subtle.importKey('raw',new TextEncoder().encode(secret),{name:'HMAC',hash:'SHA-256'},false,['sign']);
 const expected=new Uint8Array(await crypto.subtle.sign('HMAC',key,new TextEncoder().encode(ts+'.'+raw)));
 return parts.filter(([k,v])=>k==='v1'&&/^[0-9a-f]{64}$/.test(v)).some(([,v])=>{
  let diff=0;for(let i=0;i<expected.length;i++)diff|=expected[i]^parseInt(v.slice(i*2,i*2+2),16);return diff===0;
 });
}
