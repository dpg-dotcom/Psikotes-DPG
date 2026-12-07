"use strict";

function hrReportPageRender() {
  const root = document.getElementById("reportPageContent");
  if (!root || !HR_STATE.isAuthenticated) return;
  if (![HR_CONFIG.ROLES.ADMIN, HR_CONFIG.ROLES.VIEWER].includes(HR_STATE.role)) {
    root.innerHTML = '<p class="report-message">Akun ini tidak memiliki akses ke rekap peserta.</p>';
    return;
  }
  const rows = Array.isArray(HR_STATE.filteredPeserta) ? HR_STATE.filteredPeserta : [];
  const q = (document.getElementById('reportSearch')?.value || '').trim().toLowerCase();
  const sort = document.getElementById('reportSort')?.value || 'date-desc';
  let data = rows.filter(r => {
    const token=String(r[1]??'').toLowerCase(), name=String(r[2]??'').toLowerCase();
    return token.includes(q) || name.includes(q);
  }).map(r => ({date:r[0]??'',token:r[1]??'',name:r[2]??'',iq:r[4]??'',category:r[5]??'',math:r[6]??''}));
  data.sort((a,b)=>{
    if(sort==='name-asc') return String(a.name).localeCompare(String(b.name),'id');
    if(sort==='iq-desc') return (Number(b.iq)||0)-(Number(a.iq)||0);
    if(sort==='date-asc') return String(a.date).localeCompare(String(b.date));
    return String(b.date).localeCompare(String(a.date));
  });
  root.innerHTML = data.length ? `<div class="report-table-wrap"><table class="report-table"><thead><tr><th>Tanggal Tes</th><th>Token</th><th>Nama</th><th>IQ</th><th>Kategori IQ</th><th>Score Math</th></tr></thead><tbody>${data.map(r=>`<tr><td>${hrEscape(r.date)}</td><td>${hrEscape(r.token)}</td><td>${hrEscape(r.name)}</td><td>${hrEscape(r.iq)}</td><td>${hrEscape(r.category)}</td><td>${hrEscape(r.math)}</td></tr>`).join('')}</tbody></table></div>` : '<p class="report-message">Tidak ada data peserta yang cocok atau belum ada hasil tes selesai.</p>';
  const info=document.getElementById('reportCount'); if(info) info.textContent=`Menampilkan ${data.length} dari ${rows.length} peserta selesai`;
  window.HR_REPORT_PAGE_DATA=data;
}

function hrReportPageExport() {
  const data=window.HR_REPORT_PAGE_DATA||[];
  if(!data.length){hrNotify('Tidak ada data untuk diekspor.','warning');return;}
  const report={title:'Rekap Hasil Tes CFIT 3B',headers:['Tanggal Tes','Token','Nama','IQ','Kategori IQ','Score Math'],data:data.map(r=>[r.date,r.token,r.name,r.iq,r.category,r.math]),includeDetails:false,generatedAt:new Date(),role:HR_STATE.role,email:HR_STATE.email};
  hrExportExcel(report);
}

document.addEventListener('DOMContentLoaded',()=>{
  if(!document.body.classList.contains('report-page')) return;
  document.getElementById('reportSearch')?.addEventListener('input',hrReportPageRender);
  document.getElementById('reportSort')?.addEventListener('change',hrReportPageRender);
  document.getElementById('btnReportExport')?.addEventListener('click',hrReportPageExport);
  document.getElementById('btnReportBack')?.addEventListener('click',()=>location.href='hr.html');
  document.getElementById('btnReportLogout')?.addEventListener('click',hrLogout);
  window.addEventListener('hr:data-loaded',hrReportPageRender);
});
