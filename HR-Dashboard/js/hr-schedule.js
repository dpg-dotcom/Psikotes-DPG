"use strict";

const HR_SCHEDULE_STATE={items:[],participants:[],selectedDate:null,selectedScheduleId:null,currentSchedule:null,month:new Date(new Date().getFullYear(),new Date().getMonth(),1),selectedIds:new Set()};

function hrScheduleCanRead(){return HR_STATE.isAuthenticated&&hrHasPermission("schedule.read")&&HR_STATE.idToken;}
function hrScheduleCanWrite(){return HR_STATE.isAuthenticated&&hrIsAdmin()&&hrHasPermission("schedule.write")&&HR_STATE.idToken;}
function hrScheduleDateKey(v){const s=String(v||"");if(/^\d{4}-\d{2}-\d{2}$/.test(s))return s;const d=new Date(v);return Number.isNaN(d.getTime())?"":`${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,"0")}-${String(d.getDate()).padStart(2,"0")}`;}
function hrScheduleNotify(msg){const el=$("scheduleMessage");if(el)el.textContent=msg||"";}
async function hrScheduleLoad(){if(!hrScheduleCanRead())return;try{const [s,p]=await Promise.all([hrApiRequest(HR_CONFIG.ACTIONS.SCHEDULES,{idToken:HR_STATE.idToken}),hrApiRequest(HR_CONFIG.ACTIONS.PARTICIPANTS,{idToken:HR_STATE.idToken})]);if(!s.ok)throw new Error(s.msg||s.error||"Gagal memuat jadwal.");if(!p.ok)throw new Error(p.msg||p.error||"Gagal memuat peserta.");HR_SCHEDULE_STATE.items=Array.isArray(s.data)?s.data:[];HR_SCHEDULE_STATE.participants=Array.isArray(p.data)?p.data:[];hrScheduleRender();}catch(e){hrScheduleNotify(e.message);}}

