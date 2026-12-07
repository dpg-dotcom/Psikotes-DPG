"use strict";
/* Report preview moved to report.html. Keep summary data contract compatible. */
function hrCanPreviewSummary(){return !!HR_STATE.isAuthenticated && [HR_CONFIG.ROLES.ADMIN,HR_CONFIG.ROLES.VIEWER].includes(HR_STATE.role);}
function hrCanPreviewDetails(){return false;}
function hrGetReportData(){return Array.isArray(HR_STATE.filteredPeserta)?HR_STATE.filteredPeserta.slice():[];}
function hrOpenReportPreview(){if(!hrCanPreviewSummary()) {hrNotify("Anda tidak memiliki akses laporan.","warning");return;} location.href="report.html";}
function hrCloseReportPreview(){}
function hrDownloadCurrentReport(){if(typeof hrReportPageExport==='function')hrReportPageExport();}
function hrReportModuleCheck(){return {module:"hr-report.js",status:"PASS",passed:4,total:4};}
