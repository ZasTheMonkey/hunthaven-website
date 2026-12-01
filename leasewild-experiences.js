(async function(){
 'use strict';const db=LeaseWildBooking.client,make=(tag,text)=>Object.assign(document.createElement(tag),{textContent:text||''});
 const directory=document.getElementById('lw-outfitter-directory'),title=document.getElementById('experience-title');
 if(directory){
  try{
   const {data,error}=await db.from('lw_public_experiences').select('id,title,bio,price,price_label,counties,photos').eq('status','active').order('created_at',{ascending:false}).limit(100);
   if(error)throw error;directory.replaceChildren();
   if(!data.length)directory.append(make('p','No approved outfitter experiences are currently available.'));
   for(const item of data){const card=make('article');card.className='outfitter-card';const heading=make('h3');const link=make('a',item.title||'Guided experience');link.href='outfitter-experience.html?id='+encodeURIComponent(item.id);heading.append(link);card.append(heading,make('p',item.counties||'Florida'),make('p',item.price==null?'Contact host for pricing':'$'+Number(item.price).toFixed(2)+' '+(item.price_label||'')),make('p',item.bio||''));directory.append(card)}
  }catch{directory.textContent='Outfitter experiences could not be loaded. Please refresh or contact support.'}
 }
 if(title){
  const id=new URLSearchParams(location.search).get('id'),status=document.getElementById('experience-status');
  if(!/^[0-9a-f-]{36}$/i.test(id||'')){title.textContent='Invalid experience link';return;}
  const {data:item,error}=await db.from('lw_public_experiences').select('id,title,bio,price,price_label,counties,photos,max_group_size,min_days').eq('id',id).eq('status','active').maybeSingle();
  if(error||!item){title.textContent='Experience unavailable';return;}
  title.textContent=item.title;const details=document.getElementById('experience-details');details.append(make('p',item.counties||'Florida'),make('p',item.bio),make('p','Listed price: $'+Number(item.price).toFixed(2)+' '+(item.price_label||'')+'. Final tax and total are shown at checkout.'));
  for(const url of (item.photos||[]).slice(0,6)){try{if(new URL(url).protocol!=='https:')continue;const img=document.createElement('img');img.src=url;img.alt='Host-supplied experience photograph';img.loading='lazy';details.append(img)}catch{}}
  const form=document.getElementById('experience-booking');form.hidden=false;const date=document.getElementById('trip-date'),guests=document.getElementById('trip-guests');guests.max=Math.min(30,item.max_group_size||1);
  const now=new Date();date.min=[now.getFullYear(),String(now.getMonth()+1).padStart(2,'0'),String(now.getDate()).padStart(2,'0')].join('-');
  let fingerprint='',key='';form.onsubmit=async event=>{event.preventDefault();const button=form.querySelector('button');if(button.disabled)return;button.disabled=true;
   try{const end=new Date(date.value+'T12:00:00Z');end.setUTCDate(end.getUTCDate()+1);const payload={action:'create',kind:'outfitter',listing_id:item.id,check_in:date.value,check_out:end.toISOString().slice(0,10),guests:Number(guests.value),consent:true,consent_version:'2026-11-30'};const next=JSON.stringify(payload);if(next!==fingerprint){key=crypto.randomUUID();fingerprint=next}LeaseWildBooking.redirect((await LeaseWildBooking.api({...payload,request_key:key})).url)}catch(e){status.textContent=e.message;button.disabled=false}
  };
 }
}());
