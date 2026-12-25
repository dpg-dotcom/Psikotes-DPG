"use strict";

const HR_SCHEDULE_STATE={items:[],participants:[],membershipByEmployeeId:{},selectedDate:null,selectedScheduleId:null,currentSchedule:null,month:new Date(new Date().getFullYear(),new Date().getMonth(),1),selectedIds:new Set(),sessionFilter:"all",lastLoadedAt:0,loadPromise:null};
const HR_SCHEDULE_CACHE_TTL_MS=30000;

function hrScheduleCanRead(){return HR_STATE.isAuthenticated&&hrHasPermission("schedule.read")&&HR_STATE.idToken;}
function hrScheduleCanWrite(){return Boolean(HR_STATE.isAuthenticated && HR_STATE.idToken && hrHasPermission("schedule.write"));}
function hrScheduleDateKey(v){if(v instanceof Date){if(Number.isNaN(v.getTime()))return "";return `${v.getFullYear()}-${String(v.getMonth()+1).padStart(2,"0")}-${String(v.getDate()).padStart(2,"0")}`;}const s=String(v||"").trim();if(/^\d{4}-\d{2}-\d{2}$/.test(s))return s;const d=new Date(s);return Number.isNaN(d.getTime())?"":`${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,"0")}-${String(d.getDate()).padStart(2,"0")}`;}
function hrScheduleSessionName(item){
  const official=Number(item?.nomorSesi);
  if(Number.isInteger(official)&&official>0)return `Sesi ${official}`;
  const draft=Number(item?.nomorDraft);
  if(Number.isInteger(draft)&&draft>0)return `Draft #${draft}`;
  const explicit=String(item?.namaSesi||item?.sessionName||item?.sessionLabel||"").trim();
  return explicit || "Draft belum bernomor";
}
function hrScheduleStatusLabel(status){
  const value=String(status||"").trim();
  return /^(final|finalized|selesai)$/i.test(value)?"Sesi Selesai":(value||"Draft");
}
function hrScheduleIsCompleted(item){
  const status=String(item?.status||"").trim().toLowerCase();
  return /^(final|finalized|selesai|completed|complete|done)$/.test(status);
}

function hrScheduleGetOngoingSession(){
  const active=HR_SCHEDULE_STATE.items.filter(item=>{
    const status=String(item?.status||"").trim().toLowerCase();
    return /^(berlangsung|sedang berlangsung|aktif|in progress|ongoing|running)$/.test(status);
  });
  if(!active.length)return null;
  active.sort((a,b)=>hrScheduleDateKey(b.tanggalTes).localeCompare(hrScheduleDateKey(a.tanggalTes)));
  return active[0];
}

function hrScheduleFormatDate(value){
  const d=value instanceof Date?value:new Date(value);
  if(Number.isNaN(d.getTime()))return String(value||"Tanggal belum tersedia");
  return d.toLocaleDateString("id-ID",{day:"numeric",month:"long",year:"numeric"});
}
function hrScheduleNotify(msg){const el=$("scheduleMessage");if(el)el.textContent=msg||"";}

function hrScheduleShowAccessDenied(action){
  const existing=$("hrViewerAccessModal");
  if(existing)existing.remove();
  const modal=document.createElement("div");
  modal.id="hrViewerAccessModal";
  modal.style.cssText="position:fixed;inset:0;z-index:15000;display:flex;align-items:center;justify-content:center;padding:20px;background:rgba(2,8,19,.76);";
  modal.innerHTML=`<section role="dialog" aria-modal="true" aria-labelledby="hrViewerAccessTitle" style="width:min(430px,100%);padding:26px;border:1px solid rgba(126,157,196,.28);border-radius:18px;background:#17263d;color:#edf4ff;box-shadow:0 24px 70px rgba(0,0,0,.5);text-align:center">
    <div aria-hidden="true" style="width:54px;height:54px;margin:0 auto 14px;border-radius:16px;display:grid;place-items:center;background:rgba(212,175,55,.13);color:#d4af37;font-size:26px">ⓘ</div>
    <h3 id="hrViewerAccessTitle" style="margin:0 0 9px;font-size:19px">Akses Tidak Diizinkan</h3>
    <p style="margin:0;color:#b8c7d9;line-height:1.65;font-size:14px">Akun Anda tidak memiliki izin untuk <strong style="color:#fff">${hrEscape(action)}</strong>. Silakan hubungi HR Administrator jika akses ini diperlukan.</p>
    <button type="button" class="btn btn-primary" data-close-viewer-access style="margin-top:20px;min-width:110px">Mengerti</button>
  </section>`;
  document.body.appendChild(modal);
  modal.addEventListener("click",event=>{
    if(event.target===modal||event.target.closest("[data-close-viewer-access]"))modal.remove();
  });
  modal.querySelector("[data-close-viewer-access]")?.focus();
}
async function hrScheduleLoad(options={}){
  if(!hrScheduleCanRead())return false;
  // Default calls refresh data (including after mutations). The dashboard event
  // passes {force:false}, so background polling does not reload schedule data.
  const force = !(options && options.force === false);
  if(!force && HR_SCHEDULE_STATE.lastLoadedAt){
    return true;
  }
  if(HR_SCHEDULE_STATE.loadPromise)return HR_SCHEDULE_STATE.loadPromise;
  HR_SCHEDULE_STATE.loadPromise=(async()=>{
  try{
    const [s,p]=await Promise.all([
      hrApiRequest(HR_CONFIG.ACTIONS.SCHEDULES,{idToken:HR_STATE.idToken}),
      hrApiRequest(HR_CONFIG.ACTIONS.PARTICIPANTS,{idToken:HR_STATE.idToken})
    ]);
    if(!s.ok)throw new Error(s.msg||s.error||"Gagal memuat jadwal.");
    if(!p.ok)throw new Error(p.msg||p.error||"Gagal memuat peserta.");
    HR_SCHEDULE_STATE.items=Array.isArray(s.data)?s.data:[];
    HR_SCHEDULE_STATE.participants=Array.isArray(p.data)?p.data:[];
    hrScheduleRender();
    // Ambil relasi peserta-sesi agar peserta yang sudah terdaftar tidak bisa
    // dipilih lagi ke sesi lain. Data tetap bersumber dari Detail Jadwal API.
    await hrScheduleLoadMemberships();
    hrScheduleRenderParticipantChoices();
    HR_SCHEDULE_STATE.lastLoadedAt=Date.now();
    return true;
  }catch(e){
    const message=e?.message||"Jadwal gagal dimuat.";
    hrScheduleNotify(message);
    const list=$("scheduleList");
    if(list)list.innerHTML=`<div class="empty-state" role="alert">${hrEscape(message)}</div>`;
    const calendar=$("scheduleCalendarDays");
    if(calendar)calendar.innerHTML=`<div class="empty-state" role="status">Kalender belum dapat dimuat.</div>`;
    return false;
  }
  finally{HR_SCHEDULE_STATE.loadPromise=null;}
  })();
  return HR_SCHEDULE_STATE.loadPromise;
}
async function hrScheduleLoadMemberships(){
  try{
    const result=await hrApiRequest(HR_CONFIG.ACTIONS.SCHEDULE_MEMBERSHIPS,{
      idToken:HR_STATE.idToken
    });
    if(!result?.ok)throw new Error(result?.msg||result?.error||'Gagal memuat relasi peserta-sesi.');
    HR_SCHEDULE_STATE.membershipByEmployeeId=result.memberships&&typeof result.memberships==='object'
      ? result.memberships
      : {};
  }catch(error){
    // Jangan mengosongkan membership lama jika request gagal; ini mencegah
    // peserta yang sebenarnya sudah terdaftar tampil sebagai peserta bebas.
    hrScheduleNotify(error.message||'Gagal memuat relasi peserta-sesi.');
    throw error;
  }
}

