const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
const html=fs.readFileSync('index.html','utf8');
function setup(){
 const cards=[{dataset:{species:'whitetail deer wild hog',type:'hunt',county:'volusia',state:'fl'},style:{}},{dataset:{species:'bass fishing',type:'fish',county:'lake',state:'fl'},style:{}}];
 const nodes={ 'listings-count-num':{}, 'filter-empty':{style:{}},'lw-state-count':{},'lw-home-search':{addEventListener(){}},'lw-home-location':{value:''},'lw-home-activity':{value:'all'},'listings-section':{scrollIntoView(){}} };
 const ctx=vm.createContext({URLSearchParams,location:{search:''},document:{getElementById:id=>nodes[id],querySelectorAll:q=>q==='#cards-grid .card'?cards:[]},huntMap:null,modalMap:null,_currentMapData:[]});
 const start=html.indexOf('  var _activeFilter =');const end=html.indexOf('  /* ── SAVE / HEART',start);
 vm.runInContext(html.slice(start,end),ctx);
 return {ctx,cards,nodes};
}
test('species and activity filters preserve valid inventory',()=>{const {ctx,cards,nodes}=setup();ctx.filterCards('deer');assert.equal(cards[0].style.display,'');assert.equal(cards[1].style.display,'none');assert.equal(nodes['listings-count-num'].textContent,'1 property');ctx.filterCards('all');assert.equal(nodes['listings-count-num'].textContent,'2 properties');ctx.updateHomeStateCount();assert.equal(nodes['lw-state-count'].textContent,'2 active properties');});
test('location combines with activity; category clears location',()=>{const {ctx,cards,nodes}=setup();nodes['lw-home-location'].value='Lake';nodes['lw-home-activity'].value='fish';ctx.submitHomeSearch({preventDefault(){}});assert.equal(cards[0].style.display,'none');assert.equal(cards[1].style.display,'');ctx.selectHomeCategory('hog');assert.equal(cards[0].style.display,'');assert.equal(nodes['lw-home-location'].value,'');});
test('one homepage search and no obsolete header search',()=>{assert.equal((html.match(/id="lw-home-search"/g)||[]).length,1);assert.ok(!html.includes('class="nav-search"'));assert.ok(html.includes('id="map-search-bar" hidden'));});