function hrScheduleRender() {
  hrScheduleRenderCalendar();
  hrScheduleRenderList();

  const canWrite = hrScheduleCanWrite();

  const admin = $("scheduleAdminActions");
  if (admin) admin.hidden = !canWrite;

  const viewerNote = $("scheduleViewerNote");
  if (viewerNote) viewerNote.hidden = canWrite;

  // Total jadwal
  const scheduleTotal = $("totalJadwal");
  if (scheduleTotal) {
    scheduleTotal.textContent =
      String(HR_SCHEDULE_STATE.items.length);
  }

  // Data peserta
  const completed = Array.isArray(HR_STATE.peserta)
    ? HR_STATE.peserta.length
    : 0;

  const totalMaster = HR_SCHEDULE_STATE.participants.length;

  const pending = Math.max(0, totalMaster - completed);

  // Jumlah peserta selesai / total master
  const totalElement = $("totalPeserta");

  if (totalElement) {
    totalElement.textContent =
      `${completed.toLocaleString("id-ID")} / ${totalMaster.toLocaleString("id-ID")}`;
  }

  // Persentase penyelesaian
  const percentage = totalMaster > 0
    ? Math.min(100, (completed / totalMaster) * 100)
    : 0;

  const percentText = percentage.toLocaleString("id-ID", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2
  });

  const progressText = $("summaryProgressText");
  if (progressText) {
    progressText.textContent =
      `${pending.toLocaleString("id-ID")} peserta belum ujian`;
  }

  const progressPercent = $("summaryProgressPercent");
  if (progressPercent) {
    progressPercent.textContent = `${percentText}%`;
  }

  const progressBar = $("summaryProgressBar");
  if (progressBar) {
    progressBar.style.width = `${percentage}%`;
  }

  const progressTrack = $("summaryProgressTrack");
  if (progressTrack) {
    progressTrack.setAttribute(
      "aria-valuenow",
      percentage.toFixed(2)
    );
  }

  // Kartu peserta sudah tes
  const completedElement = $("pesertaSudahTes");
  if (completedElement) {
    completedElement.textContent =
      completed.toLocaleString("id-ID");
  }

  // Kartu peserta belum tes
  const pendingElement = $("pesertaBelumTes");
  if (pendingElement) {
    pendingElement.textContent =
      pending.toLocaleString("id-ID");
  }
}
function hrScheduleRenderCalendar(){const host=$("scheduleCalendarDays"),label=$("scheduleMonthLabel");if(!host||!label)return;const m=HR_SCHEDULE_STATE.month,y=m.getFullYear(),mo=m.getMonth();label.textContent=m.toLocaleDateString("id-ID",{month:"long",year:"numeric"});const first=new Date(y,mo,1),start=new Date(y,mo,1-((first.getDay()+6)%7)),today=hrScheduleDateKey(new Date());const dates=new Set(HR_SCHEDULE_STATE.items.map(x=>hrScheduleDateKey(x.tanggalTes)));let out="";for(let i=0;i<42;i++){const d=new Date(start);d.setDate(start.getDate()+i);const key=hrScheduleDateKey(d),cls=[d.getMonth()!==mo?"is-outside":"",key===today?"is-today":"",dates.has(key)?"has-schedule":"",key===HR_SCHEDULE_STATE.selectedDate?"is-selected":""].filter(Boolean).join(" ");out+=`<button type="button" class="schedule-day ${cls}" data-schedule-date="${key}">${d.getDate()}</button>`;}host.innerHTML=out;}
function hrScheduleRenderList(){const host=$("scheduleList"),count=$("scheduleCount"),label=$("scheduleSelectedDate");if(!host)return;const selected=HR_SCHEDULE_STATE.selectedDate;const rows=HR_SCHEDULE_STATE.items.filter(x=>!selected||hrScheduleDateKey(x.tanggalTes)===selected);if(count)count.textContent=`${rows.length} jadwal`;if(label)label.textContent=selected?new Date(`${selected}T00:00:00`).toLocaleDateString("id-ID",{weekday:"long",day:"numeric",month:"long",year:"numeric"}):"Semua Jadwal";host.innerHTML=rows.length?rows.map(x=>`<button type="button" class="schedule-item ${x.scheduleId===HR_SCHEDULE_STATE.selectedScheduleId?"is-active":""}" data-schedule-id="${hrEscape(x.scheduleId)}"><span><b>${hrEscape(x.tanggalTes)}</b><small>${hrEscape(x.totalPeserta||0)} peserta terdaftar</small></span><span class="schedule-status">${hrEscape(x.status||"Draft")}</span></button>`).join(""):'<div class="empty-state">Belum ada jadwal pada tanggal ini.</div>';}
async function hrScheduleOpenDetail(id){
  try{
    const r=await hrApiRequest(HR_CONFIG.ACTIONS.SCHEDULE_DATA,{idToken:HR_STATE.idToken,scheduleId:id});
    if(!r.ok)throw new Error(r.msg||r.error||"Gagal membuka detail jadwal.");
    HR_SCHEDULE_STATE.selectedScheduleId=id;
    HR_SCHEDULE_STATE.currentSchedule=r;
    const host=$("scheduleDetail");
    if(!host)return;
    const p=Array.isArray(r.participants)?r.participants:[];
    const canWrite=hrScheduleCanWrite() && String(r.schedule?.status||"") === "Draft";
    host.hidden=false;
    document.body.classList.add("schedule-detail-open");
    host.innerHTML=`
      <section class="schedule-detail-dialog" role="dialog" aria-modal="true" aria-labelledby="scheduleDetailTitle">
        <div class="schedule-detail-head">
          <div>
            <b id="scheduleDetailTitle">Detail Jadwal</b>
            <div><small>${hrEscape(r.schedule?.tanggalTes||"")} · ${p.length} peserta</small></div>
          </div>
          <div class="schedule-detail-head-actions">
            <span class="schedule-status">${hrEscape(r.schedule?.status||"Draft")}</span>
            <button type="button" class="btn btn-close" data-close-schedule-detail aria-label="Tutup detail jadwal">×</button>
          </div>
        </div>
        <div class="table-container">
          <table>
            <thead><tr><th>No.</th><th>Employee ID</th><th>Nama Peserta</th>${canWrite?"<th>Aksi</th>":""}</tr></thead>
            <tbody>
              ${p.length?p.map((x,i)=>`<tr><td>${i+1}</td><td>${hrEscape(x.employeeId)}</td><td>${hrEscape(x.nama)}</td>${canWrite?`<td><button type="button" class="btn btn-outline" data-remove-schedule-detail="${hrEscape(x.detailId)}">Hapus</button></td>`:""}</tr>`).join(""):`<tr><td colspan="${canWrite?4:3}" class="empty-state">Belum ada peserta.</td></tr>`}
            </tbody>
          </table>
        </div>
      </section>`;
    hrScheduleRenderList();
  }catch(e){hrScheduleNotify(e.message);}
}
function hrScheduleCloseDetail(){
  const host=$("scheduleDetail");
  if(host)host.hidden=true;
  document.body.classList.remove("schedule-detail-open");
}