function hrScheduleRender() {
  hrScheduleRenderCalendar();
  hrScheduleRenderList();

  const canWrite = hrScheduleCanWrite();

  const admin = $("scheduleAdminActions");
  if (admin) admin.hidden = false;
  const createScheduleButton = $("btnOpenCreateSchedule");
  if (createScheduleButton) {
    createScheduleButton.disabled = false;
    createScheduleButton.setAttribute("aria-disabled", String(!canWrite));
    createScheduleButton.style.opacity = canWrite ? "1" : ".72";
  }

  const viewerNote = $("scheduleViewerNote");
  if (viewerNote) viewerNote.hidden = canWrite;

  // Viewer tetap dapat menekan kartu agar menerima penjelasan akses,
  // bukan tombol yang diam atau tidak merespons.
  const manageButton = $("btnManageScheduleParticipants");
  if (manageButton) {
    manageButton.hidden = false;
    manageButton.style.display = "";
    manageButton.disabled = false;
    manageButton.style.opacity = canWrite ? "1" : ".72";
    manageButton.setAttribute("aria-disabled", String(!canWrite));
  }
  const tokenButton = $("btnAddScheduleParticipant");
  if (tokenButton) {
    tokenButton.disabled = false;
    tokenButton.style.opacity = canWrite ? "1" : ".72";
    tokenButton.setAttribute("aria-disabled", String(!canWrite));
  }

  // Total jadwal
  const scheduleTotal = $("totalJadwal");
  if (scheduleTotal) {
    scheduleTotal.textContent =
      String(HR_SCHEDULE_STATE.items.length);
  }

  // Statistik hanya menghitung peserta yang sudah menyelesaikan tes.
  const completedRows = Array.isArray(HR_STATE.peserta) ? HR_STATE.peserta : [];
  const completed = completedRows.length;
  const totalElement = $("totalPeserta");
  if (totalElement) totalElement.textContent = completed.toLocaleString("id-ID");

  // HR_STATE.peserta berasal dari API sebagai ARRAY per baris, bukan object.
  // Karena itu kategori harus dibaca melalui header aktual agar tidak kosong.
  const categoryIndex = Array.isArray(HR_STATE.headers)
    ? HR_STATE.headers.indexOf("Kategori IQ Final")
    : -1;

  const categoryOf = row => {
    let value = "";
    if (Array.isArray(row) && categoryIndex >= 0) {
      value = row[categoryIndex] ?? "";
    } else if (row && typeof row === "object") {
      value = row["Kategori IQ Final"] ?? row.kategoriIQFinal ?? row.kategori ?? "";
    }
    return String(value).trim().toLowerCase().replace(/[_-]+/g, " ").replace(/\s+/g, " ");
  };

  // Kategori Low Average dan seluruh kategori di atasnya memenuhi kriteria.
  // Dukung label Norma berbahasa Inggris maupun Indonesia. Kategori rendah
  // diperiksa lebih dahulu agar tidak salah dihitung sebagai memenuhi.
  const belowPattern = /(borderline|defective|mentally|below average|di bawah rata|dibawah rata|sangat rendah|kurang dari rata|rendah)/;
  const meetsPattern = /(low average|average|high average|average superior|superior|very superior|gifted|genius|rata-rata bawah|rata rata bawah|rata-rata|rata rata|di atas rata|diatas rata|tinggi)/;

  const classifyCategory = row => {
    const category = categoryOf(row);
    if (!category) return "";
    if (belowPattern.test(category)) return "below";
    if (meetsPattern.test(category)) return "meets";
    return "";
  };

  const meets = completedRows.filter(row => classifyCategory(row) === "meets").length;
  const below = completedRows.filter(row => classifyCategory(row) === "below").length;
  const completedElement = $("pesertaSudahTes");
  if (completedElement) completedElement.textContent = meets.toLocaleString("id-ID");
  const pendingElement = $("pesertaBelumTes");
  if (pendingElement) pendingElement.textContent = below.toLocaleString("id-ID");
}
function hrScheduleRenderCalendar(){
  const host=$("scheduleCalendarDays"),label=$("scheduleMonthLabel");
  if(!host||!label)return;
  const m=HR_SCHEDULE_STATE.month,y=m.getFullYear(),mo=m.getMonth();
  label.textContent=m.toLocaleDateString("id-ID",{month:"long",year:"numeric"});
  const first=new Date(y,mo,1),start=new Date(y,mo,1-((first.getDay()+6)%7));
  const today=hrScheduleDateKey(new Date());
  const completedDates=new Set();
  HR_SCHEDULE_STATE.items.forEach(item=>{
    const key=hrScheduleDateKey(item.tanggalTes);
    if(key&&hrScheduleIsCompleted(item))completedDates.add(key);
  });
  let out="";
  const end42=new Date(start);end42.setDate(start.getDate()+41);
  const totalDays=(today&&new Date(`${today}T12:00:00`)>end42)?49:42;
  for(let i=0;i<totalDays;i++){
    const d=new Date(start);d.setDate(start.getDate()+i);
    const key=hrScheduleDateKey(d),completed=completedDates.has(key);
    const cls=[
      d.getMonth()!==mo?"is-outside":"",
      key===today?"is-today":"",
      completed?"has-past-schedule":"",
      key===HR_SCHEDULE_STATE.selectedDate?"is-selected":""
    ].filter(Boolean).join(" ");
    out+=`<button type="button" class="schedule-day ${cls}" data-schedule-date="${key}" aria-label="${key}${completed?", sesi terlaksana":""}${key===today?", hari ini":""}">${d.getDate()}</button>`;
  }
  host.innerHTML=out;
}

function hrScheduleRenderList(){
  const host=$("scheduleList"),count=$("scheduleCount"),label=$("scheduleSelectedDate");
  if(!host)return;
  const selected=HR_SCHEDULE_STATE.selectedDate;
  const all=[...HR_SCHEDULE_STATE.items].sort((a,b)=>{const ac=hrScheduleIsCompleted(a),bc=hrScheduleIsCompleted(b);if(ac&&bc)return Number(a.nomorSesi||0)-Number(b.nomorSesi||0);if(ac!==bc)return ac?-1:1;return Number(a.nomorDraft||0)-Number(b.nomorDraft||0);});
  let rows=all;
  if(selected)rows=rows.filter(x=>hrScheduleDateKey(x.tanggalTes)===selected);
  if(HR_SCHEDULE_STATE.sessionFilter==="pending")rows=rows.filter(x=>!hrScheduleIsCompleted(x));
  if(HR_SCHEDULE_STATE.sessionFilter==="completed")rows=rows.filter(hrScheduleIsCompleted);
  if(count)count.textContent=`${rows.length} sesi`;
  if(label)label.textContent=selected?hrScheduleFormatDate(selected):"Semua Sesi";
  document.querySelectorAll("[data-session-filter]").forEach(button=>{
    const active=button.dataset.sessionFilter===HR_SCHEDULE_STATE.sessionFilter;
    button.classList.toggle("is-active",active);
    button.setAttribute("aria-pressed",String(active));
  });
  host.innerHTML=rows.length?rows.map(x=>{
    const active=String(x.scheduleId)===String(HR_SCHEDULE_STATE.selectedScheduleId);
    const dateText=hrScheduleDateKey(x.tanggalTes)?` · ${hrEscape(hrScheduleFormatDate(x.tanggalTes))}`:" · Belum dilaksanakan";
    return `<article class="schedule-item-row ${active?"is-active":""}">
      <button type="button" class="schedule-item-select" data-schedule-id="${hrEscape(x.scheduleId)}" aria-pressed="${active}">
        <span><b>${hrEscape(hrScheduleSessionName(x))}</b><small>${hrEscape(x.totalPeserta||0)} peserta${dateText}</small></span>
        <span class="schedule-status">${hrEscape(hrScheduleStatusLabel(x.status))}</span>
      </button>
      ${hrScheduleIsCompleted(x)
        ? `<span class="schedule-item-done" aria-label="Sesi sudah selesai"><span>✓</span><small>Selesai</small></span>`
        : (hrScheduleCanWrite()
          ? `<button type="button" class="schedule-item-view" data-finalize-schedule="${hrEscape(x.scheduleId)}" aria-label="Tandai ${hrEscape(hrScheduleSessionName(x))} selesai" title="Tandai sesi selesai"><span>✓</span><small>Selesai</small></button>`
          : `<span class="schedule-item-done schedule-item-pending"><span>○</span><small>Draft</small></span>`)}
    </article>`;
  }).join(""):'<div class="empty-state">Tidak ada sesi pada filter ini.</div>';
}

