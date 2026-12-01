import test from 'node:test';
import assert from 'node:assert/strict';
import { refundable,validateImage,verifyStripeSignature } from '../supabase/functions/leasewild-api/security.mjs';
test('72-hour refund boundary is inclusive and independent of local daylight saving',()=>{
 const start='2027-03-14T19:00:00Z',s=Date.parse(start);
 assert.equal(refundable(start,s-72*3600000),true);
 assert.equal(refundable(start,s-72*3600000+1),false);
 assert.equal(refundable(start,s-1,true),true);
 assert.equal(refundable('invalid',Date.now()),false);
});
test('document content and declared MIME type must match; uploads are bounded',()=>{
 const png=new Uint8Array(Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+a0L8AAAAASUVORK5CYII=','base64'));
 assert.equal(validateImage(png.slice(0,12),'image/png'),false);
 assert.equal(validateImage(new Uint8Array([...png,60,115,99,114,105,112,116,62]),'image/png'),false);
 assert.equal(validateImage(png,'image/png'),true);
 assert.equal(validateImage(png,'image/jpeg'),false);
 const malformedJpeg=new Uint8Array(40).fill(255);malformedJpeg[1]=216;malformedJpeg[39]=217;
 assert.equal(validateImage(malformedJpeg,'image/jpeg'),false);
 assert.equal(validateImage(new Uint8Array(6*1024*1024),'image/png'),false);
 assert.equal(validateImage(new TextEncoder().encode('<script>alert(1)</script>'),'image/png'),false);
});
test('webhook rejects missing keys, forged bodies, stale signatures and wrong secrets',async()=>{
 const secret='test-only-webhook-key',raw='{"id":"evt_synthetic_test"}',now=Date.now(),ts=Math.floor(now/1000);
 const key=await crypto.subtle.importKey('raw',new TextEncoder().encode(secret),{name:'HMAC',hash:'SHA-256'},false,['sign']);
 const signature=Buffer.from(await crypto.subtle.sign('HMAC',key,new TextEncoder().encode(ts+'.'+raw))).toString('hex');
 const header='t='+ts+',v1='+signature;
 assert.equal(await verifyStripeSignature(raw,header,secret,now),true);
 assert.equal(await verifyStripeSignature(raw+' ',header,secret,now),false);
 assert.equal(await verifyStripeSignature(raw,header,'wrong',now),false);
 assert.equal(await verifyStripeSignature(raw,header,secret,now+301000),false);
 assert.equal(await verifyStripeSignature(raw,'','',now),false);
});