function hrScheduleOpenModal(){if(!hrScheduleCanWrite())return;HR_SCHEDULE_STATE.selectedIds.clear();const modal=$("scheduleCreateModal");if(!modal)return;const date=$("scheduleDateInput");if(date)date.value=HR_SCHEDULE_STATE.selectedDate||hrScheduleDateKey(new Date());const search=$("scheduleParticipantSearch");if(search)search.value="";hrScheduleRenderParticipantChoices();hrScheduleUpdateSelectedCount();modal.hidden=false;}
function hrScheduleCloseModal(){const modal=$("scheduleCreateModal");if(modal)modal.hidden=true;}
function hrScheduleRenderParticipantChoices(){const host=$("scheduleParticipantChoices");if(!host)return;const q=String($("scheduleParticipantSearch")?.value||"").toLowerCase();const rows=HR_SCHEDULE_STATE.participants.filter(p=>`${p.employeeId} ${p.nama}`.toLowerCase().includes(q));host.innerHTML=rows.length?rows.map(p=>`<label class="schedule-participant-option"><input type="checkbox" value="${hrEscape(p.employeeId)}" ${HR_SCHEDULE_STATE.selectedIds.has(p.employeeId)?"checked":""}><span>${hrEscape(p.nama)}<small>${hrEscape(p.employeeId)}</small></span></label>`).join(""):'<div class="empty-state">Peserta tidak ditemukan.</div>';}
function hrScheduleUpdateSelectedCount(){const el=$("scheduleSelectedCount");if(el)el.textContent=`${HR_SCHEDULE_STATE.selectedIds.size} peserta dipilih`;}
async function hrScheduleCreate(){
  if(!hrScheduleCanWrite())throw new Error("Akses membuat jadwal tidak tersedia.");
  const tanggalTes=$("scheduleDateInput")?.value||"";
  const employeeIds=[...HR_SCHEDULE_STATE.selectedIds];
  if(!tanggalTes)throw new Error("Tanggal tes wajib dipilih.");
  if(!employeeIds.length)throw new Error("Pilih minimal satu peserta.");
  const btn=$("btnSubmitSchedule");
  const modal=$("scheduleCreateModal");
  const actions=modal?.querySelector(".schedule-modal-actions");
  let status=$("scheduleCreateFeedback");
  if(!status&&actions){
    status=document.createElement("div");
    status.id="scheduleCreateFeedback";
    status.className="schedule-create-feedback";
    status.setAttribute("role","status");
    actions.parentNode.insertBefore(status,actions);
  }
  if(btn){
    btn.disabled=true;
    btn.dataset.originalText=btn.dataset.originalText||btn.textContent.trim()||"Simpan Jadwal";
    btn.innerHTML='<span class="schedule-btn-spinner" aria-hidden="true"></span><span>Menyimpan...</span>';
    btn.classList.add("is-loading");
  }
  if(status){status.className="schedule-create-feedback is-loading";status.textContent="Sedang menyimpan jadwal, mohon tunggu sebentar...";}
  try{
    const r=await hrApiRequest(HR_CONFIG.ACTIONS.CREATE_SCHEDULE,{idToken:HR_STATE.idToken,tanggalTes,employeeIds});
    if(!r.ok)throw new Error(r.msg||r.error||"Jadwal gagal disimpan.");
    HR_SCHEDULE_STATE.selectedDate=tanggalTes;
    HR_SCHEDULE_STATE.selectedScheduleId=r.scheduleId||null;
    await hrScheduleLoad();
    if(status){status.className="schedule-create-feedback is-success";status.innerHTML='<span aria-hidden="true">✓</span> Jadwal berhasil disimpan. Detail jadwal akan dibuka...';}
    if(btn){btn.innerHTML='<span aria-hidden="true">✓</span><span>Berhasil</span>';btn.classList.remove("is-loading");btn.classList.add("is-success");}
    await new Promise(resolve=>setTimeout(resolve,1100));
    hrScheduleCloseModal();
    if(HR_SCHEDULE_STATE.selectedScheduleId)await hrScheduleOpenDetail(HR_SCHEDULE_STATE.selectedScheduleId);
    hrScheduleNotify("Jadwal berhasil dibuat.");
  }catch(error){
    if(status){status.className="schedule-create-feedback is-error";status.textContent=error.message;}
    throw error;
  }finally{
    if(btn){
      btn.disabled=false;
      btn.classList.remove("is-loading","is-success");
      btn.textContent=btn.dataset.originalText||"Simpan Jadwal";
    }
  }
}

