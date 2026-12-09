import { DAY_END_SEL } from "./dayEndSelectors";
import { PRELUDE, STATE_FNS } from "./injectedJs";

export function jsClickFasMenu(): string {
  return `(function(){${PRELUDE}
var el=__q(${JSON.stringify(DAY_END_SEL.fasMenuPrimary)})||__q(${JSON.stringify(DAY_END_SEL.fasMenuAlt)});
if(!el||!__v(el))return JSON.stringify({ok:false});
el.click();
return JSON.stringify({ok:true});
})()`;
}

export function jsIsDayEndMenuAvailable(): string {
  return `(function(){${PRELUDE}
var el=__q(${JSON.stringify(DAY_END_SEL.dayEndMenuPrimary)})||__q(${JSON.stringify(DAY_END_SEL.dayEndMenuAlt)});
return !!(el&&__v(el));
})()`;
}

export function jsClickDayEndMenu(): string {
  return `(function(){${PRELUDE}
var el=__q(${JSON.stringify(DAY_END_SEL.dayEndMenuPrimary)})||__q(${JSON.stringify(DAY_END_SEL.dayEndMenuAlt)});
if(!el||!__v(el))return JSON.stringify({ok:false});
el.click();
return JSON.stringify({ok:true,href:el.getAttribute('href')||''});
})()`;
}

export function jsIsDayEndPageReady(): string {
  return `(function(){${PRELUDE}${STATE_FNS}
var d=__q(${JSON.stringify(DAY_END_SEL.workingDateFallback)});
var ob=__q(${JSON.stringify(DAY_END_SEL.openingBalance)});
var cl=__q(${JSON.stringify(DAY_END_SEL.closingBalance)});
var idle=__idle();
return JSON.stringify({loginForm:__loginForm(),ready:!!(d&&ob&&cl&&idle.ready&&!idle.jq&&!idle.net&&!idle.loader)});
})()`;
}

export function jsExtractDayEndData(): string {
  return `(function(){${PRELUDE}${STATE_FNS}
var readField=function(sel){
  var els=__qa(sel);
  if(!els.length)return null;
  var el=els.find(function(e){return __v(e);})||els[0];
  var tag=(el.tagName||'').toUpperCase();
  if(tag==='SELECT'){
    var opt=el.options&&el.options[el.selectedIndex];
    return opt?(opt.value||opt.textContent||''):'';
  }
  if(tag==='INPUT'||tag==='TEXTAREA'){
    return el.value!=null?String(el.value):'';
  }
  return __txt(el);
};
var readDate=function(){
  var rw=__q(${JSON.stringify(DAY_END_SEL.workingDateReadwrite)});
  if(rw&&__v(rw)&&rw.value)return rw.value;
  var ro=__q(${JSON.stringify(DAY_END_SEL.workingDateReadonly)});
  if(ro&&__v(ro)&&ro.value)return ro.value;
  return readField(${JSON.stringify(DAY_END_SEL.workingDateFallback)});
};
var knownPending=['txtPendingVouchers','PendingVouchers','SalesPending','PurchasePending','SalesReturnPending','PurchaseReturnPending'];
var extraPending={};
__qa('input[id*="Pending"],input[name*="Pending"]').forEach(function(el){
  var key=(el.id||el.name||'').trim();
  if(!key||knownPending.indexOf(key)>=0)return;
  extraPending[key]=el.value!=null?String(el.value):null;
});
var noteEl=__q(${JSON.stringify(DAY_END_SEL.insuranceNoteRow)});
var noteText=(noteEl&&__v(noteEl))?__txt(noteEl).replace(/^note\\s*:?\\s*/i,''):null;
var denomFlag=(readField(${JSON.stringify(DAY_END_SEL.isDenamination)})||'').trim().toUpperCase();
var btns=__qa('[id="btnexecuteprocess"]');
var byId=document.getElementById('btnexecuteprocess');
var btn=(byId&&__v(byId))?byId:(btns.find(function(e){return __v(e);})||byId||btns[0]||__q(${JSON.stringify(DAY_END_SEL.executeButton)}));
var btnPresent=!!btn;
var btnVisible=!!(btn&&__v(btn));
var btnEnabled=!!(btn&&btnVisible&&!btn.disabled&&!btn.hasAttribute('disabled')&&!btn.classList.contains('disabled')&&btn.getAttribute('aria-disabled')!=='true');
return JSON.stringify({
  loginForm:__loginForm(),
  pageLoaded:!!(__q(${JSON.stringify(DAY_END_SEL.workingDateFallback)})&&__q(${JSON.stringify(DAY_END_SEL.openingBalance)})),
  workingDate:readDate(),
  openingBalance:readField(${JSON.stringify(DAY_END_SEL.openingBalance)}),
  receipts:readField(${JSON.stringify(DAY_END_SEL.receipts)}),
  payments:readField(${JSON.stringify(DAY_END_SEL.payments)}),
  closingBalance:readField(${JSON.stringify(DAY_END_SEL.closingBalance)}),
  pendingGeneral:readField(${JSON.stringify(DAY_END_SEL.pendingGeneral)}),
  pendingSales:readField(${JSON.stringify(DAY_END_SEL.pendingSales)}),
  pendingPurchase:readField(${JSON.stringify(DAY_END_SEL.pendingPurchase)}),
  pendingSalesReturn:readField(${JSON.stringify(DAY_END_SEL.pendingSalesReturn)}),
  pendingPurchaseReturn:readField(${JSON.stringify(DAY_END_SEL.pendingPurchaseReturn)}),
  additionalPending:extraPending,
  noOfReceipts:readField(${JSON.stringify(DAY_END_SEL.noOfReceipts)}),
  noOfPayments:readField(${JSON.stringify(DAY_END_SEL.noOfPayments)}),
  openingAssets:readField(${JSON.stringify(DAY_END_SEL.openingAssets)}),
  openingLiabilities:readField(${JSON.stringify(DAY_END_SEL.openingLiabilities)}),
  closingAssets:readField(${JSON.stringify(DAY_END_SEL.closingAssets)}),
  closingLiabilities:readField(${JSON.stringify(DAY_END_SEL.closingLiabilities)}),
  isDenominationRequired:denomFlag==='Y',
  denominationTotal:readField(${JSON.stringify(DAY_END_SEL.denominationTotal)}),
  insuranceNote:noteText||null,
  erpButtonPresent:btnPresent,
  erpButtonVisible:btnVisible,
  erpButtonEnabled:btnEnabled
});
})()`;
}

