export const PRELUDE = `
var __v=function(el){if(!el)return false;var s=window.getComputedStyle(el);if(s.display==='none'||s.visibility==='hidden')return false;var r=el.getBoundingClientRect();return !!(r.width||r.height);};
var __q=function(s){return document.querySelector(s);};
var __qa=function(s){return Array.prototype.slice.call(document.querySelectorAll(s));};
var __set=function(el,val){if(!el)return false;el.value=val;el.dispatchEvent(new Event('input',{bubbles:true}));el.dispatchEvent(new Event('change',{bubbles:true}));return true;};
`;

function pickVisible(varName: string): string {
  return `var ${varName}=els.find(function(e){return __v(e);})||els[0];`;
}

export function jsSetInput(selector: string, value: string): string {
  return `(function(){${PRELUDE}
var els=__qa(${JSON.stringify(selector)});
if(!els.length)return false;
${pickVisible("el")}
return __set(el,${JSON.stringify(value)});
})()`;
}

export function jsClick(selector: string): string {
  return `(function(){${PRELUDE}
var els=__qa(${JSON.stringify(selector)});
if(!els.length)return false;
${pickVisible("el")}
el.click();
return true;
})()`;
}

export function jsCaptchaDataUrl(selector: string): string {
  return `(function(){return new Promise(function(res){
var end=Date.now()+12000;
var tick=function(){
  var img=document.querySelector(${JSON.stringify(selector)});
  if(img&&img.complete&&img.naturalWidth>0){
    try{
      var c=document.createElement('canvas');
      c.width=img.naturalWidth;c.height=img.naturalHeight;
      var ctx=c.getContext('2d');ctx.fillStyle='#ffffff';ctx.fillRect(0,0,c.width,c.height);
      ctx.drawImage(img,0,0);
      res(c.toDataURL('image/png'));return;
    }catch(e){
      var s=img.currentSrc||img.src||'';
      res(s.indexOf('data:image/svg')===0?null:(s||null));return;
    }
  }
  if(Date.now()>end){res(null);return;}
  setTimeout(tick,250);
};
tick();
});})()`;
}

export function jsRefreshCaptcha(imgSel: string, btnSel: string): string {
  return `(function(){${PRELUDE}return new Promise(function(res){
var img=__q(${JSON.stringify(imgSel)});
var old=img?img.src:'';var loaded=false;
if(img)img.addEventListener('load',function(){loaded=true;},{once:true});
var els=__qa(${JSON.stringify(btnSel)});
if(!els.length){res(false);return;}
${pickVisible("btn")}
btn.click();
var end=Date.now()+8000;
var tick=function(){
  var cur=__q(${JSON.stringify(imgSel)});
  if(cur&&cur.complete&&cur.naturalWidth>0&&(cur!==img||cur.src!==old||loaded)){res(true);return;}
  if(Date.now()>end){res(false);return;}
  setTimeout(tick,200);
};
setTimeout(tick,200);
});})()`;
}

export function jsInstallHooks(): string {
  return `(function(){
if(window.__erpHooked)return true;window.__erpHooked=true;
window.__erpNet=0;window.__erpAlerts=[];window.__erpSeq=0;
var push=function(m){window.__erpSeq++;window.__erpAlerts.push({s:window.__erpSeq,t:String(m==null?'':m)});if(window.__erpAlerts.length>20)window.__erpAlerts.shift();};
window.alert=function(m){push(m);};
var dec=function(){window.__erpNet=Math.max(0,(window.__erpNet||0)-1);};
try{var X=XMLHttpRequest.prototype,os=X.send;X.send=function(){var x=this,done=false;var fin=function(){if(!done){done=true;dec();}};window.__erpNet++;x.addEventListener('loadend',fin);try{return os.apply(x,arguments);}catch(e){fin();throw e;}};}catch(e){}
try{if(window.fetch){var of=window.fetch;window.fetch=function(){window.__erpNet++;var p;try{p=of.apply(this,arguments);}catch(e){dec();throw e;}return p.then(function(r){dec();return r;},function(e){dec();throw e;});};}}catch(e){}
return true;
})()`;
}

const CLEARABLE = [
  ".error-msg",
  ".field-validation-error",
  ".validation-summary-errors",
  '[id*="lblmsg"]',
  '[id*="lblMsg"]',
  ".alert-danger",
  ".toast-message",
];

const MESSAGE_SOURCES = CLEARABLE.concat([
  ".success-msg",
  ".alert",
  '[class*="Success"]',
  '[class*="success"]',
  '[class*="message"]',
  '[class*="Message"]',
  ".modal.in .modal-body",
  ".modal.show .modal-body",
  ".bootbox-body",
  ".swal2-html-container",
  ".swal2-title",
  ".sweet-alert p",
  ".ui-dialog-content",
]);

const LOADERS =
  '#loader,#loading,#resultLoading,.loading-container,.loader,.loading,.blockUI,.blockOverlay,.spinner,[class*="loader"],[id*="loader"],[class*="spinner"]';