async function hrScheduleOpenDetail(id){
  try{
    const r=await hrApiRequest(HR_CONFIG.ACTIONS.SCHEDULE_DATA,{idToken:HR_STATE.idToken,scheduleId:id});
    if(!r.ok)throw new Error(r.msg||r.error||"Gagal membuka detail jadwal.");
    HR_SCHEDULE_STATE.selectedScheduleId=id;
    HR_SCHEDULE_STATE.currentSchedule=r;
    const host=$("scheduleDetail");
    if(!host)return;
    hrScheduleEnsureManageTableStyles();
    const p=Array.isArray(r.participants)?r.participants:[];
    const canWrite=hrScheduleCanWrite() && String(r.schedule?.status||"") === "Draft";
    // Tombol Hapus selalu ditampilkan pada Draft. Penghapusan dikunci hanya
    // jika seluruh peserta yang terdaftar sudah menyelesaikan tes.
    const draftHasStartedParticipant=p.some(x=>Boolean(x.completed) || (x.hasToken && String(x.tokenStatus||"").toLowerCase() !== "baru"));
    const currentIds=new Set(p.map(x=>String(x.employeeId)));
    host.hidden=false;
    document.body.classList.add("schedule-detail-open");
    host.innerHTML=`
      <section class="schedule-detail-dialog" role="dialog" aria-modal="true" aria-labelledby="scheduleDetailTitle">
        <div class="schedule-detail-head">
          <div>
            <b id="scheduleDetailTitle">Detail Jadwal</b>
            <div><small>${hrEscape(hrScheduleSessionName(HR_SCHEDULE_STATE.items.find(x=>String(x.scheduleId)===String(id))||r.schedule||{}))} · ${p.length} peserta</small></div>
          </div>
          <div class="schedule-detail-head-actions">
            <span class="schedule-status">${hrEscape(hrScheduleStatusLabel(r.schedule?.status))}</span>
            ${canWrite
  ? '<button type="button" class="btn btn-secondary" id="btnDetailGetTokens">Dapatkan Token</button>' +
    '<button type="button" class="btn btn-primary" data-finalize-schedule="' + hrEscape(id) + '">Tandai Selesai</button>' +
    '<button type="button" class="btn btn-outline" data-delete-draft-schedule="' + hrEscape(id) + '" ' +
      (draftHasStartedParticipant ? 'disabled aria-disabled="true" title="Tidak dapat dihapus karena ada peserta yang sudah memulai tes."' : 'title="Hapus Draft"') +
      '>Hapus Draft</button>'
  : ""}
            <button type="button" class="btn btn-close" data-close-schedule-detail aria-label="Tutup detail jadwal">×</button>
          </div>
        </div>
        ${canWrite?`<div class="schedule-inline-add">
          <div class="schedule-inline-add-field">
            <input id="scheduleInlineParticipantSearch" type="search" autocomplete="off" spellcheck="false" placeholder="Ketik nama peserta..." aria-label="Ketik nama peserta">
            <div id="scheduleInlineParticipantResults" class="schedule-search-results" role="listbox" hidden></div>
            <small>Tambah peserta dari luar jadwal ini.</small>
          </div>
          <button type="button" class="btn btn-primary" id="btnScheduleInlineAdd" disabled>Tambahkan</button>
        </div>`:""}
        <div class="table-container">
          <table>
            <thead><tr><th>No.</th><th>Employee ID</th><th>Nama Peserta</th><th>Status Tes</th>${canWrite?"<th>Aksi</th>":""}</tr></thead>
            <tbody>
              ${p.length?p.map((x,i)=>`<tr class="${x.completed?"schedule-participant-completed":""}"><td>${i+1}</td><td>${hrEscape(x.employeeId)}</td><td><span>${hrEscape(x.nama)}</span>${x.completed?`<small class="schedule-completed-label">Sudah menyelesaikan tes · ${hrEscape(hrScheduleSessionName(HR_SCHEDULE_STATE.items.find(item=>String(item.scheduleId)===String(id))||r.schedule||{}))}</small>`:""}</td><td>${x.completed?'<span class="schedule-completed-lock">Sudah Tes</span>':(x.hasToken?'<span>Belum Selesai</span>':'<span>Belum Tes</span>')}</td>${canWrite?`<td>${x.completed?'<span class="schedule-completed-lock">Terkunci</span>':`<button type="button" class="btn btn-outline" data-remove-schedule-detail="${hrEscape(x.detailId)}">Hapus</button>`}</td>`:""}</tr>`).join(""):`<tr><td colspan="${canWrite?5:4}" class="empty-state">Belum ada peserta.</td></tr>`}
            </tbody>
          </table>
        </div>
      </section>`;

    
const detailTokenButton=$("btnDetailGetTokens");
    if(detailTokenButton)detailTokenButton.addEventListener("click",()=>hrScheduleOpenAddNewParticipant());

    if (canWrite) {
  let selectedEmployeeId = "";

  const input = $("scheduleInlineParticipantSearch");
  const results = $("scheduleInlineParticipantResults");
  const add = $("btnScheduleInlineAdd");

  const normalize = value =>
    String(value || "")
      .trim()
      .toLocaleLowerCase("id-ID")
      .normalize("NFD")
      .replace(/[\u0300-\u036f]/g, "")
      .replace(/\s+/g, " ");

  const available = HR_SCHEDULE_STATE.participants.filter(
    x => !currentIds.has(String(x.employeeId))
  );
  const availableById = new Map(available.map(person => [String(person.employeeId), person]));
  const membershipForOtherSchedule = employeeId => {
    const membership = HR_SCHEDULE_STATE.membershipByEmployeeId?.[String(employeeId)];
    return membership && String(membership.scheduleId) !== String(id) ? membership : null;
  };

  function selectParticipant(person) {
    selectedEmployeeId = String(person.employeeId);
    input.value = person.nama;
    results.hidden = true;
    results.innerHTML = "";
    add.disabled = false;
  }

  input.addEventListener("input", () => {
    selectedEmployeeId = "";
    add.disabled = true;

    const query = normalize(input.value);

    if (!query) {
      results.hidden = true;
      results.innerHTML = "";
      return;
    }

    const matches = available.filter(
      x => normalize(x.nama).includes(query)
    );

    const exact = matches.filter(
      x => normalize(x.nama) === query && !membershipForOtherSchedule(x.employeeId)
    );

    // Nama lengkap yang cocok secara unik dipilih otomatis.
    if (exact.length === 1) {
      selectParticipant(exact[0]);
      return;
    }

    results.innerHTML = matches.length
      ? matches.map(person => {
          const otherMembership = membershipForOtherSchedule(person.employeeId);
          if (otherMembership) {
            return `
              <div class="schedule-search-option is-completed" aria-disabled="true">
                <span class="schedule-search-name">${hrEscape(person.nama)}</span>
                <small>Sudah terdaftar pada ${hrEscape(otherMembership.sessionName || 'Draft lain')} · Hapus dari Draft tersebut terlebih dahulu</small>
              </div>`;
          }

          return `
            <button type="button"
              class="schedule-search-option ${person.completed ? 'is-completed-eligible' : ''}"
              data-inline-employee="${hrEscape(person.employeeId)}">
              <span class="schedule-search-name">
                ${hrEscape(person.nama)}
              </span>
              <small>${person.completed ? 'Sudah tes · belum terdaftar di sesi' : hrEscape(person.employeeId)}</small>
            </button>`;
        }).join("")
      : '<div class="schedule-search-empty">Nama peserta tidak ditemukan di master karyawan.</div>';

    results.hidden = false;
  });

  results.addEventListener("click", event => {
    const option = event.target.closest("[data-inline-employee]");
    if (!option) return;

    const person = available.find(
      x => String(x.employeeId) === option.dataset.inlineEmployee
    );

    if (person) selectParticipant(person);
  });

  input.addEventListener("keydown", event => {
    if (event.key === "Escape") {
      results.hidden = true;
    }

    if (event.key === "Enter") {
      event.preventDefault();

      const first = results.querySelector("[data-inline-employee]");

      if (first) {
        first.click();
      } else if (!selectedEmployeeId) {
        const query = normalize(input.value);

        const exact = available.filter(
          x => normalize(x.nama) === query && !membershipForOtherSchedule(x.employeeId)
        );

        if (exact.length === 1) {
          selectParticipant(exact[0]);
        }
      }
    }
  });

  add.addEventListener("click", async () => {
    if (!selectedEmployeeId) {
      hrScheduleNotify(
        "Pilih nama peserta yang sesuai dengan master karyawan."
      );
      return;
    }

    const employeeId = selectedEmployeeId;

    add.disabled = true;
    add.textContent = "Menambahkan...";

    try {
      const response = await hrApiRequest(
        "hrAddScheduleParticipant",
        {
          idToken: HR_STATE.idToken,
          scheduleId: id,
          employeeId: employeeId
        }
      );

      if (!response || !response.ok) {
        throw new Error(
          response?.msg ||
          response?.error ||
          "Server gagal menambahkan peserta."
        );
      }

      // Update membership lokal agar peserta langsung terkunci dari Draft lain.
      const selectedPerson = availableById.get(String(employeeId));
      HR_SCHEDULE_STATE.membershipByEmployeeId[String(employeeId)] = {
        scheduleId: id,
        sessionName: hrScheduleSessionName(HR_SCHEDULE_STATE.items.find(x => String(x.scheduleId) === String(id)) || {}),
        completed: Boolean(selectedPerson?.completed)
      };
      // Ambil ulang hanya detail Draft aktif; jangan muat ulang seluruh
      // daftar jadwal, master peserta, dan membership untuk satu perubahan.
      await hrScheduleOpenDetail(id);

      hrScheduleNotify(
        "Peserta berhasil ditambahkan ke jadwal."
      );

    } catch (error) {
      hrScheduleNotify(
        error.message || "Gagal menambahkan peserta."
      );

      add.disabled = false;
      add.textContent = "Tambahkan";
    }
  });
}
    hrScheduleRenderList();
  }catch(e){hrScheduleNotify(e.message);}
}
let HR_SCHEDULE_ACTION_CONFIRM_PROMISE = null;

/**
 * Konfirmasi custom untuk aksi finalisasi dan penghapusan Draft.
 * Tutup via tombol X, Batal, klik backdrop, atau tombol Escape.
 */
function hrScheduleConfirmAction({title="Konfirmasi", message="Apakah Anda yakin?", confirmText="Ya, Lanjutkan", danger=false}={}){
  if(HR_SCHEDULE_ACTION_CONFIRM_PROMISE) return HR_SCHEDULE_ACTION_CONFIRM_PROMISE;
  hrScheduleEnsureManageTableStyles();

  HR_SCHEDULE_ACTION_CONFIRM_PROMISE = new Promise(resolve=>{
    const overlay=document.createElement("div");
    overlay.className="schedule-confirm-overlay schedule-action-confirm-overlay";
    overlay.innerHTML=`
      <section class="schedule-confirm-dialog schedule-action-confirm-dialog" role="alertdialog" aria-modal="true" aria-labelledby="scheduleActionConfirmTitle" aria-describedby="scheduleActionConfirmText">
        <div class="schedule-action-confirm-heading">
          <h4 id="scheduleActionConfirmTitle"></h4>
          <button type="button" class="schedule-action-confirm-close" aria-label="Tutup" title="Tutup">×</button>
        </div>
        <p id="scheduleActionConfirmText"></p>
        <div class="schedule-confirm-actions">
          <button type="button" class="btn btn-outline" data-action-confirm="no">Batal</button>
          <button type="button" class="btn ${danger ? "btn-danger" : "btn-primary"}" data-action-confirm="yes"></button>
        </div>
      </section>`;
    overlay.querySelector("#scheduleActionConfirmTitle").textContent=title;
    overlay.querySelector("#scheduleActionConfirmText").textContent=message;

    const yesButton=overlay.querySelector('[data-action-confirm="yes"]');
    const noButton=overlay.querySelector('[data-action-confirm="no"]');
    const closeButton=overlay.querySelector(".schedule-action-confirm-close");
    yesButton.textContent=confirmText;

    let settled=false;
    const finish=value=>{
      if(settled)return;
      settled=true;
      document.removeEventListener("keydown",onKey,true);
      overlay.remove();
      HR_SCHEDULE_ACTION_CONFIRM_PROMISE=null;
      resolve(value);
    };
    const onKey=e=>{
      if(e.key==="Escape"){
        e.preventDefault();
        e.stopImmediatePropagation();
        finish(false);
      }
    };

    // Listener dipasang langsung pada tombol agar tidak bergantung pada
    // bubbling/delegasi event dari elemen overlay.
    yesButton.addEventListener("click",e=>{
      e.preventDefault();
      e.stopPropagation();
      finish(true);
    });
    noButton.addEventListener("click",e=>{
      e.preventDefault();
      e.stopPropagation();
      finish(false);
    });
    closeButton.addEventListener("click",e=>{
      e.preventDefault();
      e.stopPropagation();
      finish(false);
    });
    overlay.addEventListener("click",e=>{
      if(e.target===overlay)finish(false);
    });

    document.addEventListener("keydown",onKey,true);
    document.body.appendChild(overlay);
    requestAnimationFrame(()=>yesButton.focus());
  });
  return HR_SCHEDULE_ACTION_CONFIRM_PROMISE;
}

