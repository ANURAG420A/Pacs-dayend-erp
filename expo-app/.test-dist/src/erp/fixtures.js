"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.LOGIN_FIXTURE_HTML = void 0;
exports.buildDayEndFixtureHtml = buildDayEndFixtureHtml;
exports.LOGIN_FIXTURE_HTML = `<!DOCTYPE html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Test ERP - Login</title></head>
<body style="font-family:Arial;max-width:480px;margin:40px auto;padding:0 16px;">
<div style="background:#FFF7CC;border:1px solid #F59E0B;padding:8px 12px;border-radius:8px;margin-bottom:16px;">TEST MODE — captcha: <b id="curcaptcha">1234</b></div>
<form id="loginform" onsubmit="return false;">
  <div class="error-msg" id="errmsg" style="display:none;color:#B91C1C;padding:8px;background:#FEE2E2;border-radius:6px;margin-bottom:12px;"></div>
  <label>Username</label><br/>
  <input type="text" id="UserName" style="width:100%;padding:8px;margin:4px 0 12px;"/><br/>
  <input type="text" id="Password" style="display:none;"/><br/>
  <label>Password</label><br/>
  <input type="password" id="Password" style="width:100%;padding:8px;margin:4px 0 12px;"/><br/>
  <label>Language</label><br/>
  <select id="Language" style="padding:8px;margin:4px 0 12px;"><option value="en-GB">English</option><option value="hi-IN">Hindi</option></select><br/>
  <label>Login date</label><br/>
  <input type="text" id="LoginDataTime" value="06/12/2026" style="padding:8px;margin:4px 0 12px;"/><br/>
  <label>CAPTCHA</label><br/>
  <img id="imgcapt" alt="captcha" src="" style="border:1px solid #ccc;display:block;margin:6px 0;"/><br/>
  <input id="Captcha" name="Captcha" type="hidden" value="1234"/>
  <button type="button" id="btnResend" onclick="regen()" style="padding:6px 12px;">Refresh CAPTCHA</button><br/>
  <input type="text" id="ValidateCaptcha" style="padding:8px;margin:8px 0;width:60%;"/><br/>
  <button type="button" value="Login" onclick="ValidateAndLogin()" style="padding:10px 24px;">Login</button>
</form>
<div id="dashboard" style="display:none;padding:12px;">
  <ul>
    <li class="userNameDropdown">
      <a class="dropdown-toggle" href="#">PACS_TEST_USER</a>
      <ul><li><a href="/Account/signout">Sign Out</a></li></ul>
    </li>
  </ul>
  <ul>
    <li id="2" accesskey="B">
      <a href="#" id="2" name="FAS" onclick="showFas(event)">FAS</a>
      <ul id="fasMenu" style="display:none;">
        <li id="20040" class="wf-20040">
          <a href="../FAS/DayEndDetails/DayEndDetails?formid=20040&moduleid=2" onclick="openDayEnd(event)">Day End</a>
        </li>
      </ul>
    </li>
  </ul>
</div>
<script>
var code='1234';
function img(c){var cv=document.createElement('canvas');cv.width=120;cv.height=40;var x=cv.getContext('2d');x.fillStyle='#eeeeee';x.fillRect(0,0,120,40);x.fillStyle='#333333';x.font='24px monospace';x.fillText(c,24,29);return cv.toDataURL('image/png');}
document.getElementById('imgcapt').src=img(code);
function regen(){code=String(Math.floor(1000+Math.random()*9000));document.getElementById('imgcapt').src=img(code);document.getElementById('Captcha').value=code;document.getElementById('curcaptcha').textContent=code;}
function ValidateAndLogin(){
 var u=document.getElementById('UserName').value;
 var p=document.querySelector('input#Password[type="password"]').value;
 var c=document.getElementById('ValidateCaptcha').value;
 var e=document.getElementById('errmsg');
 if(!u||!p){e.style.display='block';e.textContent='Invalid username or password';return;}
 if(c!==code){e.style.display='block';e.textContent='Invalid CAPTCHA';return;}
 e.style.display='none';
 document.getElementById('loginform').style.display='none';
 document.getElementById('dashboard').style.display='block';
 document.querySelector('.dropdown-toggle').textContent=u.trim();
}
function showFas(ev){ev.preventDefault();document.getElementById('fasMenu').style.display='block';}
function openDayEnd(ev){ev.preventDefault();window.location.hash='#dayend-requested';}
</script></body></html>`;
function buildDayEndFixtureHtml(opts = {}) {
    const workingDate = opts.workingDate ?? "2026-12-06";
    const pendingGeneral = opts.pendingGeneral ?? "0";
    const denom = opts.denominationRequired ? "Y" : "N";
    const parts = workingDate.split("-");
    const ddMMyyyy = parts.length === 3 ? `${parts[2]}-${parts[1]}-${parts[0]}` : "06-12-2026";
    const btnStyle = pendingGeneral !== "0" ? 'style="display:none;"' : "";
    return `<!DOCTYPE html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Test ERP - Day End</title></head>
<body style="font-family:Arial;max-width:600px;margin:20px auto;padding:0 16px;">
<div style="background:#FFF7CC;border:1px solid #F59E0B;padding:8px 12px;border-radius:8px;margin-bottom:12px;">TEST MODE — Day End Fixture</div>
<ul>
  <li class="userNameDropdown">
    <a class="dropdown-toggle" href="#">PACS_TEST_USER</a>
    <ul><li><a href="/Account/signout">Sign Out</a></li></ul>
  </li>
</ul>
<div class="page-body" id="pageBodyId">
  <div id="readwritefromdate" style="display:none;">
    <input id="DayEndDate" name="DayEndDate" type="date" value="${workingDate}"/>
  </div>
  <div id="readonlyfromdate">
    <input id="DayEndDate" name="DayEndDate" readonly="readonly" type="date" value="${workingDate}"/>
  </div>
  <a href="#divcontrols" class="btn btn-default" onclick="ExecuteDayEndProcess(this);" id="btnexecuteprocess" ${btnStyle}>Day End</a>
  <a href="#divcontrols" style="display:none;" id="btnshowdialog" onclick="openMonitor()">Day End</a>
  <input id="txtPendingVouchers" name="PendingVouchers" readonly value="${pendingGeneral}"/>
  <input id="SalesPending" name="SalesPending" readonly value="0"/>
  <input id="PurchasePending" name="PurchasePending" readonly value="0"/>
  <input id="PurchaseReturnPending" name="PurchaseReturnPending" readonly value="0"/>
  <input id="SalesReturnPending" name="SalesReturnPending" readonly value="0"/>
  <input id="txtcashOB" name="OpeningCashBalance" readonly value="112238.00"/>
  <input id="txtReceipts" name="ReceiptAmount" readonly value="0"/>
  <input id="NoOfReceipts" name="NoOfReceipts" readonly value="0"/>
  <input id="txtPayments" name="PaymentAmount" readonly value="0"/>
  <input id="NoOfPayments" name="NoOfPayments" readonly value="0"/>
  <input id="txtClosingCashBalance" name="ClosingCashBalance" readonly value="112238.00"/>
  <input id="txtAssetsTotalOpening" name="AssetsTotalOpening" readonly value="66467525.37"/>
  <input id="txtLiabilitiesTotalOpening" name="LiabilitiesTotalOpening" readonly value="66467525.37"/>
  <input id="txtTotalAssets" name="TotalAssets" readonly value="277232460.60"/>
  <input id="txtTotalLiabilities" name="TotalLiabilities" readonly value="277232460.60"/>
  <input id="isdenamination" name="isdenamination" type="hidden" value="${denom}"/>
  <input id="objDenominationDTO_Total" name="objDenominationDTO.Total" readonly value=""/>
  <div id="note" style="display:none;"><label>Cash balance cannot exceed insurance limit amount</label></div>
</div>
<div id="divdayendmonitor" class="modal" style="display:none;border:1px solid #333;padding:16px;margin-top:12px;">
  <table id="tbldemonitor"><tbody></tbody></table>
  <label id="lblcompletedmsg" style="display:none;color:green;"></label>
  <button type="button" id="btnclosefooter" style="display:none;" onclick="closeMonitor()">Close</button>
  <a id="btnstatus" onclick="getAllMessages();" href="#">Click here to view the status</a>
</div>
<div class="sweet-alert" id="swal" style="display:none;position:fixed;top:25%;left:10%;right:10%;background:#fff;border:1px solid #999;padding:16px;text-align:center;">
  <h2></h2><p></p>
  <button class="cancel" style="display:none;" onclick="closeSwal(false)">No</button>
  <button class="confirm" onclick="closeSwal(true)">OK</button>
</div>
<script>
window.jQuery={active:0};
var swalCb=null;
var pollCount=0;
function showSwal(title,hasCancel,cb){
  var e=document.getElementById('swal');
  e.querySelector('h2').innerHTML=title;
  var c=e.querySelector('button.cancel');
  var ok=e.querySelector('button.confirm');
  c.style.display=hasCancel?'inline-block':'none';
  ok.textContent=hasCancel?'Yes':'OK';
  e.className='sweet-alert showSweetAlert visible';
  e.style.display='block';
  swalCb=cb||null;
}
function closeSwal(ok){
  var e=document.getElementById('swal');
  e.className='sweet-alert hideSweetAlert';
  e.style.display='none';
  var cb=swalCb;swalCb=null;
  if(cb)cb(ok);
}
function ExecuteDayEndProcess(){
  var denom=document.getElementById('isdenamination').value;
  var dTot=document.getElementById('objDenominationDTO_Total').value||'0';
  var cl=document.getElementById('txtClosingCashBalance').value||'0';
  if(denom==='Y' && Number(cl).toFixed(0)!==Number(dTot).toFixed(0)){
    showSwal('Enter Correct Denomination Details',false);
    return;
  }
  showSwal('Are you sure you want to perform Day End for <b style="color:black;">${ddMMyyyy}</b> ?',true,function(isConfirm){
    if(!isConfirm)return;
    window.jQuery.active++;
    setTimeout(function(){
      window.jQuery.active--;
      showSwal('Day End Process is initialized',false);
      openMonitor();
    },700);
  });
}
function openMonitor(){
  var m=document.getElementById('divdayendmonitor');
  m.className='modal in';
  m.style.display='block';
}
function getAllMessages(){
  pollCount++;
  var lbl=document.getElementById('lblcompletedmsg');
  var btn=document.getElementById('btnclosefooter');
  var st=document.getElementById('btnstatus');
  if(pollCount<2){
    lbl.style.display='block';
    lbl.textContent='Please wait until day end process is completed...';
    return;
  }
  lbl.style.display='block';
  lbl.textContent='All the day end services is completed. Please click on Close button to close. ';
  btn.style.display='inline-block';
  st.style.display='none';
  window.top.postMessage(JSON.stringify({__fixtureDayEndDone:true}),'*');
  showSwal('Day ended successfully',false);
}
function closeMonitor(){document.getElementById('divdayendmonitor').style.display='none';}
</script></body></html>`;
}