export const STATE_FNS = `
var __txt=function(el){return ((el&&el.textContent)||'').replace(/\\s+/g,' ').trim();};
var __loginForm=function(){var u=document.querySelector('#UserName');return !!(u&&__v(u));};
var __msgs=function(){var out=[];var src=${JSON.stringify(MESSAGE_SOURCES)};
  for(var i=0;i<src.length;i++){var els=[];try{els=__qa(src[i]);}catch(e){}
    for(var j=0;j<els.length;j++){var el=els[j];if(!__v(el)||el.querySelector('input,select,textarea,button'))continue;
      var t=__txt(el);if(t&&t.length<400&&!/^(verifying|please wait|processing|loading)/i.test(t)&&out.indexOf(t)<0)out.push(t);}}
  return out;};
var __erpLoaderActive=function(){
  var lc=document.querySelector('div.loading-container');
  if(lc&&!lc.classList.contains('loading-inactive')){
    var lcs=window.getComputedStyle(lc);
    if(lcs.display!=='none'&&lcs.visibility!=='hidden'&&lcs.opacity!=='0')return true;
  }
  var rl=document.getElementById('resultLoading');
  if(rl){
    var rls=window.getComputedStyle(rl);
    if(rl.style.display!=='none'&&rls.display!=='none'&&rls.visibility!=='hidden')return true;
  }
  return false;
};
var __idle=function(){var jq=window.jQuery||window.$;var a=(jq&&typeof jq.active==='number')?jq.active:0;var l=0;try{l=__qa(${JSON.stringify(LOADERS)}).filter(function(el){if(el.classList&&el.classList.contains('loading-container')&&el.classList.contains('loading-inactive'))return false;return __v(el);}).length;}catch(e){}
  if(__erpLoaderActive())l=Math.max(l,1);
  return {ready:document.readyState==='complete',jq:a,net:window.__erpNet||0,loader:l};};
var __base=function(o){o.texts=__msgs();o.alerts=(window.__erpAlerts||[]).slice();o.seq=window.__erpSeq||0;o.loginForm=__loginForm();o.idle=__idle();return JSON.stringify(o);};
var __val=function(s){var els=__qa(s);if(!els.length)return '';var el=els.find(function(e){return __v(e);})||els[0];var tag=el.tagName;return (tag==='INPUT'||tag==='SELECT'||tag==='TEXTAREA')?(el.value||''):__txt(el);};
`;

export function jsClearErrors(): string {
  return `(function(){${PRELUDE}
var sels=${JSON.stringify(CLEARABLE)};
for(var i=0;i<sels.length;i++){var els=[];try{els=__qa(sels[i]);}catch(e){}
  els.forEach(function(el){if(!el.querySelector('input,select,textarea,button'))el.textContent='';});}
return true;
})()`;
}

export function jsMessages(): string {
  return `(function(){${PRELUDE}${STATE_FNS}return __base({});})()`;
}

export function jsLoginState(): string {
  return `(function(){${PRELUDE}${STATE_FNS}
var e=__q('.error-msg');
var idle=__idle();
return JSON.stringify({form:__loginForm(),ready:document.readyState==='complete',idle:idle,error:(e&&__v(e))?__txt(e):'',alerts:(window.__erpAlerts||[]).slice()});
})()`;
}

export function jsSetInputAndNext(selector: string, value: string): string {
  return `(function(){${PRELUDE}
var els=__qa(${JSON.stringify(selector)});
if(!els.length)return JSON.stringify({ok:false});
${pickVisible("el")}
try{el.focus();}catch(x){}
var proto=el.tagName==='SELECT'?HTMLSelectElement.prototype:el.tagName==='TEXTAREA'?HTMLTextAreaElement.prototype:HTMLInputElement.prototype;
var d=Object.getOwnPropertyDescriptor(proto,'value');
if(d&&d.set)d.set.call(el,${JSON.stringify(value)});else el.value=${JSON.stringify(value)};
el.dispatchEvent(new Event('input',{bubbles:true}));
el.dispatchEvent(new Event('change',{bubbles:true}));
var all=__qa('input,select,textarea').filter(function(f){
  if(f===el||f.disabled||f.readOnly||f.tabIndex<0||!__v(f))return false;
  var t=(f.type||'').toLowerCase();if(/^(hidden|button|submit|reset|image|file)$/.test(t))return false;
  return !!(el.compareDocumentPosition(f)&Node.DOCUMENT_POSITION_FOLLOWING);});
var next=all[0]||null;
var blurred=false;var h=function(){blurred=true;};
el.addEventListener('blur',h,{once:true});
if(next){try{next.focus();}catch(x){}}
if(!blurred&&document.activeElement===el){try{el.blur();}catch(x){}}
if(!blurred){
  el.dispatchEvent(new FocusEvent('blur',{relatedTarget:next}));
  el.dispatchEvent(new FocusEvent('focusout',{bubbles:true,relatedTarget:next}));
  if(next){next.dispatchEvent(new FocusEvent('focus',{relatedTarget:el}));next.dispatchEvent(new FocusEvent('focusin',{bubbles:true,relatedTarget:el}));}
}
el.removeEventListener('blur',h);
return JSON.stringify({ok:true,next:next?(next.id||next.name||next.tagName):''});
})()`;
}

export function jsExtractLoggedInUsername(): string {
  return `(function(){
var signOut=document.querySelector('a[href="/Account/signout"]');
if(!signOut)return '';
var dropdown=signOut.closest('li.userNameDropdown');
if(!dropdown)return '';
var userLink=dropdown.querySelector('a.dropdown-toggle');
if(!userLink)return '';
return (userLink.textContent||'').replace(/[\\s\\u200B-\\u200D\\uFEFF]/g,'').trim();
})()`;
}

export function jsReadHiddenCaptcha(selector: string): string {
  return `(function(){${PRELUDE}
var el=__q(${JSON.stringify(selector)});
if(!el)return '';
return (el.value||'').trim();
})()`;
}
