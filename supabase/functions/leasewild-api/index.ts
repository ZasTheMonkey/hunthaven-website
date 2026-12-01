import { createClient } from 'npm:@supabase/supabase-js@2.49.8';
import { refundable, validateImage, verifyStripeSignature } from './security.mjs';

const PROJECTS: Record<string,{origin:string;live:boolean}> = {
 teohfzegpoxzimfsmviy:{origin:'https://leasewild.com',live:true},
 kbkdfpmlyggfijkyjxoi:{origin:'https://leasewild-sandbox.pages.dev',live:false}
};
const url=Deno.env.get('SUPABASE_URL')||'';
const project=new URL(url).hostname.split('.')[0];
const env=PROJECTS[project];
const allowedOrigins=new Set([env?.origin,...(!env?.live?['https://leasewild-release-qa.pages.dev']:[])]);
const service=Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')||'';
const workerSecret=Deno.env.get('LW_WORKER_TOKEN')||'';
const stripeKey=Deno.env.get('STRIPE_SECRET_KEY')||'';
const db=createClient(url,service,{auth:{persistSession:false,autoRefreshToken:false}});
const uuid=(s:unknown)=>typeof s==='string'&&/^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(s);
async function readBytes(req:Request,limit:number){
 must(Number(req.headers.get('content-length')||0)<=limit,'Request is too large',413);
 const reader=req.body?.getReader();if(!reader)return new Uint8Array();
 const chunks:Uint8Array[]=[];let size=0;
 try{while(true){const item=await reader.read();if(item.done)break;size+=item.value.length;if(size>limit){await reader.cancel();throw new Failure(413,'Request is too large')}chunks.push(item.value)}}finally{reader.releaseLock()}
 const bytes=new Uint8Array(size);let offset=0;for(const chunk of chunks){bytes.set(chunk,offset);offset+=chunk.length}return bytes;
}
async function readJson(req:Request){
 const raw=new TextDecoder().decode(await readBytes(req,16384));let value;
 try{value=JSON.parse(raw)}catch{throw new Failure(400,'Invalid JSON request')}
 must(value&&typeof value==='object'&&!Array.isArray(value),'Invalid JSON request',400);return value;
}
class Failure extends Error { constructor(public status:number,message:string){super(message)} }
function must(value:unknown,message:string,status=409):asserts value {if(!value)throw new Failure(status,message)}
function result(data:unknown,status=200){return new Response(JSON.stringify(data),{status,headers:{
 'Content-Type':'application/json','Cache-Control':'no-store','Access-Control-Allow-Origin':env?.origin||'null',
 'Access-Control-Allow-Headers':'authorization,apikey,content-type','Access-Control-Allow-Methods':'POST,OPTIONS',
 'Vary':'Origin','X-Content-Type-Options':'nosniff'}})}
function checked<T extends {error?:any;data?:unknown}>(r:T):any {if(r.error){console.error('Database operation rejected',r.error.code,r.error.message);throw new Failure(['23P01','23505','22023'].includes(r.error.code)?409:503,'The reservation service could not save this operation. Retry using the same request.');}return r.data}
class StripeClient {
 async call(path:string,method='GET',data:Record<string,any>={},key?:string):Promise<any>{
  must(env&&stripeKey.startsWith(env.live?'sk_live_':'sk_test_'),'Payment environment is not configured',503);
  const headers:Record<string,string>={Authorization:'Bearer '+stripeKey,'Stripe-Version':'2026-11-18.endive'};
  if(key)headers['Idempotency-Key']=key;
  let target='https://api.stripe.com'+path,body;
  if(path.startsWith('/v2/')){
   if(method!=='GET'){headers['Content-Type']='application/json';body=JSON.stringify(data)}
   else {const q=new URLSearchParams();for(const [k,v] of Object.entries(data))Array.isArray(v)?v.forEach((x,i)=>q.append(k+'['+i+']',String(x))):q.set(k,String(v));if(q.size)target+='?'+q;}
  }else{
   const form=new URLSearchParams();
   function add(prefix:string,v:any){if(v===undefined||v===null)return;if(Array.isArray(v))v.forEach((x,i)=>add(prefix+'['+i+']',x));else if(typeof v==='object')Object.entries(v).forEach(([k,x])=>add(prefix+'['+k+']',x));else form.set(prefix,String(v))}
   for(const [k,v] of Object.entries(data))add(k,v);
   if(method==='GET'){if(form.size)target+='?'+form}else{headers['Content-Type']='application/x-www-form-urlencoded';body=form}
  }
  const response=await fetch(target,{method,headers,body,signal:AbortSignal.timeout(20000)});
  const out=await response.json();
  if(!response.ok){console.error('Stripe request rejected',out.error?.type,out.error?.code,out.error?.param);throw new Failure(502,'Stripe could not complete the request. Retry the same operation or contact support.');}
  if(typeof out.livemode==='boolean')must(out.livemode===env.live,'Payment mode mismatch',503);
  return out;
 }
}
const stripe=new StripeClient();
async function config(){const c=checked(await db.rpc('lw_service_config'));must(c,'Release configuration missing',503);return c}
async function platform(c:any){const account=await stripe.call('/v1/account');must(account.id===c.stripe_account_id,'Stripe account is not verified for this environment',503)}
async function accountReady(id:string,legacy=false){
 if(legacy){
  // Stripe supports retaining established v1 accounts during staged migration.
  // This flag is service-owned and cannot be supplied by the booking browser.
  const old=await stripe.call('/v1/accounts/'+encodeURIComponent(id));
  must(['standard','express','custom'].includes(old.type)&&old.capabilities?.transfers==='active'&&old.payouts_enabled,'Legacy host must finish Stripe onboarding');return;
 }
 const account=await stripe.call('/v2/core/accounts/'+encodeURIComponent(id),'GET',{'include':['configuration.recipient','defaults']});
 must(account.configuration?.recipient?.capabilities?.stripe_balance?.stripe_transfers?.status==='active','Host must finish Stripe onboarding before accepting payments');
}
async function authenticate(req:Request){const token=(req.headers.get('authorization')||'').replace(/^Bearer /i,'');
 const {data,error}=await db.auth.getUser(token);must(!error&&data.user?.email_confirmed_at,'Please sign in with a verified account',401);return data.user!;}