function hrScheduleEnsureActionModal(){
  let modal=$("scheduleActionModal");
  if(modal)return modal;
  modal=document.createElement("div");
  modal.id="scheduleActionModal";
  modal.className="modal";
  modal.hidden=true;
  modal.innerHTML=`<div class="modal-backdrop" data-close-action-modal></div><div class="schedule-modal-container" role="dialog" aria-modal="true"><div class="schedule-modal-header"><div><h3 id="scheduleActionTitle">Pengelolaan Peserta</h3><p id="scheduleActionSubtitle"></p></div><button type="button" class="btn btn-close" data-close-action-modal aria-label="Tutup">×</button></div><div class="schedule-modal-body" id="scheduleActionBody"></div></div>`;
  document.body.appendChild(modal);
  modal.addEventListener("click",e=>{
    if(e.target.matches("[data-close-action-modal]"))modal.hidden=true;
    const removeButton=e.target.closest("[data-remove-schedule-detail]");
    if(removeButton)hrScheduleRemoveParticipant(removeButton.dataset.removeScheduleDetail);
  });
  return modal;
}

function hrScheduleRequireSelectedDraft(){
  if(!hrScheduleCanWrite())throw new Error("Fitur ini hanya tersedia untuk HR Administrator.");
  if(!HR_SCHEDULE_STATE.selectedScheduleId)throw new Error("Pilih salah satu jadwal terlebih dahulu dari daftar jadwal.");
  if(String(HR_SCHEDULE_STATE.currentSchedule?.schedule?.status||"")!=="Draft")throw new Error("Peserta hanya dapat dikelola pada jadwal berstatus Draft.");
}

