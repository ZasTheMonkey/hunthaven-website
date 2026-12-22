(function(){
 'use strict';
 if(typeof supabase==='undefined'||typeof SUPABASE_URL==='undefined')return;
 const client=(window.LeaseWildGetClient||supabase.createClient)(SUPABASE_URL,SUPABASE_ANON_KEY);
 const endpoint=SUPABASE_URL+'/functions/v1/leasewild-api';
 const node=(tag,text)=>Object.assign(document.createElement(tag),{textContent:text||''});
 async function api(body,file){
  const {data:{session},error}=await client.auth.getSession();
  if(error||!session)throw Error('Sign in to your account before continuing.');
  const response=await fetch(endpoint,{method:'POST',headers:{apikey:SUPABASE_ANON_KEY,Authorization:'Bearer '+session.access_token,...(file?{}:{'Content-Type':'application/json'})},body:file||JSON.stringify(body)});
  const data=await response.json().catch(()=>({}));
  if(!response.ok)throw Error(data.error||'Request could not be completed.');return data;
 }
 function redirect(url){const target=new URL(url);if(target.protocol!=='https:'||!['checkout.stripe.com','connect.stripe.com','dashboard.stripe.com'].includes(target.hostname))throw Error('Unexpected payment destination');location.assign(target.href)}
 window.LeaseWildBooking={api,client,redirect};
 let inflight=false,lastFingerprint='',requestKey='';
 window.submitBookingStripe=async function(){
  if(inflight)return;
  const listing=typeof _currentListing!=='undefined'?_currentListing:null;
  const message=document.getElementById('bk-msg'),button=document.getElementById('bk-btn');
  if(!listing||!button||!message)return;
  const tell=text=>{message.style.display='block';message.textContent=text};
  try{
   const {data:{session}}=await client.auth.getSession();
   if(!session){tell('Sign in to your Hunter account, then return to choose your dates.');const link=node('a','Sign in');link.href='guest-portal.html';message.append(' ',link);return;}
   if(typeof _appliedCode!=='undefined'&&_appliedCode)throw Error('Remove the promo code before proceeding. Promo checkout is currently unavailable.');
   const protection=document.getElementById('bk-trip-protection');
   if(protection?.checked)throw Error('Trip protection is unavailable. Uncheck it before continuing.');
   let consent=document.getElementById('lw-booking-consent');
   if(!consent){
    const label=node('label');label.style.cssText='display:flex;gap:10px;align-items:flex-start;margin:14px 0;font-size:14px;line-height:1.5';
    consent=document.createElement('input');consent.type='checkbox';consent.id='lw-booking-consent';consent.style.cssText='width:20px;height:20px;flex:0 0 20px';
    const text=node('span','I agree to the booking terms and property rules. My card is authorized now and charged only after host approval within 24 hours. Guest cancellation is fully refundable at least 72 hours before the start; later guest cancellation has no automatic refund; the host may issue a refund. ');
    const link=node('a','Read terms and waiver');link.href='/terms.html';link.target='_blank';link.rel='noopener';text.append(link);label.append(consent,text);button.before(label);
   }
   if(!consent.checked){tell('Review the terms and select the agreement checkbox before continuing.');consent.focus();return;}
   const input={action:'create',kind:'land',listing_id:listing.id,check_in:document.getElementById('bk-checkin').value,check_out:document.getElementById('bk-checkout').value,guests:Number(document.getElementById('bk-guests').value),consent:true,consent_version:'2026-11-30'};
   const fingerprint=JSON.stringify(input);
   if(fingerprint!==lastFingerprint){requestKey=crypto.randomUUID();lastFingerprint=fingerprint;}
   inflight=true;button.disabled=true;button.textContent='Preparing secure authorization…';
   const result=await api({...input,request_key:requestKey});redirect(result.url);
  }catch(error){tell(error.message)}finally{inflight=false;button.disabled=false;button.textContent='Request booking →'}
 };
 window.submitPreReservation=window.submitBookingStripe;
 window.connectStripe=async()=>{try{if(!confirm('Is your host business based in the United States?'))return;redirect((await api({action:'connect',country:'US',portal:location.pathname.includes('outfitter')?'outfitter':'landowner'})).url)}catch(e){alert(e.message)}};
 function action(label,handler){const button=node('button',label);button.type='button';button.style.cssText='min-height:44px;padding:10px 14px;margin:6px 8px 6px 0;border:1px solid #28563b;border-radius:8px;background:white;color:#193d2b;font:inherit;cursor:pointer';button.onclick=async()=>{button.disabled=true;try{await handler()}catch(e){status.textContent=e.message}finally{button.disabled=false}};return button}
 const refundKeys=new Map();
 function refundKey(id,intent){const key='lw-refund-intent:'+id+':'+intent;if(!refundKeys.has(key)){let saved;try{saved=sessionStorage.getItem(key)}catch{}const value=/^[0-9a-f-]{36}$/i.test(saved||'')?saved:crypto.randomUUID();refundKeys.set(key,value);try{sessionStorage.setItem(key,value)}catch{}}return refundKeys.get(key)}
 function clearRefundKey(id,intent){const key='lw-refund-intent:'+id+':'+intent;refundKeys.delete(key);try{sessionStorage.removeItem(key)}catch{}}
 let root,status,generation=0;
 async function load(){
  const current=++generation;
  const dashboard=document.getElementById('dashboard');if(!dashboard)return;
  const {data:{session}}=await client.auth.getSession();
  if(!session){root?.remove();root=null;return;}
  if(!root){root=node('section');root.id='lw-secure-reservations';root.style.cssText='border:1px solid #b6c7b7;border-radius:16px;padding:20px;margin:20px 0;overflow-wrap:anywhere;background:#fff;color:#193d2b';dashboard.prepend(root)}
  root.replaceChildren(node('h2','Reservations & messages'));status=node('p','Loading secure reservations…');status.setAttribute('role','status');root.append(status);
  try{
   const records=await api({action:'list'});if(current!==generation)return;
   status.textContent=records.length?'Only reservations created through the secure booking service appear here.':'No secure reservations yet. Existing booking records remain in your original booking history.';
   root.append(action('Refresh reservations',load));
   if(/\/(landowner|outfitter)-portal(?:\.html)?$/.test(location.pathname)){
    const payout=node('p','Checking secure payout setup...');root.append(node('h3','Payout account'),payout);
    try{const state=await api({action:'connect_status'});payout.textContent=state.ready?'Payout setup is ready.':state.linked?'Complete your Stripe verification before accepting payments.':'Set up Stripe before accepting paid reservations.';root.append(action(state.linked?'Open secure Stripe setup':'Set up secure payouts',window.connectStripe));}catch{payout.textContent='Payout status is temporarily unavailable. Please retry.'}
   }

   for(const r of records){
    const card=node('article');card.style.cssText='padding:16px 0;border-top:1px solid #d7dfd7';
    card.append(node('h3',r.title),node('p',r.check_in+' to '+r.check_out+' · '+r.guests+' guest(s) · '+r.state.replaceAll('_',' ')),node('p','Total: $'+(r.total_cents/100).toFixed(2)+' · Refunded: $'+(r.refunded_cents/100).toFixed(2)));
    const host=r.host_id===session.user.id;
    if(host&&['authorized','capturing'].includes(r.state))card.append(action('Approve and capture payment',async()=>{if(!confirm('Approve this booking and capture $'+(r.total_cents/100).toFixed(2)+' for '+r.check_in+' through '+r.check_out+'?'))return;await api({action:'approve',id:r.id});await load()}));
    if(!['cancelled','declined','expired'].includes(r.state))card.append(action(host?'Decline / cancel reservation':'Preview cancellation',async()=>{
     const amount=host||Date.parse(r.starts_at)-Date.now()>=72*3600000?r.captured_cents-r.refunded_cents:0;
     const summary=node('p',r.captured_cents?'Expected refund: $'+(amount/100).toFixed(2)+'. The server verifies the policy when you confirm.':'This releases the uncaptured authorization. Your bank may take time to remove the hold.');
     card.append(summary,action('Confirm cancellation',async()=>{await api({action:'cancel',id:r.id,request_key:refundKey(r.id,'full')});await load()}));
    }));
    if(host&&['confirmed','cancelled'].includes(r.state)&&r.captured_cents>r.refunded_cents){
     const label=node('label','Partial refund amount in USD');const field=document.createElement('input');field.type='number';field.required=true;field.min='.01';field.step='.01';field.max=((r.captured_cents-r.refunded_cents)/100).toFixed(2);label.append(field);card.append(label,action('Issue partial refund',async()=>{if(!field.reportValidity())return;const amount=Math.round(Number(field.value)*100);if(!confirm('Refund $'+(amount/100).toFixed(2)+' for this booking?'))return;await api({action:'cancel',id:r.id,partial_amount_cents:amount,request_key:refundKey(r.id,'partial:'+amount)});clearRefundKey(r.id,'partial:'+amount);await load()}));
    }
    if(host&&r.state==='cancelled'&&r.captured_cents>r.refunded_cents)card.append(action('Refund remaining balance ($'+((r.captured_cents-r.refunded_cents)/100).toFixed(2)+')',async()=>{await api({action:'cancel',id:r.id,request_key:refundKey(r.id,'full')});await load()}));
    if(['authorized','confirmed'].includes(r.state))card.append(action('Open messages',async()=>{
     const thread=node('div');const messages=await api({action:'messages',id:r.id});
     for(const m of messages)thread.append(node('p',(m.sender_id===session.user.id?'You: ':'Participant: ')+m.body));
     const label=node('label','Message');const textarea=document.createElement('textarea');textarea.maxLength=2000;textarea.style.cssText='display:block;width:100%;min-height:80px';label.append(textarea);thread.append(label);
     let key=crypto.randomUUID();thread.append(action('Send message',async()=>{await api({action:'send',id:r.id,message:textarea.value,request_key:key});key=crypto.randomUUID();thread.append(node('p','You: '+textarea.value));textarea.value=''}));card.append(thread);
    }));
    if(['authorized','confirmed'].includes(r.state))card.append(action('Guest verification roster',async()=>{
     const roster=await api({action:'guest_roster',id:r.id});const panel=node('div');panel.append(node('p','Additional guests: '+roster.length+' of '+Math.max(0,r.guests-1)));
     for(const guest of roster)panel.append(node('p',(guest.is_minor?'Minor (guardian acknowledged)':guest.email||'Adult guest')+' - '+guest.verification_status));
     if(!host&&roster.length<r.guests-1){
      const label=node('label','Adult guest email');const email=document.createElement('input');email.type='email';email.maxLength=254;label.append(email);panel.append(label,action('Add adult guest',async()=>{await api({action:'guest_add',id:r.id,email:email.value,is_minor:false});panel.append(node('p','Guest added. Ask them to sign into the Hunter portal with that exact email to submit their private verification.'));email.value=''}));
      panel.append(action('Add minor under my guardianship',async()=>{if(!confirm('I am the responsible guardian and acknowledge responsibility for this minor during the booking.'))return;await api({action:'guest_add',id:r.id,is_minor:true,guardian_acknowledged:true});panel.append(node('p','Minor added. No identity image is collected for a minor.'))}));
     }
     card.append(panel);
    }));
    root.append(card);
   }
   const documents=node('details');documents.append(node('summary','Private identity verification'));
   const label=node('label','Identity image (PNG or JPEG, up to 5 MB)');const input=document.createElement('input');input.type='file';input.accept='image/png,image/jpeg';label.append(input);documents.append(label,node('p','Upload only your own document. Hosts and unrelated guests cannot view it; authorized verification staff can review it. For sandbox testing, use a clearly fictional image.'));
   documents.append(action('Submit for private review',async()=>{if(!input.files[0])throw Error('Choose an image first.');const form=new FormData();form.append('file',input.files[0]);const r=await api(null,form);documents.append(node('p','Submission status: '+r.status));input.value=''}));
   const ownDocs=await api({action:'identity_status'});for(const doc of ownDocs)documents.append(node('p','Document '+doc.id+' - '+doc.status));
   root.append(documents);
   const invites=await api({action:'guest_invites'});
   for(const invitation of invites){const panel=node('section');panel.append(node('h3','Additional guest verification'),node('p','Status: '+invitation.verification_status));const label=node('label','Your submitted document');const select=document.createElement('select');for(const doc of ownDocs){const option=node('option',doc.id+' - '+doc.status);option.value=doc.id;select.append(option)}label.append(select);panel.append(label,action('Submit my document for this invitation',async()=>{await api({action:'guest_submit',guest_id:invitation.id,document_id:select.value});await load()}));root.append(panel);}

  }catch(e){if(current===generation)status.textContent=e.message}
 }
 if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',load);else load();
 client.auth.onAuthStateChange(()=>setTimeout(load,0));
}());