export function jsClickExecuteDayEndButton(): string {
  return `(function(){${PRELUDE}
var byId=document.getElementById('btnexecuteprocess');
var btns=__qa('[id="btnexecuteprocess"]');
var btn=(byId&&__v(byId))?byId:(btns.find(function(e){return __v(e);})||byId||btns[0]||null);
if(!btn && typeof document.evaluate==='function'){
  try{
    btn=document.evaluate("//a[@id='btnexecuteprocess']",document,null,XPathResult.FIRST_ORDERED_NODE_TYPE,null).singleNodeValue;
  }catch(e){}
}
if(!btn)return JSON.stringify({ok:false,error:'dayend_button_missing'});
if(!__v(btn))return JSON.stringify({ok:false,error:'dayend_button_not_visible'});
var cs=window.getComputedStyle(btn);
if(btn.disabled||btn.hasAttribute('disabled')||btn.classList.contains('disabled')||btn.getAttribute('aria-disabled')==='true'||cs.pointerEvents==='none'){
  return JSON.stringify({ok:false,error:'dayend_button_disabled'});
}
try{btn.scrollIntoView({block:'center',inline:'center'});}catch(e){}
if(btn===byId&&document.getElementById('btnexecuteprocess')){
  document.getElementById('btnexecuteprocess').click();
}else{
  btn.click();
}
return JSON.stringify({ok:true});
})()`;
}