function hrScheduleEnsureManageTableStyles(){
  if($("scheduleManageTableStyles"))return;
  const style=document.createElement("style");
  style.id="scheduleManageTableStyles";
  style.textContent=`
    /* Modal Kelola Peserta dibuat lebih lebar agar tabel lega */
    #scheduleActionModal .schedule-modal-container{width:min(880px,calc(100vw - 40px))!important;max-width:880px!important;min-width:0!important}
    #scheduleActionModal .schedule-modal-body{width:100%;box-sizing:border-box}
    .schedule-manage-table-wrap{width:100%!important;max-width:100%!important;overflow-x:auto!important;box-sizing:border-box}
    .schedule-manage-table{width:100%!important;min-width:650px!important;table-layout:fixed!important;border-collapse:collapse!important}
    .schedule-manage-table th,.schedule-manage-table td{padding:13px 16px!important;vertical-align:middle!important;text-align:left!important;white-space:normal!important;overflow-wrap:break-word}
    .schedule-manage-table th:nth-child(1),.schedule-manage-table td:nth-child(1){width:9%!important;text-align:center!important;white-space:nowrap!important}
    .schedule-manage-table th:nth-child(2),.schedule-manage-table td:nth-child(2){width:23%!important;white-space:nowrap!important}
    .schedule-manage-table th:nth-child(3),.schedule-manage-table td:nth-child(3){width:48%!important}
    .schedule-manage-table th:nth-child(4),.schedule-manage-table td:nth-child(4){width:20%!important;text-align:right!important;white-space:nowrap!important}
    .schedule-manage-table td:last-child .btn{min-width:82px}
    @media(max-width:700px){#scheduleActionModal .schedule-modal-container{width:calc(100vw - 24px)!important}.schedule-manage-table{min-width:620px!important}}
    .schedule-confirm-overlay{position:fixed;inset:0;z-index:5000;display:flex;align-items:center;justify-content:center;padding:20px;box-sizing:border-box;background:rgba(2,8,19,.76);backdrop-filter:blur(5px)}
    .schedule-confirm-dialog{width:min(430px,100%);box-sizing:border-box;padding:24px;border:1px solid rgba(126,157,196,.3);border-radius:16px;background:#17263d;color:#edf4ff;box-shadow:0 24px 70px rgba(0,0,0,.5)}
    .schedule-confirm-dialog h4{margin:0 0 9px;font-size:17px;color:#f5f8ff}
    .schedule-confirm-dialog p{margin:0;color:#aebdd1;font-size:13px;line-height:1.55}
    .schedule-confirm-actions{display:flex;justify-content:flex-end;gap:10px;margin-top:22px}
    .schedule-confirm-actions button{min-width:104px}
    .schedule-create-feedback{width:100%;box-sizing:border-box;margin:12px 0;padding:11px 13px;border-radius:9px;font-size:13px;line-height:1.45}
    .schedule-create-feedback.is-loading{color:#c6d8f2;background:rgba(59,130,246,.12)}
    .schedule-create-feedback.is-success{color:#86efac;background:rgba(34,197,94,.13)}
    .schedule-create-feedback.is-error{color:#fca5a5;background:rgba(239,68,68,.12)}
    .schedule-btn-spinner{width:14px;height:14px;display:inline-block;border:2px solid rgba(255,255,255,.35);border-top-color:#fff;border-radius:50%;animation:scheduleBtnSpin .7s linear infinite;vertical-align:-2px;margin-right:7px}
    @keyframes scheduleBtnSpin{to{transform:rotate(360deg)}}
    #btnSubmitSchedule.is-loading{cursor:wait;opacity:.85}
    #btnSubmitSchedule.is-success{background:#16834b!important;border-color:#16834b!important}
  `;
  document.head.appendChild(style);
}

