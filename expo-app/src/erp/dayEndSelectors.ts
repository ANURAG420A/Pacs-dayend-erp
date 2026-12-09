export const DAY_END_SEL = {
  fasMenuPrimary: 'li[id="2"] a[name="FAS"], li[accesskey="B"] a[name="FAS"]',
  fasMenuAlt: 'a[name="FAS"]',
  dayEndMenuPrimary: 'li[id="20040"] a, li.wf-20040 a',
  dayEndMenuAlt: 'a[href*="/FAS/DayEndDetails/DayEndDetails"]',

  workingDateReadwrite: "#readwritefromdate input#DayEndDate",
  workingDateReadonly: "#readonlyfromdate input#DayEndDate",
  workingDateFallback: 'input[name="DayEndDate"], #DayEndDate',

  openingBalance: "#txtcashOB",
  receipts: "#txtReceipts",
  payments: "#txtPayments",
  closingBalance: "#txtClosingCashBalance",

  pendingGeneral: "#PendingVouchers, #txtPendingVouchers, input[name=PendingVouchers]",
  pendingSales: "#SalesPending",
  pendingPurchase: "#PurchasePending",
  pendingSalesReturn: "#SalesReturnPending",
  pendingPurchaseReturn: "#PurchaseReturnPending",

  noOfReceipts: "#NoOfReceipts",
  noOfPayments: "#NoOfPayments",
  openingAssets: "#txtAssetsTotalOpening",
  openingLiabilities: "#txtLiabilitiesTotalOpening",
  receiptTotal: "#txtReceiptTotal",
  paymentTotal: "#txtPaymentTotal",
  closingAssets: "#txtTotalAssets",
  closingLiabilities: "#txtTotalLiabilities",

  isDenamination: "#isdenamination",
  denominationTotal: "#objDenominationDTO_Total",
  insuranceNoteRow: "#note",

  executeButton: "#btnexecuteprocess",
  showDialogButton: "#btnshowdialog",
  monitorModal: "#divdayendmonitor",
  monitorTable: "#tbldemonitor",
  monitorStatusLink: "#btnstatus",
  monitorCompletedLabel: "#lblcompletedmsg",
  monitorCloseButton: "#btnclosefooter",

  hangfireModal: "#divDayEndDetails",
  hangfireTable: "#tblstatus",
  hangfireCompletedLabel: "#lblcompletedmsgday",
  hangfireCloseButton: "#btnclosefooterday",

  sweetAlertVisible: ".sweet-alert.showSweetAlert.visible, .sweet-alert.visible",
  sweetAlertConfirm: "button.confirm",
  sweetAlertCancel: "button.cancel",

  modalSuccess: "#modal-success",
  modalInfo: "#modal-info",
  modalDanger: "#modal-danger",
  modalWarning: "#modal-warning",
  modalValidation: "#modal-validationalert",
} as const;