function hrScheduleShowIncompleteTestModal(participants){
  const names=(participants||[]).map(p=>p.nama||p.name||p.employeeId||"Peserta").slice(0,12);
  const remaining=(participants||[]).length-names.length;
  const overlay=document.createElement("div");
  overlay.id="hrIncompleteTestModal";
  overlay.style.cssText="position:fixed;inset:0;z-index:15001;display:flex;align-items:center;justify-content:center;padding:20px;background:rgba(2,8,19,.78)";
  overlay.innerHTML=`<section role="dialog" aria-modal="true" aria-labelledby="hrIncompleteTestTitle" style="width:min(480px,100%);padding:26px;border:1px solid rgba(248,113,113,.35);border-radius:18px;background:#17263d;color:#edf4ff;box-shadow:0 24px 70px rgba(0,0,0,.5)">
    <div style="width:52px;height:52px;margin:0 auto 14px;border-radius:16px;display:grid;place-items:center;background:rgba(248,113,113,.13);color:#f87171;font-size:25px">!</div>
    <h3 id="hrIncompleteTestTitle" style="margin:0 0 9px;text-align:center">Sesi Belum Bisa Diselesaikan</h3>
    <p style="margin:0 0 12px;color:#b8c7d9;text-align:center;line-height:1.6;font-size:14px">Masih ada <strong style="color:#fff">${(participants||[]).length} peserta</strong> yang belum menyelesaikan tes. Sesi hanya dapat diselesaikan setelah seluruh peserta menyelesaikan psikotes.</p>
    <ul style="margin:0 0 12px;padding-left:22px;color:#d8e3f1;font-size:13px;line-height:1.7">${names.map(n=>`<li>${hrEscape(n)}</li>`).join("")}${remaining>0?`<li>dan ${remaining} peserta lainnya</li>`:""}</ul>
    <div style="display:flex;justify-content:center"><button type="button" class="btn btn-primary" data-close-incomplete-test> Mengerti </button></div>
  </section>`;
  document.body.appendChild(overlay);
  overlay.addEventListener("click",e=>{if(e.target===overlay||e.target.closest("[data-close-incomplete-test]"))overlay.remove();});
}

async function hrScheduleFinalize(scheduleId){
  if(!hrScheduleCanWrite())throw new Error("Akun Anda tidak memiliki izin untuk menyelesaikan sesi.");
  const item=HR_SCHEDULE_STATE.items.find(x=>String(x.scheduleId)===String(scheduleId));
  if(!item)throw new Error("Sesi tidak ditemukan.");
  if(hrScheduleIsCompleted(item))return;
  const latest=await hrApiRequest(HR_CONFIG.ACTIONS.SCHEDULE_DATA,{idToken:HR_STATE.idToken,scheduleId});
  if(!latest||latest.ok!==true)throw new Error(latest?.msg||latest?.error||"Status peserta tidak dapat diverifikasi.");
  const incomplete=(Array.isArray(latest.participants)?latest.participants:[]).filter(p=>!p.completed);
  if(incomplete.length){
    hrScheduleShowIncompleteTestModal(incomplete);
    return;
  }
  const confirmed=await hrScheduleConfirmAction({
    title:"Selesaikan Sesi?",
    message:`Tandai ${hrScheduleSessionName(item)} sebagai sesi selesai? Nomor Sesi Resmi akan diberikan berdasarkan urutan penyelesaian. Nomor Draft tetap dipertahankan.`,
    confirmText:"Ya, Selesaikan"
  });
  if(!confirmed)return;
  hrShowLoading("Memfinalisasi sesi...");
  try{
    const result=await hrApiRequest(HR_CONFIG.ACTIONS.FINALIZE_SCHEDULE,{idToken:HR_STATE.idToken,scheduleId});
    if(!result||result.ok!==true)throw new Error(result?.msg||result?.error||"Sesi gagal difinalisasi.");
    await hrScheduleLoad({force:true});
    await hrScheduleOpenDetail(scheduleId);
    hrScheduleNotify(`${result.namaSesi||"Sesi"} berhasil diselesaikan.`);
  }finally{hrHideLoading();}
}
async function hrScheduleDeleteDraft(scheduleId) {
  if (!hrScheduleCanWrite()) {
    throw new Error("Akun Anda tidak memiliki izin untuk menghapus Draft.");
  }

  const item = HR_SCHEDULE_STATE.items.find(
    x => String(x.scheduleId) === String(scheduleId)
  );

  if (!item) {
    throw new Error("Draft tidak ditemukan.");
  }

  if (String(item.status || "").trim() !== "Draft") {
    throw new Error("Hanya jadwal berstatus Draft yang dapat dihapus.");
  }

  const currentParticipants=Array.isArray(HR_SCHEDULE_STATE.currentSchedule?.participants)
    ? HR_SCHEDULE_STATE.currentSchedule.participants : [];
  const draftHasStartedParticipant=currentParticipants.some(x=>Boolean(x.completed) || (x.hasToken && String(x.tokenStatus||"").toLowerCase() !== "baru"));
  if(draftHasStartedParticipant){
    throw new Error("Draft tidak dapat dihapus karena minimal satu peserta sudah memulai atau menyelesaikan tes.");
  }

  const confirmed = await hrScheduleConfirmAction({
    title:"Hapus Draft?",
    message:`Hapus ${hrScheduleSessionName(item)}? Seluruh peserta akan dilepas dan token baru yang terkait akan dihapus. Master identitas peserta tetap disimpan. Draft tidak dapat dihapus jika minimal satu peserta sudah memulai tes. Tindakan ini tidak dapat dibatalkan.`,
    confirmText:"Ya, Hapus Draft",
    danger:true
  });

  if (!confirmed) return;

  hrShowLoading("Menghapus Draft...");

  try {
    const result = await hrApiRequest(
      HR_CONFIG.ACTIONS.DELETE_DRAFT,
      {
        idToken: HR_STATE.idToken,
        scheduleId: scheduleId
      }
    );

    if (!result || result.ok !== true) {
      throw new Error(
        result?.msg || result?.error || "Draft gagal dihapus."
      );
    }

    HR_SCHEDULE_STATE.selectedScheduleId = null;
    HR_SCHEDULE_STATE.currentSchedule = null;

    hrScheduleCloseDetail();
    await hrScheduleLoad({ force: true });

    hrScheduleNotify("Draft berhasil dihapus.");
  } finally {
    hrHideLoading();
  }
}

function hrScheduleCloseDetail(){
  const host=$("scheduleDetail");
  if(host)host.hidden=true;
  document.body.classList.remove("schedule-detail-open");
}