function hrScheduleOpenManageParticipants(){
  try{
    hrScheduleRequireSelectedDraft();
    hrScheduleEnsureManageTableStyles();
    const modal=hrScheduleEnsureActionModal();
    $("scheduleActionTitle").textContent="Kelola Peserta";
    $("scheduleActionSubtitle").textContent=`Jadwal ${HR_SCHEDULE_STATE.currentSchedule.schedule.tanggalTes} · atur peserta pada jadwal ini`;
    const current=HR_SCHEDULE_STATE.currentSchedule.participants||[];
    const currentIds=new Set(current.map(x=>String(x.employeeId)));
    const available=HR_SCHEDULE_STATE.participants.filter(x=>!currentIds.has(String(x.employeeId)));
    let selectedEmployeeId = "";
    const normalizeName = value => String(value || "").toLocaleLowerCase("id-ID").normalize("NFD").replace(/[\u0300-\u036f]/g, "");

    $("scheduleActionBody").innerHTML=`
      <label for="scheduleAddExistingSearch">Tambahkan peserta dari master</label>
      <div class="schedule-picker-row">
        <div class="schedule-search-wrap">
          <input id="scheduleAddExistingSearch" type="search" autocomplete="off" spellcheck="false" placeholder="Ketik nama peserta..." aria-label="Cari nama peserta" aria-controls="scheduleAddExistingResults" aria-expanded="false">
          <div id="scheduleAddExistingResults" class="schedule-search-results" role="listbox" hidden></div>
          <div id="scheduleAddExistingSelected" class="schedule-selected-hint">Ketik nama untuk mencari peserta.</div>
        </div>
        <button type="button" class="btn btn-primary" id="btnAttachExistingParticipant" disabled>Tambahkan</button>
      </div>
      <h4>Peserta terdaftar (${current.length})</h4>
      <div class="table-container schedule-manage-table-wrap" style="width:100%;overflow-x:auto"><table class="schedule-manage-table"><colgroup><col style="width:7%"><col style="width:23%"><col style="width:45%"><col style="width:25%"></colgroup><thead><tr><th>No.</th><th>Employee ID</th><th>Nama Peserta</th><th>Aksi</th></tr></thead><tbody>${current.length?current.map((x,i)=>`<tr><td>${i+1}</td><td>${hrEscape(x.employeeId)}</td><td>${hrEscape(x.nama)}</td><td><button type="button" class="btn btn-outline" data-remove-schedule-detail="${hrEscape(x.detailId)}">Hapus</button></td></tr>`).join(""):'<tr><td colspan="4" class="empty-state">Belum ada peserta.</td></tr>'}</tbody></table></div>
      <p class="data-message" id="scheduleActionMessage" role="status"></p>`;
    modal.hidden=false;

    const searchInput = $("scheduleAddExistingSearch");
    const resultsHost = $("scheduleAddExistingResults");
    const selectedHint = $("scheduleAddExistingSelected");
    const addButton = $("btnAttachExistingParticipant");

    const renderSearchResults = () => {
      const query = normalizeName(searchInput.value.trim());
      selectedEmployeeId = "";
      addButton.disabled = true;
      selectedHint.textContent = query ? "Pilih salah satu nama dari hasil pencarian." : "Ketik nama untuk mencari peserta.";
      if (!query) {
        resultsHost.hidden = true;
        resultsHost.innerHTML = "";
        searchInput.setAttribute("aria-expanded", "false");
        return;
      }
      const matches = available.filter(person => normalizeName(person.nama).includes(query));
      resultsHost.innerHTML = matches.length
        ? matches.map(person => `<button type="button" class="schedule-search-option" role="option" data-select-employee="${hrEscape(person.employeeId)}"><span class="schedule-search-name">${hrEscape(person.nama)}</span><small>${hrEscape(person.employeeId)}</small></button>`).join("")
        : '<div class="schedule-search-empty">Nama peserta tidak ditemukan.</div>';
      resultsHost.hidden = false;
      searchInput.setAttribute("aria-expanded", "true");
    };

    searchInput.addEventListener("input", renderSearchResults);
    resultsHost.addEventListener("click", event => {
      const option = event.target.closest("[data-select-employee]");
      if (!option) return;
      selectedEmployeeId = option.dataset.selectEmployee;
      const person = available.find(x => String(x.employeeId) === selectedEmployeeId);
      if (!person) return;
      searchInput.value = person.nama;
      resultsHost.hidden = true;
      searchInput.setAttribute("aria-expanded", "false");
      selectedHint.textContent = `Dipilih: ${person.nama} · ${person.employeeId}`;
      addButton.disabled = false;
    });
    searchInput.addEventListener("keydown", event => {
      if (event.key === "Escape") {
        resultsHost.hidden = true;
        searchInput.setAttribute("aria-expanded", "false");
      }
      if (event.key === "Enter" && !resultsHost.hidden) {
        const firstOption = resultsHost.querySelector("[data-select-employee]");
        if (firstOption) { event.preventDefault(); firstOption.click(); }
      }
    });

    addButton.addEventListener("click",async()=>{
      const employeeId = selectedEmployeeId;
      if(!employeeId){$("scheduleActionMessage").textContent="Cari lalu pilih nama peserta terlebih dahulu.";return;}
      addButton.disabled=true;
      try{
        const res=await hrApiRequest("hrAddScheduleParticipant",{idToken:HR_STATE.idToken,scheduleId:HR_SCHEDULE_STATE.selectedScheduleId,employeeId});
        if(!res.ok)throw new Error(res.msg||res.error||"Gagal menambahkan peserta.");
        await hrScheduleOpenDetail(HR_SCHEDULE_STATE.selectedScheduleId);
        hrScheduleOpenManageParticipants();
        hrScheduleNotify("Peserta berhasil ditambahkan ke jadwal.");
      }catch(e){$("scheduleActionMessage").textContent=e.message;addButton.disabled=false;}
    });
  }catch(e){hrScheduleNotify(e.message);}
}