async function admin(id:string){return !!checked(await db.from('lw_admins').select('user_id').eq('user_id',id).maybeSingle())}
async function reservation(id:unknown,user:any){must(uuid(id),'Invalid reservation',400);
 const r=checked(await db.from('lw_reservations').select('*').eq('id',id).maybeSingle());
 must(r&&(r.host_id===user.id||r.guest_id===user.id),'Reservation not found',404);return r;}
async function queue(r:any,type:string,recipient:string,key:string){checked(await db.rpc('lw_queue_email',{p_reservation:r.id,p_recipient:recipient,p_event:type,p_key:key}))}
async function audit(r:any,user:any,action:string,details={}){checked(await db.from('lw_audit_log').insert({reservation_id:r?.id,actor_id:user?.id,action,details}))}
async function create(body:any,user:any,origin:string){
 const c=await config();must(c.enabled,'Secure booking is temporarily unavailable',503);await platform(c);
 must(uuid(body.listing_id)&&uuid(body.request_key)&&['land','outfitter'].includes(body.kind),'Invalid booking request',400);
 must(body.consent===true&&body.consent_version==='2026-11-30','Please review and accept the current booking terms',400);
 const columns=body.kind==='land'?'id,owner_id,status':'id,user_id,status';
 const l=checked(await db.from(body.kind==='land'?'listings':'outfitter_listings').select(columns).eq('id',body.listing_id).maybeSingle());
 must(l&&l.status==='active','Listing unavailable');const host=body.kind==='land'?l.owner_id:l.user_id;
 must(host&&host!==user.id,'A verified host is required');
 const acct=checked(await db.rpc('lw_service_account',{p_user:host}));
 must(acct&&acct.livemode===env.live,'Host must connect Stripe first');await accountReady(acct.account_id,acct.legacy);
 const code=body.kind==='land'?c.land_tax_code:c.outfitter_tax_code;
 if(c.tax_mode==='stripe'){
  must(c.tax_verified&&typeof code==='string'&&/^txcd_\d+$/.test(code),'Tax configuration must be verified before checkout',503);
  const [tax,regs]=await Promise.all([stripe.call('/v1/tax/settings'),stripe.call('/v1/tax/registrations','GET',{status:'active',limit:100})]);
  must(tax.status==='active'&&regs.data.some((x:any)=>x.country==='US'&&x.country_options?.us?.state==='FL'),'Florida tax collection configuration needs review',503);
 }else must(!env.live&&c.tax_mode==='test_zero','Unverified production tax configuration',503);
 const reserved=checked(await db.rpc('lw_reserve',{p_guest:user.id,p_email:user.email,p_kind:body.kind,p_listing:body.listing_id,
  p_check_in:body.check_in,p_check_out:body.check_out,p_guests:body.guests,p_key:body.request_key,
  p_destination:acct.account_id,p_livemode:env.live,p_consent:body.consent_version}));
 const r=Array.isArray(reserved)?reserved[0]:reserved;
 must(r?.id,'Reservation could not be verified',503);
 r.destination_legacy=!!acct.legacy;
 checked(await db.from('lw_reservations').update({destination_legacy:r.destination_legacy}).eq('id',r.id).eq('state','checkout_pending'));
 must(r.state==='checkout_pending','This reservation has already moved beyond checkout');
 if(r.stripe_session_id){const existing=await stripe.call('/v1/checkout/sessions/'+r.stripe_session_id);must(existing.status==='open','Checkout is no longer open');return {id:r.id,url:existing.url}}
 const session=await stripe.call('/v1/checkout/sessions','POST',{
  mode:'payment',customer_email:user.email,client_reference_id:r.id,expires_at:Math.floor(new Date(r.checkout_expires_at).getTime()/1000),
  success_url:origin+'/guest-portal.html?reservation='+r.id,cancel_url:origin+'/guest-portal.html?reservation='+r.id,
  automatic_tax:{enabled:c.tax_mode==='stripe',...(c.tax_mode==='stripe'?{liability:{type:'self'}}:{})},
  line_items:[{quantity:1,price_data:{currency:'usd',unit_amount:r.subtotal_cents,tax_behavior:'exclusive',product_data:{name:r.title,...(code?{tax_code:code}:{})}}}],
  payment_intent_data:{capture_method:'manual',transfer_data:{destination:r.destination_account},metadata:{lw_reservation_id:r.id,environment:project}},
  metadata:{lw_reservation_id:r.id,environment:project},consent_collection:{terms_of_service:'required'},
  custom_text:{terms_of_service_acceptance:{message:'I agree to the LeaseWild booking terms at '+env.origin+'/terms.html. My card is authorized now and charged only if the host accepts within 24 hours.'}}
 },'lw-checkout-'+r.id);
 must(session.livemode===env.live&&session.client_reference_id===r.id,'Checkout verification failed',503);
 checked(await db.from('lw_reservations').update({stripe_session_id:session.id}).eq('id',r.id).eq('state','checkout_pending'));
 return {id:r.id,url:session.url};
}
async function claim(r:any,kind:string,amount:number,allowed:string[],user:any){
 if(r.operation_key){must(r.operation_kind===kind&&r.operation_amount===amount,'Another reservation operation requires reconciliation');return r;}
 const state=kind==='capture'?'capturing':kind==='refund'?'refunding':'releasing';
 const data=checked(await db.from('lw_reservations').update({state,operation_key:crypto.randomUUID(),operation_kind:kind,operation_amount:amount,operation_previous_state:r.state,operation_actor:user.id})
  .eq('id',r.id).is('operation_key',null).in('state',allowed).select('*').maybeSingle());
 must(data,'Reservation changed; refresh and retry');await audit(data,user,kind+'_claimed',{amount});return data;
}
async function intent(r:any){must(r.stripe_payment_intent,'Payment authorization not yet verified');
 const p=await stripe.call('/v1/payment_intents/'+r.stripe_payment_intent,'GET',{expand:['latest_charge']});
 must(p.metadata?.lw_reservation_id===r.id&&p.metadata?.environment===project&&p.livemode===env.live&&
  p.currency==='usd'&&p.amount===r.total_cents&&p.transfer_data?.destination===r.destination_account,'Payment reconciliation failed',503);return p;}