function hrScheduleNextSessionName(){
  const max=HR_SCHEDULE_STATE.items.reduce((value,item)=>Math.max(value,Number(item.nomorDraft)||0),0);
  return `Draft #${max+1}`;
}
function hrScheduleOpenModal(){
  if(!hrScheduleCanWrite()){
    hrScheduleShowAccessDenied("menambahkan jadwal psikotes");
    return;
  }
  HR_SCHEDULE_STATE.selectedIds.clear();
  const modal=$("scheduleCreateModal");if(!modal)return;
  const sessionInput=$("scheduleDateInput");
  if(sessionInput){sessionInput.value=hrScheduleNextSessionName();sessionInput.readOnly=true;sessionInput.setAttribute("aria-readonly","true");}
  const search=$("scheduleParticipantSearch");if(search)search.value="";
  hrScheduleRenderParticipantChoices();hrScheduleUpdateSelectedCount();modal.hidden=false;
  setTimeout(()=>$("scheduleParticipantSearch")?.focus(),0);
}
function hrScheduleCloseModal(){const modal=$("scheduleCreateModal");if(modal)modal.hidden=true;}
function hrScheduleRenderParticipantChoices(){
  hrScheduleEnsureManageTableStyles();
  const host=$("scheduleParticipantChoices");if(!host)return;
  const q=String($("scheduleParticipantSearch")?.value||"").toLocaleLowerCase("id-ID");
  const rows=HR_SCHEDULE_STATE.participants.filter(p=>`${p.employeeId} ${p.nama}`.toLocaleLowerCase("id-ID").includes(q));
  host.innerHTML=rows.length?rows.map(p=>{
    const employeeId=String(p.employeeId||"").trim();
    const membership=HR_SCHEDULE_STATE.membershipByEmployeeId[employeeId];
    const identityLabel=employeeId.startsWith("PST-")?"ID Peserta":"Employee ID";
    if(membership){
      return `<div class="schedule-participant-option is-registered"><span>${hrEscape(p.nama)}<small>${identityLabel}: ${hrEscape(employeeId)} · Sudah terdaftar pada ${hrEscape(membership.sessionName)}</small></span><span class="schedule-participant-registered-badge">TERDAFTAR</span></div>`;
    }
    return `<label class="schedule-participant-option ${p.completed?'is-completed-eligible':''}"><input type="checkbox" value="${hrEscape(employeeId)}" ${HR_SCHEDULE_STATE.selectedIds.has(employeeId)?"checked":""}><span>${hrEscape(p.nama)}<small>${identityLabel}: ${hrEscape(employeeId)}${p.completed?' · Sudah tes · belum terdaftar di sesi':''}</small></span>${p.completed?'<span class="schedule-participant-completed-badge">SUDAH TES</span>':''}</label>`;
  }).join(""):'<div class="empty-state">Peserta tidak ditemukan.</div>';
}
function hrScheduleUpdateSelectedCount(){const el=$("scheduleSelectedCount");if(el)el.textContent=`${HR_SCHEDULE_STATE.selectedIds.size} peserta dipilih`;}
async function hrScheduleCreate(){
  if(!hrScheduleCanWrite())throw new Error("Akses membuat jadwal tidak tersedia.");
  
  const employeeIds=[...HR_SCHEDULE_STATE.selectedIds];
  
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
    const r=await hrApiRequest(HR_CONFIG.ACTIONS.CREATE_SCHEDULE,{idToken:HR_STATE.idToken,employeeIds});
    if(!r.ok)throw new Error(r.msg||r.error||"Jadwal gagal disimpan.");
    HR_SCHEDULE_STATE.selectedDate=null;
    HR_SCHEDULE_STATE.selectedScheduleId=r.scheduleId||null;
    // Update daftar sesi secara lokal dari respons create; hindari memuat
    // ulang seluruh jadwal, master peserta, dan membership setelah membuat Draft.
    if (r.scheduleId) {
      const createdItem = {
        scheduleId: r.scheduleId,
        nomorDraft: Number(r.nomorDraft) || null,
        nomorSesi: null,
        namaSesi: r.namaSesi || (Number(r.nomorDraft) ? `Draft #${r.nomorDraft}` : 'Draft'),
        status: 'Draft',
        tanggalTes: '',
        totalPeserta: Number(r.totalPeserta) || employeeIds.length
      };
      HR_SCHEDULE_STATE.items = [createdItem, ...HR_SCHEDULE_STATE.items.filter(x => String(x.scheduleId) !== String(r.scheduleId))];
      employeeIds.forEach(employeeId => {
        const person = HR_SCHEDULE_STATE.participants.find(x => String(x.employeeId) === String(employeeId));
        HR_SCHEDULE_STATE.membershipByEmployeeId[String(employeeId)] = {
          scheduleId: r.scheduleId,
          sessionName: createdItem.namaSesi,
          completed: Boolean(person?.completed)
        };
      });
      HR_SCHEDULE_STATE.lastLoadedAt = Date.now();
      hrScheduleRenderParticipantChoices();
      hrScheduleRenderList();
    }
    if(status){status.className="schedule-create-feedback is-success";status.innerHTML='<span aria-hidden="true">✓</span> Jadwal berhasil disimpan. Detail jadwal akan dibuka...';}
    if(btn){btn.innerHTML='<span aria-hidden="true">✓</span><span>Berhasil</span>';btn.classList.remove("is-loading");btn.classList.add("is-success");}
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
  if(!hrScheduleCanWrite())throw new Error("Akun Anda tidak memiliki izin untuk mengelola peserta pada jadwal.");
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
    .schedule-action-confirm-overlay{z-index:15000!important}
    .schedule-action-confirm-dialog{position:relative;animation:scheduleConfirmPop .16s ease-out}
    .schedule-action-confirm-heading{display:flex;align-items:flex-start;justify-content:space-between;gap:16px;margin-bottom:10px}
    .schedule-action-confirm-heading h4{padding-top:2px}
    .schedule-action-confirm-close{flex:0 0 32px;width:32px;height:32px;display:grid;place-items:center;border:1px solid rgba(174,189,209,.25);border-radius:9px;background:rgba(255,255,255,.05);color:#edf4ff;font-size:23px;line-height:1;cursor:pointer}
    .schedule-action-confirm-close:hover{background:rgba(255,255,255,.12)}
    [data-delete-draft-schedule]:disabled{opacity:.42!important;cursor:not-allowed!important;filter:saturate(.35)}
    @keyframes scheduleConfirmPop{from{opacity:0;transform:translateY(8px) scale(.98)}to{opacity:1;transform:translateY(0) scale(1)}}
    .schedule-participant-option.is-registered{display:flex!important;align-items:center!important;justify-content:space-between!important;gap:16px!important;background:rgba(59,130,246,.12)!important;border:1px solid rgba(96,165,250,.42)!important;color:#dbeafe!important}
    .schedule-participant-option.is-registered>span:first-child{min-width:0;flex:1}
    .schedule-participant-registered-badge{flex:0 0 auto;margin-left:auto;text-align:right;color:#93c5fd!important;font-size:11px;font-weight:800;letter-spacing:.04em}
    .schedule-participant-option.is-registered small{color:#bfdbfe!important}
    .schedule-create-feedback{width:100%;box-sizing:border-box;margin:12px 0;padding:11px 13px;border-radius:9px;font-size:13px;line-height:1.45}
    .schedule-create-feedback.is-loading{color:#c6d8f2;background:rgba(59,130,246,.12)}
    .schedule-create-feedback.is-success{color:#86efac;background:rgba(34,197,94,.13)}
    .schedule-create-feedback.is-error{color:#fca5a5;background:rgba(239,68,68,.12)}
    .schedule-btn-spinner{width:14px;height:14px;display:inline-block;border:2px solid rgba(255,255,255,.35);border-top-color:#fff;border-radius:50%;animation:scheduleBtnSpin .7s linear infinite;vertical-align:-2px;margin-right:7px}
    @keyframes scheduleBtnSpin{to{transform:rotate(360deg)}}
    #btnSubmitSchedule.is-loading{cursor:wait;opacity:.85}
    #btnSubmitSchedule.is-success{background:#16834b!important;border-color:#16834b!important}
    .schedule-tool-card[hidden]{display:none!important}
    .schedule-inline-add{display:flex;align-items:flex-start;gap:12px;margin:0 0 18px;padding:14px;border:1px solid rgba(126,157,196,.22);border-radius:12px;background:rgba(8,20,36,.38)}
    .schedule-inline-add-field{position:relative;flex:1;min-width:0}
    .schedule-search-results{position:absolute;z-index:5200;top:calc(100% - 2px);left:0;right:0;max-height:260px;overflow:auto;border:1px solid rgba(126,157,196,.35);border-radius:10px;background:#101d30;box-shadow:0 16px 35px rgba(0,0,0,.35)}
    .schedule-search-option{display:flex;width:100%;align-items:center;justify-content:space-between;gap:12px;padding:11px 13px;border:0;border-bottom:1px solid rgba(126,157,196,.14);background:transparent;color:#edf4ff;text-align:left;cursor:pointer}
    .schedule-search-option:hover{background:rgba(59,130,246,.16)}
    .schedule-search-option small{color:#9fb0c7;font-size:11px}
    .schedule-search-name{font-weight:650}
    .schedule-search-empty{padding:13px;color:#9fb0c7;font-size:12px}
    .schedule-inline-add-field input{width:100%;box-sizing:border-box;min-height:44px}
    .schedule-inline-add-field>small{display:block;margin:7px 2px 0;color:#9fb0c7;font-size:12px}
    .schedule-inline-add>.btn{min-height:44px;min-width:112px}
    .schedule-participant-completed{background:rgba(22,163,74,.16)!important}
    .schedule-search-option.is-completed{display:flex;align-items:center;justify-content:space-between;gap:12px;padding:11px 13px;background:rgba(22,163,74,.16);color:#dcfce7;cursor:not-allowed}
    .schedule-search-option.is-completed small{color:#86efac}
    .schedule-participant-option.is-completed{display:flex;align-items:center;justify-content:space-between;gap:12px;padding:12px 14px;border:1px solid rgba(74,222,128,.25);border-radius:9px;background:rgba(22,163,74,.14);color:#dcfce7}
    .schedule-participant-option.is-completed small{display:block;color:#86efac;font-size:11px}
    .schedule-participant-option.is-completed-eligible{border-color:rgba(212,175,55,.35);background:rgba(212,175,55,.10);color:#fef3c7}
    .schedule-participant-option.is-completed-eligible small{display:block;color:#fcd34d;font-size:11px}
    .schedule-search-option.is-completed-eligible{border-color:rgba(212,175,55,.35);background:rgba(212,175,55,.10);color:#fef3c7}
    .schedule-search-option.is-completed-eligible small{color:#fcd34d}
    .schedule-participant-completed-badge{white-space:nowrap;color:#86efac;font-size:11px;font-weight:700}
    .schedule-participant-completed td{border-color:rgba(74,222,128,.2)!important}
    .schedule-completed-label{display:block;margin-top:4px;color:#86efac;font-size:11px}
    .schedule-completed-lock{display:inline-block;padding:6px 10px;border-radius:7px;color:#86efac;background:rgba(22,163,74,.13);font-size:11px}
    .schedule-token-screen{position:fixed;inset:0;z-index:10000;display:flex;flex-direction:column;overflow:auto;padding:28px;box-sizing:border-box;background:#071321;color:#edf4ff}
    .schedule-token-screen[hidden]{display:none!important}
    .schedule-token-screen-head{display:flex;justify-content:space-between;align-items:center;gap:16px;max-width:1200px;width:100%;margin:0 auto 24px}
    .schedule-token-screen-grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(270px,1fr));gap:16px;max-width:1200px;width:100%;margin:0 auto}
    .schedule-token-card{padding:22px;border:1px solid rgba(126,157,196,.3);border-radius:16px;background:#17263d;box-shadow:0 12px 30px rgba(0,0,0,.22)}
    .schedule-token-card small{display:block;color:#aebdd1;font-size:12px;margin-bottom:7px}
    .schedule-token-card strong{display:block;font-size:18px;line-height:1.4;margin-bottom:18px}
    .schedule-token-code{padding:12px 14px;border-radius:10px;background:#0d1b2c;color:#7dd3fc;font-size:26px;font-weight:800;letter-spacing:4px;text-align:center}
    .schedule-token-screen-actions{display:flex;justify-content:center;gap:12px;margin:26px auto 0}
    .schedule-token-preview{position:fixed;inset:0;z-index:9999;display:flex;align-items:center;justify-content:center;padding:20px;box-sizing:border-box;background:rgba(2,8,19,.82);backdrop-filter:blur(6px)}
    .schedule-token-preview[hidden]{display:none!important}
    .schedule-token-preview-dialog{position:relative;display:flex;flex-direction:column;width:min(620px,100%);max-height:85vh;overflow-y:auto;overflow-x:hidden;padding:24px;border:1px solid rgba(126,157,196,.3);border-radius:16px;background:#17263d;color:#edf4ff;box-sizing:border-box}
    .schedule-token-preview-list{display:grid;gap:8px;margin:16px 0;max-height:none!important;overflow:visible!important}
    .standalone-token-dialog-head{display:flex;align-items:flex-start;justify-content:space-between;gap:16px;margin-bottom:8px}
    .standalone-token-dialog-head h3{margin:0}
    .standalone-token-close{flex:0 0 36px;width:36px;height:36px;border:1px solid rgba(159,176,199,.28);border-radius:9px;background:#0f1d30;color:#edf4ff;font-size:24px;line-height:1;cursor:pointer}
    .standalone-token-close:hover{background:#263b58;border-color:#6b8dbb}
    .standalone-token-close:focus-visible{outline:2px solid #60a5fa;outline-offset:2px}
    .schedule-token-preview-row{display:flex;justify-content:space-between;gap:12px;padding:11px 12px;border-radius:9px;background:#0f1d30}
    .schedule-token-preview-row small{color:#9fb0c7}

    .standalone-token-selectable{display:flex;align-items:center;justify-content:flex-start!important;gap:12px}
    .standalone-token-person{display:flex;flex-direction:column;align-items:flex-start;gap:4px;min-width:0;text-align:left}
    .standalone-token-person strong,.standalone-token-person small{text-align:left}
    .standalone-token-person small{color:#9fb0c7}
    .standalone-token-registered{display:flex;align-items:center;justify-content:flex-start!important;gap:12px;border:1px solid rgba(96,165,250,.38);background:rgba(37,99,235,.16)!important;color:#dbeafe}
    .standalone-token-lock-mark{color:#60a5fa;font-size:13px;flex:0 0 auto}
    .standalone-token-registered-note{color:#93c5fd!important}
    .standalone-token-registered-badge{margin-left:auto;flex:0 0 auto;text-align:right;color:#93c5fd;font-size:11px;font-weight:800;letter-spacing:.04em}

    .standalone-token-search{display:flex;align-items:center;gap:10px;width:100%;min-height:48px;box-sizing:border-box;padding:0 14px;margin:14px 0 16px;border:1px solid rgba(130,157,192,.28);border-radius:11px;background:#0f1d30;color:#9fb0c7;transition:border-color .18s ease,box-shadow .18s ease}
    .standalone-token-search:focus-within{border-color:#4b91f5;box-shadow:0 0 0 3px rgba(59,130,246,.16)}
    .standalone-token-search-icon{font-size:23px;line-height:1;color:#8fa9c8}
    .standalone-token-search input{flex:1;min-width:0;height:46px;border:0!important;outline:0!important;box-shadow:none!important;background:transparent!important;color:#edf4ff!important;padding:0!important;font:inherit}
    .standalone-token-search-hint{font-size:11px;color:#7186a3;white-space:nowrap}
    .standalone-token-review-row{display:grid;grid-template-columns:minmax(0,1fr) minmax(190px,240px);align-items:center;gap:18px;padding:14px 16px;border-radius:10px;background:#0f1d30}
    .standalone-token-review-person{display:flex;align-items:flex-start;gap:12px;min-width:0;text-align:left}
    .standalone-token-review-number{flex:0 0 22px;color:#8fb8f5;font-weight:800;text-align:left}
    .standalone-token-review-identity{display:flex;flex-direction:column;align-items:flex-start;gap:5px;min-width:0;text-align:left}
    .standalone-token-review-identity strong{display:block;text-align:left;overflow-wrap:anywhere}
    .standalone-token-review-identity small{display:block;text-align:left;color:#9fb0c7}
    .standalone-token-session-info{display:flex;flex-direction:column;align-items:flex-start;gap:4px;padding:9px 11px;border:1px solid rgba(148,163,184,.18);border-radius:8px;background:rgba(148,163,184,.06);text-align:left}
    .standalone-token-session-info strong{font-size:12px;color:#cbd5e1}
    .standalone-token-session-info small{font-size:11px;color:#94a3b8}
    .standalone-token-session-info.is-active{border-color:rgba(52,211,153,.3);background:rgba(16,185,129,.09)}
    .standalone-token-session-info.is-active strong{color:#6ee7b7}
    .standalone-token-session-info.is-active small{color:#a7f3d0}
    @media(max-width:560px){.standalone-token-review-row{grid-template-columns:1fr;gap:10px}.standalone-token-session-info{margin-left:34px}.standalone-token-search-hint{display:none}}

    @media(max-width:640px){.schedule-inline-add{flex-direction:column}.schedule-inline-add>.btn{width:100%}.schedule-token-screen{padding:16px}.schedule-token-screen-head{align-items:flex-start}.schedule-token-screen-actions{flex-direction:column;width:100%}.schedule-token-screen-actions button{width:100%}}
    @media print{body>*:not(#scheduleTokenScreen){display:none!important}#scheduleTokenScreen{position:static!important;overflow:visible!important;background:#fff!important;color:#111!important;padding:0!important}#scheduleTokenScreen .schedule-token-card{break-inside:avoid;background:#fff!important;color:#111!important;border:1px solid #999!important;box-shadow:none!important}#scheduleTokenScreen .schedule-token-code{background:#eee!important;color:#111!important}#scheduleTokenScreen .schedule-token-screen-actions,#scheduleTokenScreen .schedule-token-screen-head button{display:none!important}}
  `;
  document.head.appendChild(style);
}

function hrScheduleOpenManageParticipants(){
  try{
    hrScheduleRequireSelectedDraft();
    hrScheduleEnsureManageTableStyles();
    const modal=hrScheduleEnsureActionModal();
    $("scheduleActionTitle").textContent="Kelola Peserta";
    $("scheduleActionSubtitle").textContent=`${HR_SCHEDULE_STATE.currentSchedule.schedule.namaSesi||HR_SCHEDULE_STATE.currentSchedule.schedule.sessionName||"Sesi"} · atur peserta pada sesi ini`;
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

function hrScheduleEnsureTokenFlow(){
  hrScheduleEnsureManageTableStyles();
  let preview=$("scheduleTokenPreview");
  if(!preview){
    preview=document.createElement("div");preview.id="scheduleTokenPreview";preview.className="schedule-token-preview";preview.hidden=true;
    preview.innerHTML=`<section class="schedule-token-preview-dialog" role="dialog" aria-modal="true" aria-labelledby="scheduleTokenPreviewTitle"><h3 id="scheduleTokenPreviewTitle">Konfirmasi Penerbitan Token</h3><p id="scheduleTokenPreviewText">Periksa peserta sebelum menerbitkan token.</p><div id="scheduleTokenPreviewList" class="schedule-token-preview-list"></div><div class="schedule-modal-actions"><button type="button" class="btn btn-outline" data-token-cancel>Batal</button><button type="button" class="btn btn-primary" id="btnConfirmScheduleTokens">Konfirmasi & Terbitkan Token</button></div><p id="scheduleTokenPreviewMessage" role="status"></p></section>`;
    document.body.appendChild(preview);
  }
  let screen=$("scheduleTokenScreen");
  if(!screen){
    screen=document.createElement("div");screen.id="scheduleTokenScreen";screen.className="schedule-token-screen";screen.hidden=true;
    screen.innerHTML=`<div class="schedule-token-screen-head"><div><h2>Token Peserta</h2><p id="scheduleTokenScreenSubtitle">Token berhasil diterbitkan.</p></div><button type="button" class="btn btn-close" data-close-token-screen aria-label="Tutup">×</button></div><div id="scheduleTokenScreenGrid" class="schedule-token-screen-grid"></div><div class="schedule-token-screen-actions"><button type="button" class="btn btn-secondary" id="btnPrintScheduleTokens">Cetak Token</button><button type="button" class="btn btn-primary" data-close-token-screen>Selesai</button></div>`;
    document.body.appendChild(screen);
    screen.addEventListener("click",e=>{if(e.target.closest("[data-close-token-screen]"))screen.hidden=true;});
    screen.querySelector("#btnPrintScheduleTokens").addEventListener("click",()=>window.print());
  }
  return {preview,screen};
}

async function hrScheduleOpenAddNewParticipant(){
  if(!hrScheduleCanWrite())return;
  const schedule=HR_SCHEDULE_STATE.currentSchedule?.schedule;
  if(!HR_SCHEDULE_STATE.selectedScheduleId){hrScheduleNotify("Pilih jadwal terlebih dahulu.");return;}
  if(String(schedule?.status||"")!=="Draft"){hrScheduleNotify("Token hanya dapat disiapkan dari jadwal berstatus Draft.");return;}
  const ui=hrScheduleEnsureTokenFlow();
  const preview=ui.preview;const screen=ui.screen;
  const list=$("scheduleTokenPreviewList");const message=$("scheduleTokenPreviewMessage");
  preview.hidden=false;message.textContent="Menyiapkan daftar token...";
  const confirm=$("btnConfirmScheduleTokens");confirm.disabled=true;
  let prepared;
  try{
    prepared=await hrApiRequest("hrPrepareScheduleTokens",{idToken:HR_STATE.idToken,scheduleId:HR_SCHEDULE_STATE.selectedScheduleId});
    if(!prepared.ok)throw new Error(prepared.msg||prepared.error||"Gagal menyiapkan token.");
    HR_SCHEDULE_STATE.pendingTokenBatchId=prepared.batchId;
    const items=prepared.items||[];
    const eligible=items.filter(x=>!x.completed);
    list.innerHTML=items.map(x=>`<div class="schedule-token-preview-row"><span><strong>${hrEscape(x.nama)}</strong><br><small>${hrEscape(x.employeeId)}</small></span><span>${x.completed?'<small style="color:#86efac">Sudah tes · tidak diterbitkan ulang</small>':x.existingToken?'<small style="color:#7dd3fc">Token permanen akan digunakan kembali</small>':'<small>Token baru akan diterbitkan</small>'}</span></div>`).join("");
    $("scheduleTokenPreviewText").textContent=`${eligible.length} peserta akan menerima atau menggunakan kembali token. Peserta yang sudah memiliki nilai tidak akan menerima token baru.`;
    message.textContent="Periksa daftar peserta. Token akan disimpan ke spreadsheet setelah konfirmasi.";
    confirm.disabled=eligible.length===0;
  }catch(error){message.textContent=error.message;confirm.disabled=true;}
  preview.querySelector("[data-token-cancel]").onclick=()=>{preview.hidden=true;HR_SCHEDULE_STATE.pendingTokenBatchId=null;};
  confirm.onclick=async()=>{
    const batchId=HR_SCHEDULE_STATE.pendingTokenBatchId;if(!batchId)return;
    confirm.disabled=true;confirm.innerHTML='<span class="schedule-btn-spinner"></span>Menyimpan token...';
    try{
      const result=await hrApiRequest("hrConfirmScheduleTokens",{idToken:HR_STATE.idToken,batchId});
      if(!result.ok)throw new Error(result.msg||result.error||"Token gagal diterbitkan.");
      preview.hidden=true;HR_SCHEDULE_STATE.pendingTokenBatchId=null;
      hrScheduleCloseDetail();
      const issued=(result.items||[]).filter(x=>!x.completed&&x.token);
      $("scheduleTokenScreenSubtitle").textContent=`${issued.length} token tersimpan ke spreadsheet · ${new Date().toLocaleString("id-ID")}`;
      $("scheduleTokenScreenGrid").innerHTML=issued.map(x=>`<article class="schedule-token-card"><small>NAMA LENGKAP</small><strong>${hrEscape(x.nama)}</strong><small>KODE TOKEN</small><div class="schedule-token-code">${hrEscape(x.token)}</div>${x.existingToken?'<small style="margin-top:10px;color:#7dd3fc">Token permanen · digunakan kembali</small>':''}</article>`).join("");
      screen.hidden=false;
      // Hindari memuat ulang jadwal, master peserta, dan membership setelah token terbit.
      // Hasil token sudah dikembalikan server dan langsung ditampilkan di layar ini.
      hrScheduleNotify("Token berhasil disimpan ke sheet Tokens.");
    }catch(error){message.textContent=error.message;confirm.disabled=false;confirm.textContent="Coba Lagi";}
  };
}

async function hrScheduleOpenStandaloneTokenFlow(){
  if(!hrScheduleCanWrite()){hrScheduleShowAccessDenied("menerbitkan token psikotes");return;}
  let modal=$("standaloneTokenModal");
  if(!modal){
    modal=document.createElement("div");modal.id="standaloneTokenModal";modal.className="schedule-token-preview";modal.hidden=true;
    modal.innerHTML=`<section class="schedule-token-preview-dialog" role="dialog" aria-modal="true" aria-labelledby="standaloneTokenTitle">
      <div class="standalone-token-dialog-head"><div><h3 id="standaloneTokenTitle">Terbitkan Token Mandiri</h3></div><button type="button" class="standalone-token-close" data-standalone-token-close aria-label="Tutup dialog" title="Tutup">×</button></div>
      <p id="standaloneTokenDescription">Pilih peserta dari database yang terlambat atau baru bergabung. Token diterbitkan tanpa mengacu pada sesi Draft maupun sesi yang sedang berjalan.</p>
      <div id="standaloneTokenPicker">
        <label class="standalone-token-search" for="standaloneTokenSearch">
          <span class="standalone-token-search-icon" aria-hidden="true">⌕</span>
          <input id="standaloneTokenSearch" type="search" placeholder="Cari nama atau Employee ID..." aria-label="Cari peserta">
          <span class="standalone-token-search-hint">Cari peserta</span>
        </label>
        <div id="standaloneTokenParticipants" class="schedule-token-preview-list" style="max-height:360px;overflow:auto"></div>
        <p id="standaloneTokenCount" role="status">0 peserta dipilih</p>
      </div>
      <div id="standaloneTokenReview" hidden>
        <p style="margin:8px 0 12px;color:#a9b8ca">Periksa kembali peserta berikut sebelum token diterbitkan.</p>
        <div id="standaloneTokenSelectedList" class="schedule-token-preview-list" style="max-height:360px;overflow:auto"></div>
        <p id="standaloneTokenReviewCount" role="status"></p>
      </div>
      <p id="standaloneTokenMessage" role="status"></p>
      <div class="schedule-modal-actions">
        <button type="button" class="btn btn-outline" data-standalone-token-close>Batal</button>
        <button type="button" class="btn btn-outline" id="btnBackStandaloneToken" hidden>Kembali</button>
        <button type="button" class="btn btn-primary" id="btnReviewStandaloneTokens">Lihat Pilihan</button>
        <button type="button" class="btn btn-primary" id="btnIssueStandaloneTokens" hidden>Terbitkan Token</button>
      </div>
    </section>`;
    document.body.appendChild(modal);
    modal.addEventListener("click",e=>{
      if(e.target===modal||e.target.closest("[data-standalone-token-close]")){
        modal.hidden=true;
        if(modal._standaloneEscapeHandler)document.removeEventListener("keydown",modal._standaloneEscapeHandler);
      }
    });
  }
  const search=$("standaloneTokenSearch"),host=$("standaloneTokenParticipants"),count=$("standaloneTokenCount"),message=$("standaloneTokenMessage");
  const picker=$("standaloneTokenPicker"),review=$("standaloneTokenReview"),selectedHost=$("standaloneTokenSelectedList");
  const reviewCount=$("standaloneTokenReviewCount"),viewBtn=$("btnReviewStandaloneTokens"),backBtn=$("btnBackStandaloneToken"),issue=$("btnIssueStandaloneTokens");
  let selected=new Set();
  const getSelectedParticipants=()=>[...(HR_SCHEDULE_STATE.participants||[])].filter(p=>{
    const id=String(p.participantId||p.idPeserta||p.id||p.employeeId||"");
    return selected.has(id);
  });
  const render=()=>{
    const q=String(search.value||"").toLocaleLowerCase("id-ID");
    const rows=(HR_SCHEDULE_STATE.participants||[]).filter(p=>`${p.nama||""} ${p.employeeId||""}`.toLocaleLowerCase("id-ID").includes(q));
    host.innerHTML=rows.length?rows.map(p=>{
      const pid=String(p.participantId||p.idPeserta||p.id||p.employeeId||"");
      const employeeId=String(p.employeeId||"").trim();
      const membership=employeeId?HR_SCHEDULE_STATE.membershipByEmployeeId?.[employeeId]:null;
      const completed=Boolean(p.completed||String(p.statusTes||"").toLowerCase()==="sudah tes"||p.status==="selesai");
      const hasToken=Boolean(p.hasToken||p.token||p.tokenStatus);
      const locked=completed||Boolean(membership)||hasToken;
      if(membership||hasToken){
        const lockNote=membership?`Sudah terdaftar pada ${hrEscape(membership.sessionName||"sesi lain")}`:"Token sudah diterbitkan sebelumnya";
        return `<div class="schedule-token-preview-row standalone-token-registered" aria-disabled="true">
          <span class="standalone-token-lock-mark">●</span>
          <span class="standalone-token-person">
            <strong>${hrEscape(p.nama||"Tanpa nama")}</strong>
            <small>${hrEscape(employeeId||pid)}</small>
            <small class="standalone-token-registered-note">${lockNote}</small>
          </span>
          <span class="standalone-token-registered-badge">TERDAFTAR</span>
        </div>`;
      }
      return `<label class="schedule-token-preview-row standalone-token-selectable" style="${completed?"opacity:.55":""}">
        <input type="checkbox" value="${hrEscape(pid)}" ${selected.has(pid)?"checked":""} ${locked?"disabled":""}>
        <span class="standalone-token-person"><strong>${hrEscape(p.nama||"Tanpa nama")}</strong><small>${hrEscape(employeeId||pid)}${completed?" · Sudah tes":""}</small></span>
      </label>`;
    }).join(""):'<div class="empty-state">Peserta tidak ditemukan.</div>';
    count.textContent=`${selected.size} peserta dipilih`;
    viewBtn.disabled=selected.size===0;
  };
  const showPicker=()=>{
    picker.hidden=false;review.hidden=true;viewBtn.hidden=false;backBtn.hidden=true;issue.hidden=true;
    $("standaloneTokenTitle").textContent="Terbitkan Token Mandiri";
    $("standaloneTokenDescription").hidden=false;
  };
  host.onchange=e=>{
    if(e.target.type!=="checkbox")return;
    e.target.checked?selected.add(e.target.value):selected.delete(e.target.value);
    count.textContent=`${selected.size} peserta dipilih`;
    viewBtn.disabled=selected.size===0;
  };
  search.value="";search.oninput=render;message.textContent="";showPicker();render();modal.hidden=false;
  if(modal._standaloneEscapeHandler)document.removeEventListener("keydown",modal._standaloneEscapeHandler);
  modal._standaloneEscapeHandler=e=>{
    if(e.key==="Escape"&&!modal.hidden){
      e.preventDefault();modal.hidden=true;
      document.removeEventListener("keydown",modal._standaloneEscapeHandler);
      modal._standaloneEscapeHandler=null;
    }
  };
  document.addEventListener("keydown",modal._standaloneEscapeHandler);
  modal.querySelector("[data-standalone-token-close]")?.focus();
  viewBtn.onclick=()=>{
    const people=getSelectedParticipants();
    if(!people.length){message.textContent="Pilih minimal satu peserta terlebih dahulu.";return;}
    const ongoing=hrScheduleGetOngoingSession();
    selectedHost.innerHTML=people.map((p,i)=>{
      const pid=String(p.participantId||p.idPeserta||p.id||p.employeeId||"");
      const sessionInfo=ongoing
        ? `<span class="standalone-token-session-info is-active"><strong>${hrEscape(hrScheduleSessionName(ongoing))}</strong><small>Sedang berlangsung</small></span>`
        : `<span class="standalone-token-session-info"><strong>Belum ada sesi aktif</strong><small>Peserta diproses sebagai token mandiri</small></span>`;
      return `<div class="standalone-token-review-row">
        <div class="standalone-token-review-person">
          <span class="standalone-token-review-number">${i+1}.</span>
          <div class="standalone-token-review-identity">
            <strong>${hrEscape(p.nama||"Tanpa nama")}</strong>
            <small>${hrEscape(p.employeeId||pid)}</small>
          </div>
        </div>
        ${sessionInfo}
      </div>`;
    }).join("");
    reviewCount.textContent=`Total ${people.length} peserta dipilih`;
    picker.hidden=true;review.hidden=false;viewBtn.hidden=true;backBtn.hidden=false;issue.hidden=false;
    $("standaloneTokenTitle").textContent="Periksa Peserta Terpilih";
    $("standaloneTokenDescription").hidden=true;
    message.textContent="";
  };
  backBtn.onclick=()=>{showPicker();message.textContent="";};
  issue.onclick=async()=>{
    if(!selected.size)return;
    issue.disabled=true;issue.textContent="Menerbitkan...";
    message.textContent="Mengirim permintaan penerbitan token mandiri...";
    try{
      const result=await hrApiRequest("hrIssueStandaloneTokens",{
        idToken:HR_STATE.idToken,
        participantIds:[...selected]
      });
      if(!result?.ok)throw new Error(result?.msg||result?.error||"Backend belum mendukung penerbitan token mandiri.");
      modal.hidden=true;
      const ui=hrScheduleEnsureTokenFlow();
      const issued=Array.isArray(result.items)?result.items:[];
      const issuedIds=new Set(issued.map(x=>String(x.participantId||"")));
      (HR_SCHEDULE_STATE.participants||[]).forEach(p=>{const pid=String(p.participantId||p.idPeserta||p.id||"");if(issuedIds.has(pid)){p.hasToken=true;p.tokenStatus="baru";}});
      $("scheduleTokenScreenSubtitle").textContent=`${issued.length} token mandiri berhasil diterbitkan · ${new Date().toLocaleString("id-ID")}`;
      $("scheduleTokenScreenGrid").innerHTML=issued.map(x=>`<article class="schedule-token-card"><small>NAMA LENGKAP</small><strong>${hrEscape(x.nama)}</strong><small>KODE TOKEN</small><div class="schedule-token-code">${hrEscape(x.token)}</div></article>`).join("");
      ui.screen.hidden=false;
      // Tidak perlu reload seluruh dashboard setelah penerbitan token mandiri.
      // Daftar token yang baru diterbitkan sudah tampil dari respons server.
    }catch(error){message.textContent=error.message;issue.disabled=false;}
    finally{issue.textContent="Terbitkan Token";}
  };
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


function hrScheduleOpenMasterParticipantModal(){
  if(!hrScheduleCanWrite()){hrScheduleShowAccessDenied("menambahkan peserta ke database peserta");return;}
  let modal=$("masterParticipantModal");
  if(!modal){
    modal=document.createElement("div");
    modal.id="masterParticipantModal";
    modal.className="schedule-action-modal";
    modal.style.cssText="position:fixed;inset:0;z-index:12000;display:flex;align-items:center;justify-content:center;padding:20px;background:rgba(2,8,19,.78);";
    modal.innerHTML=`<section role="dialog" aria-modal="true" aria-labelledby="masterParticipantTitle" style="width:min(520px,100%);padding:24px;border:1px solid rgba(126,157,196,.3);border-radius:16px;background:#17263d;color:#edf4ff;box-shadow:0 24px 70px rgba(0,0,0,.5)">
      <div style="display:flex;justify-content:space-between;align-items:center;gap:12px"><div><h3 id="masterParticipantTitle" style="margin:0 0 6px">Tambah Peserta</h3><p style="margin:0;color:#aebdd1;font-size:13px">Daftarkan peserta ke master. Peserta tidak otomatis masuk ke jadwal tes.</p></div><button type="button" class="btn btn-close" data-master-close aria-label="Tutup">×</button></div>
      <form id="masterParticipantForm" style="display:grid;gap:14px;margin-top:22px">
        <label style="display:grid;gap:7px;font-size:13px">Nama Lengkap<input id="masterParticipantName" type="text" maxlength="150" required autocomplete="name" placeholder="Masukkan nama lengkap"></label>
        <label style="display:grid;gap:7px;font-size:13px">Employee ID (opsional jika belum tersedia)<input id="masterParticipantEmployeeId" type="text" maxlength="80" autocomplete="off" placeholder="Masukkan Employee ID"></label>
        <label style="display:flex;align-items:center;gap:9px;font-size:13px"><input id="masterParticipantNoEmployeeId" type="checkbox"> Belum memiliki Employee ID</label>
        <div id="masterParticipantFeedback" role="status" style="font-size:13px;color:#aebdd1"></div>
        <div style="display:flex;justify-content:flex-end;gap:10px"><button type="button" class="btn btn-outline" data-master-close>Batal</button><button type="submit" class="btn btn-primary" id="masterParticipantSave">Simpan ke Master</button></div>
      </form></section>`;
    document.body.appendChild(modal);
    modal.addEventListener("click",e=>{if(e.target===modal||e.target.closest("[data-master-close]"))modal.remove();});
    const checkbox=$("masterParticipantNoEmployeeId"), employee=$("masterParticipantEmployeeId");
    checkbox.addEventListener("change",()=>{employee.disabled=checkbox.checked;if(checkbox.checked)employee.value="";});
    $("masterParticipantForm").addEventListener("submit",async e=>{
      e.preventDefault();
      const nama=$("masterParticipantName").value.trim();
      const employeeId=$("masterParticipantEmployeeId").value.trim();
      const noEmployeeId=checkbox.checked;
      const feedback=$("masterParticipantFeedback"),save=$("masterParticipantSave");
      if(!nama){feedback.textContent="Nama lengkap wajib diisi.";return;}
      if(!employeeId&&!noEmployeeId){feedback.textContent="Isi Employee ID atau centang Belum memiliki Employee ID.";return;}
      save.disabled=true;save.textContent="Menyimpan...";
      try{
        const result=await hrApiRequest("hrCreateMasterParticipant",{idToken:HR_STATE.idToken,nama,employeeId,noEmployeeId});
        if(!result?.ok)throw new Error(result?.msg||result?.error||"Gagal menyimpan peserta.");
        feedback.textContent=`Berhasil disimpan. ID Peserta: ${result.data.participantId}`;
        const created=result.data;
        if(Array.isArray(HR_SCHEDULE_STATE.participants)){
          HR_SCHEDULE_STATE.participants.push({participantId:created.participantId,employeeId:created.employeeId||"",nama:created.nama,statusTes:created.statusTes||"Belum Tes",completed:false});
          hrScheduleRenderParticipantChoices();
        }
        setTimeout(()=>modal.remove(),700);
        hrScheduleNotify("Peserta berhasil ditambahkan ke master Peserta. Belum dimasukkan ke jadwal.");
      }catch(err){feedback.textContent=err.message;save.disabled=false;save.textContent="Simpan ke Master";}
    });
  }
  $("masterParticipantName")?.focus();
}

function hrScheduleBind(){const on=(id,ev,fn)=>$(id)?.addEventListener(ev,fn);
  on("btnSchedulePrev","click",()=>{HR_SCHEDULE_STATE.month=new Date(HR_SCHEDULE_STATE.month.getFullYear(),HR_SCHEDULE_STATE.month.getMonth()-1,1);hrScheduleRenderCalendar();});
  on("btnScheduleNext","click",()=>{HR_SCHEDULE_STATE.month=new Date(HR_SCHEDULE_STATE.month.getFullYear(),HR_SCHEDULE_STATE.month.getMonth()+1,1);hrScheduleRenderCalendar();});
  on("scheduleCalendarDays","click",e=>{const day=e.target.closest("[data-schedule-date]");if(!day)return;const key=day.dataset.scheduleDate;HR_SCHEDULE_STATE.selectedDate=HR_SCHEDULE_STATE.selectedDate===key?null:key;hrScheduleRenderCalendar();hrScheduleRenderList();});
  document.addEventListener("keydown",e=>{
    if(e.key==="Escape"){
      const masterModal=$("masterParticipantModal");
      if(masterModal){masterModal.remove();return;}
      const tokenChooser=$("scheduleTokenScheduleChooser");
      if(tokenChooser){tokenChooser.remove();return;}
      const tokenPreview=$("scheduleTokenPreview");
      if(tokenPreview && !tokenPreview.hidden){tokenPreview.hidden=true;HR_SCHEDULE_STATE.pendingTokenBatchId=null;return;}
      const tokenScreen=$("scheduleTokenScreen");
      if(tokenScreen && !tokenScreen.hidden){tokenScreen.hidden=true;return;}
      const actionModal=$("scheduleActionModal");
      if(actionModal && !actionModal.hidden){actionModal.hidden=true;return;}
      const createModal=$("scheduleCreateModal");
      if(createModal && !createModal.hidden){hrScheduleCloseModal();return;}
      if(!$("scheduleDetail")?.hidden)hrScheduleCloseDetail();
    }
  });on("scheduleDetail","click",e=>{
  const finalize=e.target.closest("[data-finalize-schedule]");
  if(finalize){e.preventDefault();hrScheduleFinalize(finalize.dataset.finalizeSchedule).catch(err=>hrScheduleNotify(err.message));return;}
    const deleteDraft = e.target.closest("[data-delete-draft-schedule]");
  if (deleteDraft) {
    e.preventDefault();
    e.stopPropagation();
    hrScheduleDeleteDraft(deleteDraft.dataset.deleteDraftSchedule)
      .catch(err => hrScheduleNotify(err.message));
    return;
  }
  if(e.target.matches("[data-close-schedule-detail]") || e.target===$("scheduleDetail")){hrScheduleCloseDetail();return;}
  const b=e.target.closest("[data-remove-schedule-detail]");
  if(b)hrScheduleRemoveParticipant(b.dataset.removeScheduleDetail);
});on("btnOpenCreateSchedule","click",hrScheduleOpenModal);on("scheduleList","click",e=>{
    const finalize=e.target.closest("[data-finalize-schedule]");
    if(finalize){e.stopPropagation();hrScheduleFinalize(finalize.dataset.finalizeSchedule).catch(err=>hrScheduleNotify(err.message));return;}
    const b=e.target.closest("[data-schedule-id]");
    if(!b)return;
    const id=b.dataset.scheduleId;
    HR_SCHEDULE_STATE.selectedScheduleId=id;
    hrScheduleRenderList();
    hrScheduleOpenDetail(id);
  });
  document.querySelectorAll("[data-session-filter]").forEach(button=>button.addEventListener("click",()=>{
    HR_SCHEDULE_STATE.sessionFilter=button.dataset.sessionFilter||"all";
    hrScheduleRenderList();
  }));
  // Bind kartu Pengelolaan Peserta secara eksplisit dan idempoten.
  // Delegasi dipakai agar tombol tetap aktif walau panel dirender ulang.
  if(!document.documentElement.dataset.cfitParticipantActionsBound){
    document.documentElement.dataset.cfitParticipantActionsBound="1";
    document.addEventListener("click",async event=>{
      const addMaster=event.target.closest("#btnManageScheduleParticipants");
      if(addMaster){event.preventDefault();event.stopPropagation();hrScheduleOpenMasterParticipantModal();return;}
      const getToken=event.target.closest("#btnAddScheduleParticipant");
      if(getToken){
        event.preventDefault();event.stopPropagation();
        hrScheduleOpenStandaloneTokenFlow();
      }
    },true);
  }
  on("scheduleParticipantSearch","input",hrScheduleRenderParticipantChoices);on("scheduleParticipantChoices","change",e=>{const t=e.target;if(t.type!=="checkbox")return;t.checked?HR_SCHEDULE_STATE.selectedIds.add(t.value):HR_SCHEDULE_STATE.selectedIds.delete(t.value);hrScheduleUpdateSelectedCount();});on("btnSubmitSchedule","click",()=>hrScheduleCreate().catch(e=>hrScheduleNotify(e.message)));$("scheduleCreateModal")?.addEventListener("click",e=>{if(e.target.matches("[data-close-schedule-modal]"))hrScheduleCloseModal();});}
document.addEventListener("DOMContentLoaded",()=>{
  hrScheduleBind();
  window.addEventListener("hr:data-loaded",()=>{
    // Only initialize once. Dashboard polling must not refetch schedules,
    // master participants, and memberships every 15 seconds.
    if (!HR_SCHEDULE_STATE.lastLoadedAt) hrScheduleLoad({force:false});
  });
});