function hrScheduleOpenAddNewParticipant(){
  try{
    hrScheduleRequireSelectedDraft();
    const modal=hrScheduleEnsureActionModal();
    $("scheduleActionTitle").textContent="Peserta Pengganti / Baru";
    $("scheduleActionSubtitle").textContent="Tambahkan identitas peserta baru ke master dan jadwal yang sedang dipilih.";
    $("scheduleActionBody").innerHTML=`
      <form id="scheduleNewParticipantForm">
        <label for="scheduleNewEmployeeId">Employee ID</label>
        <input id="scheduleNewEmployeeId" type="text" maxlength="80" required autocomplete="off" placeholder="Masukkan Employee ID">
        <label for="scheduleNewParticipantName">Nama Peserta</label>
        <input id="scheduleNewParticipantName" type="text" maxlength="150" required autocomplete="off" placeholder="Masukkan nama lengkap">
        <p class="data-message" id="scheduleActionMessage" role="status"></p>
        <div class="schedule-modal-actions"><span></span><button type="submit" class="btn btn-primary" id="btnSaveNewScheduleParticipant">Simpan Peserta</button></div>
      </form>`;
    modal.hidden=false;
    $("scheduleNewParticipantForm").addEventListener("submit",async e=>{
      e.preventDefault();
      const employeeId=$("scheduleNewEmployeeId").value.trim();
      const nama=$("scheduleNewParticipantName").value.trim();
      const btn=$("btnSaveNewScheduleParticipant");
      if(!employeeId||!nama)return;
      btn.disabled=true;
      try{
        const added=await hrApiRequest("hrAddParticipant",{idToken:HR_STATE.idToken,employeeId,nama});
        if(!added.ok)throw new Error(added.msg||added.error||"Gagal menyimpan peserta baru ke master.");
        const attached=await hrApiRequest("hrAddScheduleParticipant",{idToken:HR_STATE.idToken,scheduleId:HR_SCHEDULE_STATE.selectedScheduleId,employeeId});
        if(!attached.ok)throw new Error(attached.msg||attached.error||"Peserta tersimpan di master, tetapi gagal dimasukkan ke jadwal. Buka Kelola Peserta untuk menambahkannya dari master.");
        modal.hidden=true;
        await hrScheduleLoad();
        await hrScheduleOpenDetail(HR_SCHEDULE_STATE.selectedScheduleId);
        hrScheduleNotify("Peserta baru berhasil disimpan dan dimasukkan ke jadwal.");
      }catch(err){$("scheduleActionMessage").textContent=err.message;}
      finally{btn.disabled=false;}
    });
  }catch(e){hrScheduleNotify(e.message);}
}

let HR_SCHEDULE_CONFIRM_PROMISE = null;

function hrScheduleConfirmRemoveParticipant(){
  // Pastikan CSS konfirmasi sudah terpasang meskipun tombol Hapus diklik
  // langsung dari modal Detail Jadwal (tanpa membuka Kelola Peserta).
  hrScheduleEnsureManageTableStyles();
  if (HR_SCHEDULE_CONFIRM_PROMISE) return HR_SCHEDULE_CONFIRM_PROMISE;

  HR_SCHEDULE_CONFIRM_PROMISE = new Promise(resolve=>{
    const overlay=document.createElement("div");
    overlay.className="schedule-confirm-overlay";
    overlay.innerHTML=`<section class="schedule-confirm-dialog" role="alertdialog" aria-modal="true" aria-labelledby="scheduleConfirmTitle" aria-describedby="scheduleConfirmText"><h4 id="scheduleConfirmTitle">Hapus peserta dari jadwal?</h4><p id="scheduleConfirmText">Peserta akan dihapus dari jadwal ini. Data master peserta tetap aman dan tidak akan dihapus.</p><div class="schedule-confirm-actions"><button type="button" class="btn btn-outline" data-confirm-remove="no">Batal</button><button type="button" class="btn btn-danger" data-confirm-remove="yes">Ya, Hapus</button></div></section>`;
    const finish=value=>{overlay.remove();document.removeEventListener("keydown",onKey);HR_SCHEDULE_CONFIRM_PROMISE=null;resolve(value);};
    const onKey=e=>{if(e.key==="Escape")finish(false);};
    overlay.addEventListener("click",e=>{
      if(e.target===overlay)finish(false);
      const action=e.target.closest("[data-confirm-remove]");
      if(action)finish(action.dataset.confirmRemove==="yes");
    });
    document.addEventListener("keydown",onKey);
    document.body.appendChild(overlay);
    overlay.querySelector('[data-confirm-remove="no"]')?.focus();
  });
  return HR_SCHEDULE_CONFIRM_PROMISE;
}