async function approve(r:any,user:any){
 must(r.host_id===user.id,'Host permission required',403);
 if(r.state==='confirmed')return {state:r.state};
 const late=new Date(r.approval_deadline).getTime()<=Date.now();
 must(!late||r.operation_kind==='capture','The 24-hour approval window has expired');
 r=await claim(r,'capture',r.total_cents,['authorized'],user);
 await accountReady(r.destination_account,r.destination_legacy);
 const p=await intent(r);
 if(late&&p.status==='requires_capture'){
  await stripe.call('/v1/payment_intents/'+p.id+'/cancel','POST',{},'lw-late-capture-release-'+r.operation_key);
  checked(await db.from('lw_reservations').update({state:'expired',operation_key:null,operation_kind:null,operation_amount:null,operation_previous_state:null,operation_actor:null}).eq('id',r.id).eq('operation_key',r.operation_key));
  return {state:'expired'};
 }
 if(p.status!=='succeeded'){
  must(p.status==='requires_capture'&&p.amount_capturable===r.total_cents,'Authorization is no longer capturable');
  await stripe.call('/v1/payment_intents/'+p.id+'/capture','POST',{amount_to_capture:r.total_cents,
   application_fee_amount:r.commission_cents+r.tax_cents},'lw-operation-'+r.operation_key);
 }
 const verified=await intent(r);must(verified.status==='succeeded'&&verified.amount_received===r.total_cents,'Capture reconciliation pending',503);
 checked(await db.from('lw_reservations').update({state:'confirmed',captured_cents:r.total_cents,operation_key:null,operation_kind:null,operation_amount:null,operation_previous_state:null,operation_actor:null,updated_at:new Date().toISOString()}).eq('id',r.id).eq('operation_key',r.operation_key));
 await queue(r,'confirmed',r.guest_id,'confirmed:'+r.id);return {state:'confirmed'};
}
async function cancel(r:any,user:any,body:any){
 const prior=uuid(body.request_key)?checked(await db.from('lw_refund_requests').select('*').eq('reservation_id',r.id).eq('request_key',body.request_key).maybeSingle()):null;
 if(prior){must(prior.actor_id===user.id&&prior.partial_amount_cents===(body.partial_amount_cents??null),'Refund request key already used',400);if(prior.completed)return prior.result;}

 if(['cancelled','declined','expired'].includes(r.state)&&!r.operation_key&&!(r.state==='cancelled'&&r.host_id===user.id&&r.captured_cents>r.refunded_cents))return {state:r.state,refunded_cents:r.refunded_cents};
 must(!['capturing'].includes(r.state),'Capture is being reconciled; retry cancellation shortly');
 if(r.state==='checkout_pending'){
  must(!r.stripe_payment_intent,'Authorization is being verified; refresh and retry');
  if(r.stripe_session_id){const s=await stripe.call('/v1/checkout/sessions/'+r.stripe_session_id);must(s.status==='open','Checkout completed; wait for authorization verification');await stripe.call('/v1/checkout/sessions/'+s.id+'/expire','POST',{},'lw-expire-'+r.id)}
  checked(await db.from('lw_reservations').update({state:'cancelled'}).eq('id',r.id).eq('state','checkout_pending'));return {state:'cancelled'};
 }
 const p=await intent(r);
 if(p.status==='requires_capture'||p.status==='canceled'){
  r=await claim(r,'release',0,['authorized'],user);
  if(p.status!=='canceled')await stripe.call('/v1/payment_intents/'+p.id+'/cancel','POST',{},'lw-operation-'+r.operation_key);
  const final=await intent(r);must(final.status==='canceled','Authorization release not yet verified',503);
  checked(await db.from('lw_reservations').update({state:r.host_id===user.id?'declined':'cancelled',operation_key:null,operation_kind:null,operation_amount:null,operation_previous_state:null,operation_actor:null}).eq('id',r.id).eq('operation_key',r.operation_key));
  return {state:r.host_id===user.id?'declined':'cancelled'};
 }
 must(p.status==='succeeded','Payment is still settling');
 const requested=body.partial_amount_cents;
 if(requested!==undefined){must(r.host_id===user.id,'Only the host may issue a partial refund',403);must(Number.isSafeInteger(requested)&&requested>0,'Invalid partial refund',400)}
 const amount=prior?.amount_cents??requested??(refundable(r.starts_at,Date.now(),r.host_id===user.id)?r.captured_cents-r.refunded_cents:0);
 must(amount<=r.captured_cents-r.refunded_cents,'Refund exceeds the remaining captured amount',400);
 if(amount===0){checked(await db.from('lw_reservations').update({state:'cancelled'}).eq('id',r.id).eq('state','confirmed'));return {state:'cancelled',refunded_cents:r.refunded_cents}}
 must(uuid(body.request_key),'A refund request key is required',400);
 const claimed=checked(await db.rpc('lw_claim_refund',{p_reservation:r.id,p_actor:user.id,p_key:body.request_key,p_amount:amount,p_partial:requested??null}));
 if(claimed.completed)return claimed.result;r=claimed.reservation;
 // Refund the guest from platform funds first. Transfer recovery must not make
 // an approved guest refund depend on the host's already-paid-out balance.
 const createdRefund=await stripe.call('/v1/refunds','POST',{payment_intent:p.id,amount,metadata:{lw_reservation_id:r.id}},'lw-refund-'+r.id+'-'+body.request_key);
 // The original idempotent POST can retain a pending snapshot; always read
 // the current provider state before committing a refund as successful.
 const refund=await stripe.call('/v1/refunds/'+createdRefund.id);
 must(refund.payment_intent===p.id&&refund.amount===amount,'Refund reconciliation mismatch',503);
 must(!['failed','canceled'].includes(refund.status),'Refund failed at Stripe and requires staff reconciliation',409);
 must(refund.status==='succeeded','Refund is pending provider confirmation',503);
 const hostShare=Math.round((r.refunded_cents+amount)*(r.subtotal_cents-r.commission_cents)/r.total_cents)-Math.round(r.refunded_cents*(r.subtotal_cents-r.commission_cents)/r.total_cents);
 if(hostShare>0&&p.latest_charge?.transfer)checked(await db.from('lw_refund_recovery').upsert({refund_id:refund.id,reservation_id:r.id,transfer_id:typeof p.latest_charge.transfer==='string'?p.latest_charge.transfer:p.latest_charge.transfer.id,amount_cents:hostShare},{onConflict:'refund_id',ignoreDuplicates:true}));
 return checked(await db.rpc('lw_complete_refund',{p_reservation:r.id,p_key:body.request_key,p_refund:refund.id}));
}
async function reconcileAuthorization(session:any,eventId:string,eventCreated:number){
 const p=session.payment_intent,id=session.metadata?.lw_reservation_id;
 if(!uuid(id)||session.metadata?.environment!==project)return;
 must(p&&p.capture_method==='manual'&&session.consent?.terms_of_service==='accepted','Checkout authorization incomplete',400);
 if(p.status==='succeeded'||p.status==='canceled'){
  const r=checked(await db.from('lw_reservations').select('stripe_payment_intent').eq('id',id).single());
  must(r.stripe_payment_intent===p.id,'Payment reconciliation requires review',503);return;
 }
 must(p.status==='requires_capture','Checkout authorization incomplete',400);
 checked(await db.rpc('lw_process_payment_event',{p_event:eventId,p_type:'authorized',p_reservation:id,p_intent:p.id,p_session:session.id,
  p_amount:p.amount,p_tax:session.total_details?.amount_tax||0,p_live:p.livemode,p_destination:p.transfer_data?.destination,
  p_authorized_at:new Date((p.latest_charge?.created||eventCreated)*1000).toISOString()}));
}
async function webhook(req:Request){
 const raw=new TextDecoder().decode(await readBytes(req,1048576));must(await verifyStripeSignature(raw,req.headers.get('stripe-signature')||'',Deno.env.get('LEASEWILD_WEBHOOK_SECRET')||''),'Invalid webhook signature',400);
 const event=JSON.parse(raw);must(event.livemode===env.live,'Webhook payment mode mismatch',400);
 if(event.type!=='checkout.session.completed')return result({received:true});
 const session=await stripe.call('/v1/checkout/sessions/'+event.data.object.id,'GET',{expand:['payment_intent.latest_charge']});
 await reconcileAuthorization(session,event.id,event.created);
 return result({received:true});
}
async function connectStatus(user:any){
 const a=checked(await db.rpc('lw_service_account',{p_user:user.id}));
 if(!a)return {linked:false,ready:false};must(a.livemode===env.live,'Connect account mode mismatch',503);
 try{await accountReady(a.account_id,a.legacy);return {linked:true,ready:true,legacy:a.legacy}}catch(e){if(e instanceof Failure&&e.status===409)return {linked:true,ready:false,legacy:a.legacy};throw e;}
}
async function connect(user:any,body:any,origin:string){
 must(body.country==='US','Confirm a United States host business before onboarding',400);
 const c=await config();must(c.connect_enabled,'Secure Stripe onboarding is temporarily unavailable',503);await platform(c);
 const ownsLand=checked(await db.from('listings').select('id').eq('owner_id',user.id).limit(1));
 const ownsOutfitter=checked(await db.from('outfitter_listings').select('id').eq('user_id',user.id).limit(1));
 must(ownsLand.length||ownsOutfitter.length,'Create a host listing before connecting Stripe',403);
 let acct=checked(await db.rpc('lw_service_account',{p_user:user.id}));
 if(!acct){const remote=await stripe.call('/v2/core/accounts','POST',{contact_email:user.email,dashboard:'express',identity:{country:'us'},
  defaults:{responsibilities:{fees_collector:'application',losses_collector:'application'}},
  configuration:{recipient:{capabilities:{stripe_balance:{stripe_transfers:{requested:true}}}}},metadata:{leasewild_user_id:user.id,environment:project}},'lw-connect-'+project+'-'+user.id);
  acct=checked(await db.rpc('lw_service_account',{p_user:user.id,p_account:remote.id,p_live:env.live}));}
 must(acct.livemode===env.live,'Connect account mode mismatch',503);
 if(acct.legacy)return {url:'https://dashboard.stripe.com'};
 const portal=body.portal==='outfitter'?'/outfitter-portal.html':'/landowner-portal.html';
 const link=await stripe.call('/v2/core/account_links','POST',{account:acct.account_id,use_case:{type:'account_onboarding',account_onboarding:{refresh_url:origin+portal+'?connect=refresh',return_url:origin+portal+'?connect=return'}}});
 return {url:link.url};
}
async function identity(req:Request,user:any){
 must(Number(req.headers.get('content-length')||0)<=6*1024*1024,'Document is too large',413);
 const form=await new Response(await readBytes(req,6*1024*1024),{headers:{'Content-Type':req.headers.get('content-type')||''}}).formData(),file=form.get('file');must(file instanceof File,'Choose a synthetic PNG or JPEG image',400);
 const data=new Uint8Array(await file.arrayBuffer());must(validateImage(data,file.type),'Unsupported image or file size',400);
 const id=crypto.randomUUID(),path=user.id+'/'+id+(file.type==='image/png'?'.png':'.jpg');
 checked(await db.storage.from('lw-private-identity').upload(path,data,{contentType:file.type,upsert:false}));
 const saved=await db.from('lw_identity_documents').insert({id,user_id:user.id,object_path:path}).select('id,status').single();
 if(saved.error){await db.storage.from('lw-private-identity').remove([path]);throw new Failure(503,'Document could not be linked. Please retry.')}
 return saved.data;
}
async function deliverEmails(){
 const c=await config(),key=Deno.env.get('RESEND_API_KEY')||'';
 if(!key||!c.sender_email)return {provider_accepted:0,configured:false};
 const stale=new Date(Date.now()-5*60000).toISOString();
 checked(await db.from('lw_email_outbox').update({status:'pending'}).eq('status','sending').lt('claimed_at',stale));
 const jobs=checked(await db.from('lw_email_outbox').select('*').eq('status','pending').lt('attempts',5).lte('next_attempt_at',new Date().toISOString()).order('created_at').limit(10));
 let accepted=0;
 for(const item of jobs){
  const {data:auth}=await db.auth.admin.getUserById(item.recipient_id);
  const email=auth.user?.email?.toLowerCase();
  if(!email||(!env.live&&!c.email_allowlist.includes(email)))continue;
  const job=checked(await db.from('lw_email_outbox').update({status:'sending',claimed_at:new Date().toISOString(),attempts:item.attempts+1}).eq('id',item.id).eq('status','pending').eq('attempts',item.attempts).select('id').maybeSingle());
  if(!job)continue;
  try{
   const r=checked(await db.from('lw_reservations').select('title,check_in,check_out,total_cents,host_id,kind').eq('id',item.reservation_id).single());
   const subject=({approval_requested:'Reservation awaiting your approval',confirmed:'Your reservation is confirmed',refund:'Your refund was issued',message:'You have a new reservation message'} as Record<string,string>)[item.event_type]||'Reservation update';
   const portal=item.recipient_id===r.host_id?(r.kind==='outfitter'?'outfitter-portal.html':'landowner-portal.html'):'guest-portal.html';
   const text=(env.live?'':'SYNTHETIC SANDBOX TEST — no live purchase.\n\n')+subject+'\n'+r.title+'\n'+r.check_in+' through '+r.check_out+'\nReservation total: USD '+(r.total_cents/100).toFixed(2)+'\n\nSign in for details: '+env.origin+'/'+portal+'?reservation='+item.reservation_id;
   const response=await fetch('https://api.resend.com/emails',{method:'POST',headers:{Authorization:'Bearer '+key,'Content-Type':'application/json','Idempotency-Key':'lw-email-'+item.id},body:JSON.stringify({from:c.sender_email,to:[email],subject:(env.live?'':'[SANDBOX] ')+subject,text}),signal:AbortSignal.timeout(15000)});
   must(response.ok,'Email provider temporarily unavailable',503);const provider=await response.json();
   checked(await db.from('lw_email_outbox').update({status:'sent',provider_id:provider.id,last_error:null}).eq('id',item.id).eq('status','sending'));accepted++;
  }catch{
   checked(await db.from('lw_email_outbox').update({status:item.attempts+1>=5?'failed':'pending',last_error:'Delivery attempt failed; no document data was included.',next_attempt_at:new Date(Date.now()+Math.pow(2,item.attempts)*60000).toISOString()}).eq('id',item.id).eq('status','sending'));
  }
 }
 return {provider_accepted:accepted,configured:true};
}
async function worker(req:Request){
 // The standard service key is only used server-to-server; it is never sent to
 // the portal. The scheduled job must be configured separately before release.
 const token=(req.headers.get('authorization')||'').replace(/^Bearer /i,'');
 must(workerSecret&&token.length===workerSecret.length&&token===workerSecret,'Worker authorization required',401);
 let expired=0,recovered=0;
 const due=new Date().toISOString();
 const rows=checked(await db.from('lw_reservations').select('*').or('state.in.(capturing,releasing,refunding),and(state.eq.checkout_pending,checkout_expires_at.lte.'+due+'),and(state.eq.authorized,approval_deadline.lte.'+due+')').order('created_at').limit(100));
 for(const r of rows){
  if(r.state==='refunding'){try{const q=checked(await db.from('lw_refund_requests').select('actor_id,partial_amount_cents').eq('reservation_id',r.id).eq('request_key',r.operation_key).single());await cancel(r,{id:q.actor_id},{request_key:r.operation_key,...(q.partial_amount_cents===null?{}:{partial_amount_cents:q.partial_amount_cents})})}catch{await audit(r,null,'refund_requires_retry')}continue;}
  if(r.state==='capturing'){try{await approve(r,{id:r.host_id})}catch{await audit(r,null,'capture_requires_retry')}continue;}
  if(r.state==='releasing'){try{await cancel(r,{id:r.operation_actor||r.host_id},{action:'cancel'})}catch{await audit(r,null,'release_requires_retry')}continue;}
  const deadline=r.state==='checkout_pending'?r.checkout_expires_at:r.approval_deadline;
  if(!deadline||Date.parse(deadline)>Date.now())continue;
  try{
   if(r.state==='checkout_pending'){
    if(r.stripe_session_id){const s=await stripe.call('/v1/checkout/sessions/'+r.stripe_session_id,'GET',{expand:['payment_intent.latest_charge']});
     if(s.status==='open')await stripe.call('/v1/checkout/sessions/'+s.id+'/expire','POST',{},'lw-expire-'+r.id);
     else if(s.status==='complete'){await reconcileAuthorization(s,'reconcile:'+s.id,s.created);continue;}
    }
    checked(await db.from('lw_reservations').update({state:'expired'}).eq('id',r.id).eq('state','checkout_pending'));
   }else{
    await cancel(r,{id:r.host_id},{action:'cancel'});
    checked(await db.from('lw_reservations').update({state:'expired'}).eq('id',r.id).eq('state','declined'));
   }
   expired++;
  }catch{await audit(r,null,'expiry_requires_retry')}
 }
 const debts=checked(await db.from('lw_refund_recovery').select('*').eq('recovered',false).limit(100));
 for(const debt of debts){try{
  const reversal=await stripe.call('/v1/transfers/'+debt.transfer_id+'/reversals','POST',{amount:debt.amount_cents},'lw-recovery-'+debt.refund_id);
  must(reversal.amount===debt.amount_cents,'Transfer recovery mismatch',503);
  checked(await db.from('lw_refund_recovery').update({recovered:true}).eq('refund_id',debt.refund_id));recovered++;
 }catch{ /* Durable debt remains pending for the next bounded retry. */ }}
 return result({expired,recovered,email:await deliverEmails()});
}
async function handleRequest(req:Request){
 try{
  must(env&&service,'Unknown deployment environment',503);
  if(req.method==='OPTIONS'){must(allowedOrigins.has(req.headers.get('origin')||''),'Origin denied',403);return result({})}
  must(req.method==='POST','Method not allowed',405);
  if(new URL(req.url).searchParams.has('diagnostic')){
   must(workerSecret&&req.headers.get('authorization')==='Bearer '+workerSecret,'Service authorization required',401);
   const diagnosticBody=await readJson(req);
   if(!env.live&&uuid(diagnosticBody.reservation_id)){
    const r=checked(await db.from('lw_reservations').select('*').eq('id',diagnosticBody.reservation_id).single());
    must(!r.livemode&&r.title.startsWith('QA ONLY'),'Dedicated TEST reservation required',403);
    const p=await intent(r);const charge=p.latest_charge;
    const refunds=await stripe.call('/v1/refunds','GET',{payment_intent:p.id,limit:20});
    return result({reservation_id:r.id,state:r.state,livemode:p.livemode,intent_status:p.status,amount_received:p.amount_received,application_fee_amount:p.application_fee_amount,charge:{id:charge?.id,captured:charge?.captured,amount_refunded:charge?.amount_refunded,transfer:charge?.transfer},refunds:refunds.data.map((x:any)=>({id:x.id,amount:x.amount,status:x.status}))});
   }
   const a=await stripe.call('/v1/account');const accounts=checked(await db.from('lw_connect_accounts').select('account_id').limit(5));const capabilities=[];
   for(const x of accounts){const v=await stripe.call('/v2/core/accounts/'+x.account_id,'GET',{include:['configuration.recipient','defaults']});capabilities.push({id:v.id,configuration:v.configuration,defaults:v.defaults})}
   return result({project,livemode:env.live,stripe_account_id:a.id,capabilities,webhook_configured:!!Deno.env.get('LEASEWILD_WEBHOOK_SECRET'),email_configured:!!Deno.env.get('RESEND_API_KEY')});
  }
  if(new URL(req.url).searchParams.has('worker'))return await worker(req);
  if(new URL(req.url).searchParams.has('webhook'))return await webhook(req);
  must(allowedOrigins.has(req.headers.get('origin')||''),'Origin denied',403);
  const user=await authenticate(req);
  if(!env.live)must(user.app_metadata?.qa_fixture==='leasewild-release-20261130','Dedicated release QA identity required in the sandbox',403);
  must(checked(await db.rpc('lw_check_limit',{p_user:user.id,p_action:req.headers.get('content-type')?.startsWith('multipart/form-data')?'identity':'api',p_max:req.headers.get('content-type')?.startsWith('multipart/form-data')?5:100})),'Too many requests. Please wait a few minutes.',429);
  if(req.headers.get('content-type')?.startsWith('multipart/form-data'))return result(await identity(req,user));
  const body=await readJson(req);
  if(body.action==='create')return result(await create(body,user,req.headers.get('origin')!));
  if(body.action==='connect_status')return result(await connectStatus(user));
  if(body.action==='connect')return result(await connect(user,body,req.headers.get('origin')!));
  if(body.action==='guest_invites'){
   return result(checked(await db.from('lw_reservation_guests').select('id,reservation_id,verification_status').eq('email',user.email.toLowerCase()).eq('is_minor',false)));
  }
  if(body.action==='guest_submit'){
   must(uuid(body.guest_id)&&uuid(body.document_id),'Choose your private document',400);
   const g=checked(await db.from('lw_reservation_guests').select('*').eq('id',body.guest_id).maybeSingle());
   must(g&&!g.is_minor&&g.email===user.email.toLowerCase(),'Guest invitation not found',404);
   const r=checked(await db.from('lw_reservations').select('state,ends_at').eq('id',g.reservation_id).single());
   must(['authorized','confirmed'].includes(r.state)&&Date.parse(r.ends_at)>Date.now(),'Verification is closed');
   const doc=checked(await db.from('lw_identity_documents').select('id,status').eq('id',body.document_id).eq('user_id',user.id).maybeSingle());
   must(doc,'Your own private document is required',403);
   checked(await db.from('lw_reservation_guests').update({document_id:doc.id,verification_status:doc.status==='approved'?'approved':doc.status==='rejected'?'rejected':'submitted'}).eq('id',g.id));
   return result({ok:true});
  }
  if(body.action==='admin_legacy_bookings'){
   must(await admin(user.id),'Admin permission required',403);
   return result(checked(await db.from('bookings').select('id,check_in,check_out,guests,status,total').order('created_at',{ascending:false}).limit(100)));
  }
  if(body.action==='admin_reservations'){
   must(await admin(user.id),'Admin permission required',403);
   return result(checked(await db.from('lw_reservations').select('id,title,kind,check_in,check_out,guests,state,total_cents,captured_cents,refunded_cents').order('created_at',{ascending:false}).limit(100)));
  }
  if(body.action==='admin_listings'){
   must(await admin(user.id),'Admin permission required',403);
   const land=checked(await db.from('listings').select('id,county,state,description,status').order('created_at',{ascending:false}).limit(100));
   const experiences=checked(await db.from('outfitter_listings').select('id,title,counties,bio,status').order('created_at',{ascending:false}).limit(100));
   return result([...land.map((x:any)=>({...x,kind:'land'})),...experiences.map((x:any)=>({id:x.id,county:x.counties,state:'FL',description:x.title+' - '+(x.bio||''),status:x.status,kind:'outfitter'}))]);
  }
  if(body.action==='admin_listing_review'){
   must(await admin(user.id),'Admin permission required',403);
   must(uuid(body.id)&&['active','inactive'].includes(body.status),'Invalid listing review',400);
   must(body.kind===undefined||['land','outfitter'].includes(body.kind),'Invalid listing kind',400);
   checked(await db.from(body.kind==='outfitter'?'outfitter_listings':'listings').update({status:body.status}).eq('id',body.id));
   return result({ok:true});
  }
  if(body.action==='admin_documents'){
   must(await admin(user.id),'Admin permission required',403);
   return result(checked(await db.from('lw_identity_documents').select('id,status,created_at').order('created_at').limit(100)));
  }
  if(body.action==='identity_status')return result(checked(await db.from('lw_identity_documents').select('id,status,created_at').eq('user_id',user.id)));
  if(body.action==='identity_review'){
   must(await admin(user.id),'Admin permission required',403);must(uuid(body.id)&&['approved','rejected'].includes(body.status),'Invalid review',400);
   checked(await db.from('lw_identity_documents').update({status:body.status,reviewed_by:user.id,reviewed_at:new Date().toISOString()}).eq('id',body.id));checked(await db.from('lw_reservation_guests').update({verification_status:body.status}).eq('document_id',body.id));return result({ok:true});
  }
  if(body.action==='identity_read'){
   must(await admin(user.id),'Admin permission required',403);must(uuid(body.id),'Invalid document',400);
   const doc=checked(await db.from('lw_identity_documents').select('object_path').eq('id',body.id).single());
   return result(checked(await db.storage.from('lw-private-identity').createSignedUrl(doc.object_path,60,{download:'verification-image'})));
  }
  if(body.action==='list')return result(checked(await db.from('lw_reservations').select('*').or('host_id.eq.'+user.id+',guest_id.eq.'+user.id).order('created_at',{ascending:false}).limit(100)));
  const r=await reservation(body.id,user);
  if(body.action==='guest_roster'){
   const fields=r.guest_id===user.id?'id,email,is_minor,verification_status':'id,is_minor,verification_status';
   return result(checked(await db.from('lw_reservation_guests').select(fields).eq('reservation_id',r.id)));
  }
  if(body.action==='guest_add'){
   must(user.id===r.guest_id,'Only the lead guest can add guests',403);
   must(typeof body.is_minor==='boolean'&&(body.is_minor||typeof body.email==='string'&&body.email.length<=254),'Invalid guest',400);
   const id=checked(await db.rpc('lw_add_guest',{p_booker:user.id,p_reservation:r.id,p_email:body.is_minor?null:body.email.trim().toLowerCase(),p_minor:body.is_minor,p_guardian:body.guardian_acknowledged===true}));
   return result({id});
  }
  if(body.action==='approve')return result(await approve(r,user));
  if(body.action==='cancel')return result(await cancel(r,user,body));
  if(body.action==='messages'||body.action==='send'){
   must(['authorized','confirmed'].includes(r.state)&&Date.now()<new Date(r.ends_at).getTime(),'Conversation is closed',403);
   if(body.action==='messages')return result(checked(await db.from('lw_messages').select('id,sender_id,body,created_at').eq('reservation_id',r.id).order('created_at').limit(200)));
   must(typeof body.message==='string'&&body.message.trim().length>0&&body.message.trim().length<=2000&&uuid(body.request_key),'Invalid message',400);
   const message=checked(await db.from('lw_messages').upsert({reservation_id:r.id,sender_id:user.id,body:body.message.trim(),request_key:body.request_key},{onConflict:'sender_id,request_key',ignoreDuplicates:true}).select('id').maybeSingle());
   if(message)await queue(r,'message',r.host_id===user.id?r.guest_id:r.host_id,'message:'+message.id);
   return result({ok:true});
  }
  throw new Failure(400,'Unknown action');
 }catch(e){return result({error:e instanceof Failure?e.message:'The request could not be completed safely. Retry or contact support.'},e instanceof Failure?e.status:503)}
 }
Deno.serve(async req=>{
 const response=await handleRequest(req);
 const origin=req.headers.get('origin')||'';
 if(allowedOrigins.has(origin))response.headers.set('Access-Control-Allow-Origin',origin);
 return response;
});
