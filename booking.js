// The browser collects intent only. The server owns availability and all amounts.
var _currentListing=null,_appliedCode=null;
function isLaunched(){return true}
function daysUntilLaunch(){return 0}
function openListingById(id){
 var items=typeof allListings!=='undefined'?allListings:[];
 if(typeof _currentMapData!=='undefined')items=items.concat(_currentMapData||[]);
 var item=items.find(x=>String(x.id)===String(id));if(item)openListingDetail(item);
}
function openListingDetail(listing){
 _currentListing=listing;_appliedCode=null;
 var old=document.getElementById('listing-detail-modal');if(old)old.remove();
 var prior=document.activeElement,modal=document.createElement('div');modal.id='listing-detail-modal';
 modal.style.cssText='position:fixed;inset:0;z-index:9000;background:#0009;display:flex;justify-content:center;align-items:center;padding:12px';
 var sheet=document.createElement('section');sheet.setAttribute('role','dialog');sheet.setAttribute('aria-modal','true');sheet.setAttribute('aria-labelledby','lw-listing-title');sheet.style.cssText='background:white;color:#193d2b;border-radius:16px;padding:24px;max-width:640px;width:100%;max-height:90dvh;overflow-y:auto;overflow-wrap:anywhere';
 function add(tag,text){var el=document.createElement(tag);el.textContent=text;sheet.append(el);return el}
 var close=add('button','Close listing details');close.type='button';close.style.cssText='min-height:44px;padding:10px';close.onclick=closeListingDetail;
 var title=add('h2',(listing.county||'Florida')+' private land');title.id='lw-listing-title';
 add('p',[listing.county,listing.state].filter(Boolean).join(', ')+' · '+(listing.acreage ? (/acres?|\bac\b/i.test(listing.acreage)?listing.acreage:listing.acreage+' acres'):'Ask host for acreage'));
 var parsed=window.LeaseWildRules?LeaseWildRules.parse(listing.description):{description:listing.description,values:{}};add('p',parsed.description||'Review property rules with the host before requesting a booking.');
 if(Array.isArray(listing.photo_urls))for(var url of listing.photo_urls.slice(0,6)){
  try{if(new URL(url).protocol!=='https:')continue;var img=document.createElement('img');img.src=url;img.alt='Host-supplied property photo';img.loading='lazy';img.style.cssText='max-width:100%;height:auto;border-radius:8px';sheet.append(img)}catch(_){}
 }
 add('h3','Activities and property rules');
 add('p',Array.isArray(listing.activities)&&listing.activities.length?listing.activities.join(' · '):'Confirm permitted activities with the host.');
 if(window.LeaseWildRules){for(var f of LeaseWildRules.fields){if(f[0]==='unit')continue;add('p',f[1]+': '+(parsed.values[f[0]]||'Confirm with host'));}}else add('p','Confirm property rules with the host.');add('p','Rules not provided are not permissions.');
 add('p','Guest limit: '+(Number(listing.max_guests)>0?Number(listing.max_guests):'Confirm with host'));
 add('h3','Hunting and fishing information');
 add('p','Management unit or zone: '+(parsed.values.unit||'Confirm with the host and official state regulations')+'. A booking does not replace required licenses, tags or permits.');
 function resource(label,url){var a=add('a',label);a.href=url;a.target='_blank';a.rel='noopener noreferrer';a.style.cssText='display:block;margin:8px 0;color:#245138;text-decoration:underline'}
 resource('Florida FWC hunting regulations','https://myfwc.com/hunting/regulations/');
 resource('Florida FWC licenses and permits','https://myfwc.com/license/recreational/how-to-order/');
 add('h3','Cancellation policy');
 add('p','Standard guest cancellation: refundable at least 72 hours before the start; later guest cancellation has no automatic refund; the host may issue a refund. Host cancellations are fully refundable. Review the applicable terms and checkout details before authorizing payment.');
 var rate=Number(listing.price_per_day),cleaning=Number(listing.cleaning_fee||0),priced=Number.isFinite(rate)&&rate>0&&Number.isFinite(cleaning)&&cleaning>=0;
 add('p',priced?'Listed rate: $'+rate.toFixed(2)+(listing.pricing_type==='per_person'?' per person per day.':' per day for the property.')+' Cleaning per booking: $'+cleaning.toFixed(2)+'. Final tax and total are shown in secure checkout.':'The host has not published a valid online price. Please contact LeaseWild about this listing.');
 if(!priced){var support=add('a','Contact LeaseWild');support.href='contact.html?listing='+encodeURIComponent(listing.id);}
 function field(name,id,type){var label=document.createElement('label');label.textContent=name;label.htmlFor=id;label.style.cssText='display:block;margin-top:14px;font-weight:600';var input=document.createElement('input');input.id=id;input.type=type;input.required=true;input.style.cssText='display:block;width:100%;padding:12px;margin-top:6px;border:1px solid #7e947f;border-radius:8px;font:inherit';label.append(input);sheet.append(label);return input}
 var cin=field('Check-in','bk-checkin','date'),cout=field('Check-out','bk-checkout','date');
 var today=new Date();cin.min=[today.getFullYear(),String(today.getMonth()+1).padStart(2,'0'),String(today.getDate()).padStart(2,'0')].join('-');
 cin.onchange=function(){var d=new Date(cin.value+'T12:00:00');d.setDate(d.getDate()+Math.max(1,parseInt(listing.min_stay,10)||1));cout.min=[d.getFullYear(),String(d.getMonth()+1).padStart(2,'0'),String(d.getDate()).padStart(2,'0')].join('-');if(cout.value<cout.min)cout.value=''};
 var guests=field('Number of guests','bk-guests','number');guests.min='1';guests.max=String(Math.min(30,Number(listing.max_guests)||1));guests.step='1';guests.value='1';
 add('p','Dates are reserved only after server validation. Your card is authorized, then charged only if the host approves within 24 hours. Otherwise the authorization is released.');
 var button=add('button','Request booking →');button.id='bk-btn';button.type='button';button.style.cssText='width:100%;margin-top:16px;min-height:48px;padding:12px;background:#245138;color:white;border:0;border-radius:8px;font:inherit';button.onclick=function(){if(window.submitBookingStripe)window.submitBookingStripe()};
 if(!priced){button.disabled=true;button.textContent='Host price pending';cin.disabled=true;cout.disabled=true;guests.disabled=true;}
 var message=add('p','');message.id='bk-msg';message.setAttribute('role','status');
 modal.append(sheet);document.body.append(modal);document.body.style.overflow='hidden';close.focus();modal._priorFocus=prior;
 modal.addEventListener('keydown',function(e){if(e.key==='Escape'){closeListingDetail();return}if(e.key==='Tab'){var controls=Array.from(sheet.querySelectorAll('button,input,a')).filter(x=>!x.disabled);var first=controls[0],last=controls[controls.length-1];if(e.shiftKey&&document.activeElement===first){e.preventDefault();last.focus()}else if(!e.shiftKey&&document.activeElement===last){e.preventDefault();first.focus()}}});
}
function closeListingDetail(){var modal=document.getElementById('listing-detail-modal');var prior=modal?modal._priorFocus:null;if(modal)modal.remove();document.body.style.overflow='';_currentListing=null;if(prior&&prior.isConnected)prior.focus()}
