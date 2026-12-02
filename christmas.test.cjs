const test=require('node:test'),assert=require('node:assert/strict'),vm=require('node:vm'),fs=require('node:fs');
const code=fs.readFileSync(__dirname+'/christmas.js','utf8');
function fixture(hasHeader){
  let banner,observer,stored={};
  class Element {
    constructor(tag){this.tag=tag;this.children=[];this.parentNode=null;this.attributes={};this.style={setProperty(){}};this.classList={add(){},toggle(){}};this.handlers={};this.isConnected=false;}
    setAttribute(k,v){this.attributes[k]=v;}
    append(...items){for(const x of items){if(x.tag==='fragment'){this.append(...x.children);continue;}x.parentNode=this;x.isConnected=true;this.children.push(x);}}
    remove(){if(this.parentNode)this.parentNode.children=this.parentNode.children.filter(x=>x!==this);this.parentNode=null;this.isConnected=false;}
    replaceChildren(){this.children=[];}
    get childElementCount(){return this.children.length;}
    addEventListener(k,f){this.handlers[k]=f;}
  }
  const body=new Element('body');body.isConnected=true;
  function addHeader(){banner=new Element('header');body.append(banner);return banner;}
  if(hasHeader)addHeader();
  const getId=id=>{const walk=e=>e.id===id?e:e.children.map(walk).find(Boolean);return walk(body);};
  const document={body,hidden:false,getElementById:getId,querySelector:()=>banner?.isConnected?banner:null,createElement:t=>new Element(t),createElementNS:(_,t)=>new Element(t),createDocumentFragment:()=>new Element('fragment'),addEventListener(){}};
  class MutationObserver {constructor(fn){observer=fn;}observe(){}}
  const window={matchMedia:()=>({matches:false,addEventListener(){}})},sessionStorage={getItem:k=>stored[k]||null,setItem:(k,v)=>stored[k]=v};
  vm.runInNewContext(code,{document,window,sessionStorage,MutationObserver,getComputedStyle:()=>({position:'static'})});
  return {body,addHeader,trigger:()=>observer(),getId,stored};
}
test('lights attach to a static banner and the switch removes and restores them',()=>{let f=fixture(true),button=f.getId('aist-lights-toggle');assert.ok(button);let header=f.body.children[0];assert.equal(header.children.length,1);button.handlers.click();assert.equal(header.children.length,0);assert.equal(f.stored.aistSeasonalLights2026,'off');button.handlers.click();assert.equal(header.children.length,1);});
test('lights follow a dynamically created or replaced header',()=>{let f=fixture(false);assert.equal(f.getId('aist-lights-toggle'),undefined);let first=f.addHeader();f.trigger();assert.ok(f.getId('aist-lights-toggle'));assert.equal(first.children.length,1);first.remove();let next=f.addHeader();f.trigger();assert.equal(next.children.length,1);assert.equal(f.body.children.filter(x=>x.id==='aist-lights-toggle').length,1);});