async function hrScheduleRemoveParticipant(detailId){
  if(!hrScheduleCanWrite())return;
  if(!await hrScheduleConfirmRemoveParticipant())return;
  try{
    const res=await hrApiRequest("hrRemoveScheduleParticipant",{idToken:HR_STATE.idToken,detailId});
    if(!res.ok)throw new Error(res.msg||res.error||"Gagal menghapus peserta dari jadwal.");
    await hrScheduleOpenDetail(HR_SCHEDULE_STATE.selectedScheduleId);
    if(!$("scheduleActionModal")?.hidden)hrScheduleOpenManageParticipants();
    hrScheduleNotify("Peserta berhasil dihapus dari jadwal.");
  }catch(e){hrScheduleNotify(e.message);}
}

function hrScheduleBind(){const on=(id,ev,fn)=>$(id)?.addEventListener(ev,fn);
  document.addEventListener("keydown",e=>{
    if(e.key==="Escape" && !$("scheduleDetail")?.hidden)hrScheduleCloseDetail();
  });on("btnManageScheduleParticipants","click",hrScheduleOpenManageParticipants);on("btnAddScheduleParticipant","click",hrScheduleOpenAddNewParticipant);on("scheduleDetail","click",e=>{
  if(e.target.matches("[data-close-schedule-detail]") || e.target===$("scheduleDetail")){
    hrScheduleCloseDetail();
    return;
  }
  const b=e.target.closest("[data-remove-schedule-detail]");
  if(b)hrScheduleRemoveParticipant(b.dataset.removeScheduleDetail);
});on("btnOpenCreateSchedule","click",hrScheduleOpenModal);on("btnSchedulePrev","click",()=>{HR_SCHEDULE_STATE.month.setMonth(HR_SCHEDULE_STATE.month.getMonth()-1);hrScheduleRenderCalendar();});on("btnScheduleNext","click",()=>{HR_SCHEDULE_STATE.month.setMonth(HR_SCHEDULE_STATE.month.getMonth()+1);hrScheduleRenderCalendar();});on("scheduleCalendarDays","click",e=>{const b=e.target.closest("[data-schedule-date]");if(!b)return;HR_SCHEDULE_STATE.selectedDate=b.dataset.scheduleDate;HR_SCHEDULE_STATE.selectedScheduleId=null;hrScheduleCloseDetail();hrScheduleRender();});on("scheduleList","click",e=>{const b=e.target.closest("[data-schedule-id]");if(b)hrScheduleOpenDetail(b.dataset.scheduleId);});on("scheduleParticipantSearch","input",hrScheduleRenderParticipantChoices);on("scheduleParticipantChoices","change",e=>{const t=e.target;if(t.type!=="checkbox")return;t.checked?HR_SCHEDULE_STATE.selectedIds.add(t.value):HR_SCHEDULE_STATE.selectedIds.delete(t.value);hrScheduleUpdateSelectedCount();});on("btnSubmitSchedule","click",()=>hrScheduleCreate().catch(e=>hrScheduleNotify(e.message)));$("scheduleCreateModal")?.addEventListener("click",e=>{if(e.target.matches("[data-close-schedule-modal]"))hrScheduleCloseModal();});}
document.addEventListener("DOMContentLoaded",()=>{hrScheduleBind();window.addEventListener("hr:data-loaded",()=>{hrScheduleLoad();});});
