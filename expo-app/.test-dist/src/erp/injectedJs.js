"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.STATE_FNS = exports.PRELUDE = void 0;
exports.jsSetInput = jsSetInput;
exports.jsClick = jsClick;
exports.jsCheckCaptchaReady = jsCheckCaptchaReady;
exports.jsCaptchaDataUrl = jsCaptchaDataUrl;
exports.jsRefreshCaptcha = jsRefreshCaptcha;
exports.jsInstallHooks = jsInstallHooks;
exports.jsClearErrors = jsClearErrors;
exports.jsMessages = jsMessages;
exports.jsLoginState = jsLoginState;
exports.jsSetInputAndNext = jsSetInputAndNext;
exports.jsExtractLoggedInUsername = jsExtractLoggedInUsername;
exports.jsReadHiddenCaptcha = jsReadHiddenCaptcha;
exports.jsInspectErpSession = jsInspectErpSession;
exports.jsConfirmMultipleLoginIfPrompted = jsConfirmMultipleLoginIfPrompted;
exports.PRELUDE = `
var __v=function(el){if(!el)return false;var s=window.getComputedStyle(el);if(s.display==='none'||s.visibility==='hidden')return false;var r=el.getBoundingClientRect();return !!(r.width||r.height);};
var __q=function(s){return document.querySelector(s);};
var __qa=function(s){return Array.prototype.slice.call(document.querySelectorAll(s));};
var __set=function(el,val){if(!el)return false;el.value=val;el.dispatchEvent(new Event('input',{bubbles:true}));el.dispatchEvent(new Event('change',{bubbles:true}));return true;};
`;
function pickVisible(varName) {
    return `var ${varName}=els.find(function(e){return __v(e);})||els[0];`;
}
function jsSetInput(selector, value) {
    return `(function(){${exports.PRELUDE}
var els=__qa(${JSON.stringify(selector)});
if(!els.length)return false;
${pickVisible("el")}
return __set(el,${JSON.stringify(value)});
})()`;
}
function jsClick(selector) {
    return `(function(){${exports.PRELUDE}
var els=__qa(${JSON.stringify(selector)});
if(!els.length)return false;
${pickVisible("el")}
el.click();
return true;
})()`;
}
function jsCheckCaptchaReady(imgSel, hiddenSel) {
    return `(function(){${exports.PRELUDE}
var domReady=document.readyState==='complete';
var img=__q(${JSON.stringify(imgSel)});
var src=img?(img.currentSrc||img.src||''):'';
var srcValid=!!(src&&src!=='about:blank'&&src.indexOf('data:image/svg')!==0);
var complete=!!(img&&img.complete);
var nw=img?(img.naturalWidth||0):0;
var hiddenEl=${hiddenSel ? `__q(${JSON.stringify(hiddenSel)})` : "null"};
var hiddenSynced=!hiddenEl||!!((hiddenEl.value||'').trim());
var ready=!!(domReady&&img&&complete&&nw>0&&srcValid);
var reason=!domReady?'dom_loading':!img?'captcha_img_missing':!srcValid?'captcha_src_invalid':(!complete||nw<=0)?'captcha_loading':'';
return JSON.stringify({ready:ready,complete:complete,naturalWidth:nw,srcValid:srcValid,domReady:domReady,hiddenSynced:hiddenSynced,reason:reason});
})()`;
}
function jsCaptchaDataUrl(selector, hiddenSel) {
    return `(function(){return new Promise(function(res){
var end=Date.now()+14000;
var toDataUrlViaFetch=function(src){
  try{
    fetch(src,{credentials:'include',cache:'no-store'}).then(function(r){
      if(!r.ok)throw new Error('http_'+r.status);
      return r.blob();
    }).then(function(b){
      if(!b||!b.size||b.type.indexOf('svg')>=0){res(null);return;}
      var fr=new FileReader();
      fr.onloadend=function(){res(typeof fr.result==='string'?fr.result:null);};
      fr.onerror=function(){res(null);};
      fr.readAsDataURL(b);
    }).catch(function(){res(null);});
  }catch(e){res(null);}
};
var tick=function(){
  if(document.readyState!=='complete'){
    if(Date.now()>end){res(null);return;}
    setTimeout(tick,200);return;
  }
  var img=document.querySelector(${JSON.stringify(selector)});
  var s=img?(img.currentSrc||img.src||''):'';
  var srcValid=!!(s&&s!=='about:blank'&&s.indexOf('data:image/svg')!==0);
  if(img&&srcValid&&img.complete&&img.naturalWidth>0){
    ${hiddenSel ? `var hc=document.querySelector(${JSON.stringify(hiddenSel)}); if(hc&&!(hc.value||'').trim()&&Date.now()<end-2500){setTimeout(tick,200);return;}` : ""}
    try{
      var c=document.createElement('canvas');
      c.width=img.naturalWidth;c.height=img.naturalHeight;
      var ctx=c.getContext('2d');ctx.fillStyle='#ffffff';ctx.fillRect(0,0,c.width,c.height);
      ctx.drawImage(img,0,0);
      var out=c.toDataURL('image/png');
      if(out&&out.length>64){res(out);return;}
    }catch(e){}
    if(s.indexOf('data:image/')===0){res(s);return;}
    toDataUrlViaFetch(s);return;
  }
  if(Date.now()>end){res(null);return;}
  setTimeout(tick,250);
};
tick();
});})()`;
}
function jsRefreshCaptcha(imgSel, btnSel, hiddenSel) {
    return `(function(){${exports.PRELUDE}return new Promise(function(res){
var img=__q(${JSON.stringify(imgSel)});
var old=img?(img.currentSrc||img.src||''):'';
var oldHidden=${hiddenSel ? `((__q(${JSON.stringify(hiddenSel)})||{}).value||'').trim()` : "''"};
var loaded=false;
var onLoad=function(){loaded=true;};
if(img)img.addEventListener('load',onLoad,{once:true});
var els=__qa(${JSON.stringify(btnSel)});
if(!els.length){res(false);return;}
${pickVisible("btn")}
btn.click();
var clickedAt=Date.now();
var end=clickedAt+10000;
var tick=function(){
  var cur=__q(${JSON.stringify(imgSel)});
  var curSrc=cur?(cur.currentSrc||cur.src||''):'';
  var srcValid=!!(curSrc&&curSrc!=='about:blank'&&curSrc.indexOf('data:image/svg')!==0);
  var curHidden=${hiddenSel ? `((__q(${JSON.stringify(hiddenSel)})||{}).value||'').trim()` : "''"};
  var changed=!!(cur!==img||curSrc!==old||loaded||(oldHidden&&curHidden&&curHidden!==oldHidden));
  var settled=Date.now()-clickedAt>=250;
  if(cur&&srcValid&&cur.complete&&cur.naturalWidth>0&&changed&&settled){res(true);return;}
  if(Date.now()>end){res(false);return;}
  setTimeout(tick,200);
};
setTimeout(tick,200);
});})()`;
}
function jsInstallHooks() {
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
const LOADERS = '#loader,#loading,#resultLoading,.loading-container,.loader,.loading,.blockUI,.blockOverlay,.spinner,[class*="loader"],[id*="loader"],[class*="spinner"]';
exports.STATE_FNS = `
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
function jsClearErrors() {
    return `(function(){${exports.PRELUDE}
var sels=${JSON.stringify(CLEARABLE)};
for(var i=0;i<sels.length;i++){var els=[];try{els=__qa(sels[i]);}catch(e){}
  els.forEach(function(el){if(!el.querySelector('input,select,textarea,button'))el.textContent='';});}
return true;
})()`;
}
function jsMessages() {
    return `(function(){${exports.PRELUDE}${exports.STATE_FNS}return __base({});})()`;
}
function jsLoginState() {
    return `(function(){${exports.PRELUDE}${exports.STATE_FNS}
var e=__q('.error-msg');
var idle=__idle();
return JSON.stringify({form:__loginForm(),ready:document.readyState==='complete',idle:idle,error:(e&&__v(e))?__txt(e):'',alerts:(window.__erpAlerts||[]).slice()});
})()`;
}
function jsSetInputAndNext(selector, value) {
    return `(function(){${exports.PRELUDE}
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
function jsExtractLoggedInUsername() {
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
function jsReadHiddenCaptcha(selector) {
    return `(function(){${exports.PRELUDE}
var el=__q(${JSON.stringify(selector)});
if(!el)return '';
return (el.value||'').trim();
})()`;
}
function jsInspectErpSession(imgSel, hiddenSel) {
    return `(function(){${exports.PRELUDE}${exports.STATE_FNS}
var href=(window.location&&window.location.href)?String(window.location.href):'';
var pathname=(window.location&&window.location.pathname)?String(window.location.pathname):'';
var search=(window.location&&window.location.search)?String(window.location.search):'';
var idle=__idle();
var signOut=__q('a[href="/Account/signout"]');
var hasForm=__loginForm();
var loginBtn=__q('button[value="Login"]');
var img=__q(${JSON.stringify(imgSel)});
var imgSrc=img?(img.currentSrc||img.src||''):'';
var srcValid=!!(imgSrc&&imgSrc!=='about:blank'&&imgSrc.indexOf('data:image/svg')!==0);
var captchaReady=!!(img&&img.complete&&(img.naturalWidth||0)>0&&srcValid);
var hc=__q(${JSON.stringify(hiddenSel)});
var hiddenCaptcha=hc?(hc.value||'').trim():'';
var e=__q('.error-msg');
var err=(e&&__v(e))?__txt(e):'';
var sw=__q('.sweet-alert.visible, .swal2-popup');
var swVis=!!(sw&&__v(sw));
var swText=swVis?__txt(sw):'';
var swConfirm=swVis?sw.querySelector('button.confirm, .swal2-confirm'):null;
var multiLogin=/already\\s+logged\\s+in|active\\s+session|another\\s+(?:device|browser|session)|terminate\\s+existing|continue\\s+login/i.test(swText+' '+err);
var fasEl=__q('li[id="2"]')||__q('li[accesskey="B"] a[name="FAS"]')||__q('a[name="FAS"]');
var fasVisible=!!(fasEl&&__v(fasEl));
var deMenu=__q('li.wf-20040 a, li[id="20040"] a')||__q('a[href*="/FAS/DayEndDetails/DayEndDetails"]');
var dayEndMenuVisible=!!(deMenu&&__v(deMenu));
var dayEndPageVisible=!!(__q('input[name="DayEndDate"], #DayEndDate')&&__q('#txtcashOB'));
var bodyTxt=((document.body&&document.body.innerText)||'').slice(0,1200);
var serverDown=/server\\s+error\\s+in\\s+\\x27\\/\\x27\\s+application|service\\s+unavailable|502\\s+bad\\s+gateway|503\\s+service|504\\s+gateway|runtime\\s+error/i.test(document.title+' '+bodyTxt);
var online=(typeof navigator!=='undefined'&&navigator.onLine===false)?false:true;
var isLoginUrl=/returnurl=|\\/account\\/login/i.test(pathname+search);
var loggedIn=!!signOut&&!hasForm;
var state='homepage_loading';
if(!online){state='network_unavailable';}
else if(serverDown){state='server_unavailable';}
else if(multiLogin){state='multiple_login_confirm';}
else if(err&&/invalid\\s+username|invalid\\s+password|incorrect\\s+password|wrong\\s+password|locked|blocked/i.test(err)){state='invalid_credentials';}
else if(loggedIn&&fasVisible){state='dashboard_available';}
else if(loggedIn){state='active_session';}
else if(hasForm&&!captchaReady&&idle.ready){state='captcha_loading';}
else if(hasForm){state='login_form';}
else if(isLoginUrl&&idle.ready){state='session_expired';}
else if(idle.ready&&!idle.loader){state='homepage_loading';}
return JSON.stringify({
  state:state,
  href:href,
  pathname:pathname,
  online:online,
  ready:idle.ready,
  loaderActive:!!(idle.jq||idle.net||idle.loader),
  loggedIn:loggedIn,
  hasForm:hasForm,
  hasLoginBtn:!!(loginBtn&&__v(loginBtn)),
  captchaReady:captchaReady,
  captchaComplete:!!(img&&img.complete),
  captchaWidth:img?(img.naturalWidth||0):0,
  hiddenCaptcha:hiddenCaptcha,
  fasVisible:fasVisible,
  dayEndMenuVisible:dayEndMenuVisible,
  dayEndPageVisible:dayEndPageVisible,
  multiLoginPrompt:multiLogin,
  swConfirmText:swConfirm?__txt(swConfirm):'',
  error:err,
  alerts:(window.__erpAlerts||[]).slice()
});
})()`;
}
function jsConfirmMultipleLoginIfPrompted() {
    return `(function(){${exports.PRELUDE}${exports.STATE_FNS}
var sw=__q('.sweet-alert.visible, .swal2-popup');
if(sw&&__v(sw)){
  var txt=__txt(sw);
  if(/already\\s+logged\\s+in|active\\s+session|another\\s+(?:device|browser|session)|terminate\\s+existing|continue\\s+login/i.test(txt)){
    var btn=sw.querySelector('button.confirm, .swal2-confirm');
    if(btn&&__v(btn)){btn.click();return JSON.stringify({confirmed:true,text:txt});}
  }
}
return JSON.stringify({confirmed:false});
})()`;
}