export function jsInspectDayEndDialogs(): string {
  return `(function(){${PRELUDE}${STATE_FNS}
var sw=__q('.sweet-alert.visible, .swal2-popup');
var swObj={visible:false,title:'',text:'',hasCancel:false,confirmText:'',errorIcon:false};
if(sw&&__v(sw)){
  var h2=sw.querySelector('h2, .swal2-title');
  var p=sw.querySelector('p, .swal2-html-container, .swal2-content');
  var cBtn=sw.querySelector('button.cancel, .swal2-cancel');
  var okBtn=sw.querySelector('button.confirm, .swal2-confirm');
  swObj={
    visible:true,
    title:h2?__txt(h2):'',
    errorIcon:!!Array.from(sw.querySelectorAll(".sa-error,.swal2-error")).find(function(e){return __v(e);}),
    text:p?__txt(p):'',
    hasCancel:!!(cBtn&&__v(cBtn)),
    confirmText:okBtn&&__v(okBtn)?__txt(okBtn):''
  };
}
var bsModal={visible:false,id:'',title:'',body:''};
var modalIds=['#modal-danger','#modal-warning','#modal-validationalert','#modal-info','#modal-success'];
for(var i=0;i<modalIds.length;i++){
  var m=__q(modalIds[i]);
  if(m&&(__v(m)||m.classList.contains('in')||m.classList.contains('show'))){
    var mt=m.querySelector('.modal-title');
    var mb=m.querySelector('.modal-body');
    bsModal={visible:true,id:modalIds[i],title:mt?__txt(mt):'',body:mb?__txt(mb):''};
    break;
  }
}
var mon=__q(${JSON.stringify(DAY_END_SEL.monitorModal)});
var monVisible=!!(mon&&(__v(mon)||mon.classList.contains('in')||mon.classList.contains('show')));
var monClose=__q(${JSON.stringify(DAY_END_SEL.monitorCloseButton)});
var monStatus=__q(${JSON.stringify(DAY_END_SEL.monitorStatusLink)});
var monLbl=__q(${JSON.stringify(DAY_END_SEL.monitorCompletedLabel)});
var monTbl=__q(${JSON.stringify(DAY_END_SEL.monitorTable)});
var monCloseVisible=!!(monVisible&&monClose&&__v(monClose));
var monCompletedText=monLbl&&__v(monLbl)?__txt(monLbl):'';
var monTableText=monTbl?__txt(monTbl):'';
var monCombined=(monCompletedText+' '+monTableText).trim();
var monHasFailure=/\\b(failed|error\\s+occurred|exception|aborted)\\b/i.test(monCombined);
var monIsCompleted=monVisible&&(monCloseVisible&&!(monStatus&&__v(monStatus))||/all\\s+the\\s+day\\s+end\\s+services\\s+(is|are)\\s+completed/i.test(monCompletedText));

var hf=__q(${JSON.stringify(DAY_END_SEL.hangfireModal)});
var hfVisible=!!(hf&&(__v(hf)||hf.classList.contains('in')||hf.classList.contains('show')));
var hfClose=__q(${JSON.stringify(DAY_END_SEL.hangfireCloseButton)});
var hfLbl=__q(${JSON.stringify(DAY_END_SEL.hangfireCompletedLabel)});
var hfTbl=__q(${JSON.stringify(DAY_END_SEL.hangfireTable)});

return JSON.stringify({
  loginForm:__loginForm(),
  idle:__idle(),
  alerts:(window.__erpAlerts||[]).slice(),
  sweetAlert:swObj,
  bootstrapModal:bsModal,
  monitor:{
    visible:monVisible,
    closeVisible:monCloseVisible,
    statusLinkVisible:!!(monVisible&&monStatus&&__v(monStatus)),
    completedText:monCompletedText,
    tableText:monTableText,
    hasFailure:monHasFailure,
    isCompleted:monIsCompleted
  },
  hangfire:{
    visible:hfVisible,
    closeVisible:!!(hfVisible&&hfClose&&__v(hfClose)),
    completedText:hfLbl&&__v(hfLbl)?__txt(hfLbl):'',
    tableText:hfTbl?__txt(hfTbl):''
  }
});
})()`;
}

export function jsClickSweetAlertConfirm(expected: "Yes" | "OK", expectedMessage: string): string {
  return `(function(){${PRELUDE}${STATE_FNS}
var sw=__q('.sweet-alert.visible, .swal2-popup');
if(!sw||!__v(sw))return false;
var btn=sw.querySelector('button.confirm, .swal2-confirm');
if(!btn||!__v(btn)||__txt(btn).toLowerCase()!==${JSON.stringify(expected.toLowerCase())})return false;
var message=[__txt(sw.querySelector('h2, .swal2-title')),__txt(sw.querySelector('p, .swal2-html-container, .swal2-content'))].filter(Boolean).join(' ').trim();
if(message!==${JSON.stringify(expectedMessage)})return false;
btn.click();
return true;
})()`;
}

export function jsClickBootstrapModalOk(modalId: string): string {
  return `(function(){${PRELUDE}
var m=__q(${JSON.stringify(modalId)});
if(!m)return false;
var btn=m.querySelector('button');
if(!btn)return false;
btn.click();
return true;
})()`;
}

export function jsPollDayEndMonitorStatus(): string {
  return `(function(){${PRELUDE}
var link=__q(${JSON.stringify(DAY_END_SEL.monitorStatusLink)});
if(!link||!__v(link))return false;
link.click();
return true;
})()`;
}

export function jsCloseDayEndMonitor(hangfire = false): string {
  return `(function(){${PRELUDE}
var btn=__q(${JSON.stringify(hangfire ? DAY_END_SEL.hangfireCloseButton : DAY_END_SEL.monitorCloseButton)});
if(!btn||!__v(btn))return false;
btn.click();
return true;
})()`;
}

import monitorRuntime from "./monitorRuntime.json";
export const jsInstallDayEndMonitor = () => monitorRuntime.install;
export function jsReadDayEndMonitor(): string {
  return "(function(){var m=window.__pacsMonitor;return JSON.stringify(m?{busy:m.busy,last:m.last}:null)})()";
}
export function jsReadExecutionKind(): string {
  return "(function(){var e=document.querySelector('#btnexecuteprocess');return e&&/ExecuteDayEndProcessHangfire/i.test(e.getAttribute('onclick')||'')?'hangfire':'normal'})()";
}
export function jsReadOnlyMonitor(kind: "normal" | "hangfire", date: string, click = false): string {
  return `(function(){return !!window.__pacsMonitor&&window.__pacsMonitor.poll(${JSON.stringify(kind)},${JSON.stringify(date)},${click})})()`;
}
