/* =========================================================
   HR DASHBOARD V2
   ADMINISTRATION MODULE
   PT DHARMA PERKASA GEMILANG
   File: HR-Dashboard/js/hr-admin.js
========================================================= */

"use strict";


/* =========================================================
   01. ADMIN CONFIGURATION
========================================================= */

const HR_ADMIN_CONFIG = Object.freeze({

  MAX_CORRECTIONS: 50,

  MIN_NOTE_LENGTH: 5,

  ACTIONS: {
    CORRECTION: "correction",
    RETAKE: "retake"
  }

});


/* =========================================================
   02. ADMIN ACCESS VALIDATION
========================================================= */

function hrAdminRequireAccess(permission) {

  if (!HR_STATE.isAuthenticated) {

    throw new Error(
      "Sesi login tidak ditemukan. Silakan login kembali."
    );

  }

  if (!hrIsAdmin()) {

    throw new Error(
      "Fitur ini hanya tersedia untuk HR Administrator."
    );

  }

  if (!hrHasPermission(permission)) {

    throw new Error(
      "Akun tidak memiliki izin untuk menjalankan tindakan ini."
    );

  }

  if (!HR_STATE.idToken) {

    throw new Error(
      "ID Token tidak tersedia. Silakan login kembali."
    );

  }

  return true;

}


/* =========================================================
   03. TOKEN NORMALIZATION
========================================================= */

function hrAdminNormalizeToken(value) {

  return String(value || "")
    .trim()
    .toUpperCase();

}


/* =========================================================
   04. CORRECTION INPUT VALIDATION
========================================================= */

/**
 * Backend request:
 * {
 *   idToken,
 *   token,
 *   corrections: {
 *     "FORM-S1-01": "A",
 *     "FORM-S2-01": "B,D"
 *   },
 *   note
 * }
 *
 * Question IDs must match actual IDs in Bank.
 * Only S1-S4 are eligible.
 */

function hrAdminValidateCorrections(value) {

  let corrections;

  try {

    corrections = JSON.parse(value);

  } catch (_) {

    throw new Error(
      "Format koreksi bukan JSON yang valid."
    );

  }

  if (
    !corrections ||
    typeof corrections !== "object" ||
    Array.isArray(corrections)
  ) {

    throw new Error(
      "Koreksi harus berupa objek JSON."
    );

  }

  const ids = Object.keys(corrections);

  if (!ids.length) {

    throw new Error(
      "Minimal satu jawaban harus dikoreksi."
    );

  }

  if (ids.length > HR_ADMIN_CONFIG.MAX_CORRECTIONS) {

    throw new Error(
      "Maksimal 50 jawaban dapat dikoreksi dalam satu permintaan."
    );

  }

  const validated = {};

  ids.forEach(id => {

    const questionId = String(id).trim();

    if (!questionId) {

      throw new Error(
        "ID soal tidak boleh kosong."
      );

    }

    /*
     * Backend supports S1-S4 only.
     * Actual ID is verified against Bank on the server.
     */

    const value = String(
      corrections[id] ?? ""
    ).trim().toUpperCase();

    if (!value) {

      throw new Error(
        "Jawaban koreksi untuk " +
        questionId +
        " tidak boleh kosong."
      );

    }

    if (!/^[A-F](,[A-F])*$/.test(value)) {

      throw new Error(
        "Format jawaban " +
        questionId +
        " tidak valid. Contoh: A atau B,D."
      );

    }

    validated[questionId] = value;

  });

  return validated;

}


/* =========================================================
   05. CORRECTION REQUEST
========================================================= */

async function hrAdminSubmitCorrection(data) {

  hrAdminRequireAccess("correction.write");

  const token = hrAdminNormalizeToken(data.token);

  const note = String(data.note || "").trim();

  if (!token) {

    throw new Error(
      "Token peserta wajib diisi."
    );

  }

  if (
    note.length <
    HR_ADMIN_CONFIG.MIN_NOTE_LENGTH
  ) {

    throw new Error(
      "Catatan koreksi minimal 5 karakter."
    );

  }

  const corrections =
    hrAdminValidateCorrections(data.corrections);

  const count = Object.keys(corrections).length;

  const confirmed = window.confirm(
    "KONFIRMASI KOREKSI JAWABAN\n\n" +
    "Token: " + token + "\n" +
    "Jumlah soal: " + count + "\n" +
    "Catatan: " + note + "\n\n" +
    "Koreksi akan dikirim ke backend untuk divalidasi. " +
    "Lanjutkan?"
  );

  if (!confirmed) return null;

  hrShowLoading(
    "Memproses koreksi jawaban..."
  );

  try {

    const result = await hrApiRequest(
      HR_ADMIN_CONFIG.ACTIONS.CORRECTION,
      {
        idToken: HR_STATE.idToken,
        token,
        corrections,
        note
      }
    );

    if (!result || result.ok !== true) {

      throw new Error(
        result?.msg ||
        "Backend menolak permintaan koreksi."
      );

    }

    hrNotify(
      "Koreksi berhasil diproses. IQ Final: " +
      (result.iqFinal ?? "-"),
      "success",
      6000
    );

    /*
     * Refresh dashboard after successful correction.
     */

    // Refresh dashboard di latar belakang agar hasil retake langsung dikonfirmasi
    // tanpa menahan UI pada spinner tambahan setelah transaksi server sukses.
    Promise.resolve().then(()=>hrLoadDashboardData()).catch(error=>console.warn("Refresh dashboard setelah retake gagal:",error));

    return result;

  } catch (error) {

    hrHandleError(
      error,
      "HR Correction"
    );

    throw error;

  } finally {

    hrHideLoading();

  }

}


/* =========================================================
   06. RETAKE REQUEST
========================================================= */

async function hrAdminSubmitRetake(data) {

  hrAdminRequireAccess("retake.write");

  const token = hrAdminNormalizeToken(data.token);

  const reason = String(
    data.reason || ""
  ).trim();

  if (!token) {

    throw new Error(
      "Token peserta wajib diisi."
    );

  }


  hrShowLoading(
    "Memproses pengulangan tes..."
  );

  try {

    const result = await hrApiRequest(
      HR_ADMIN_CONFIG.ACTIONS.RETAKE,
      {
        idToken: HR_STATE.idToken,
        token,
        reason
      }
    );

    if (!result || result.ok !== true) {

      throw new Error(
        result?.msg ||
        "Backend menolak permintaan retake."
      );

    }

    hrNotify(
      result.message ||
      "Retake berhasil diproses.",
      "success",
      7000
    );

    console.info(
      "Retake result:",
      {
        token: result.token,
        backupReference: result.backupReference,
        deletedRows: result.deletedRows,
        status: result.status
      }
    );

    /*
     * Refresh dashboard after successful retake.
     * Participant should no longer appear in completed results.
     */

    // Refresh dashboard di latar belakang agar hasil retake langsung dikonfirmasi
    // tanpa menahan UI pada spinner tambahan setelah transaksi server sukses.
    Promise.resolve().then(()=>hrLoadDashboardData()).catch(error=>console.warn("Refresh dashboard setelah retake gagal:",error));

    return result;

  } catch (error) {

    hrHandleError(
      error,
      "HR Retake"
    );

    throw error;

  } finally {

    hrHideLoading();

  }

}


/* =========================================================
   07. CORRECTION FORM DIALOG
========================================================= */

/**
 * Simple input interface.
 *
 * JSON example:
 * {
 *   "FORM-A-S1-01": "A",
 *   "FORM-A-S2-03": "B,D"
 * }
 *
 * Use the exact question IDs stored in Bank.
 */

async function hrAdminOpenCorrectionDialog() {

  try {

    hrAdminRequireAccess("correction.write");

    const token = window.prompt(
      "Masukkan token peserta yang akan dikoreksi:"
    );

    if (token === null) return;

    const normalizedToken =
      hrAdminNormalizeToken(token);

    if (!normalizedToken) {

      throw new Error(
        "Token peserta wajib diisi."
      );

    }

    const correctionJson = window.prompt(

      "Masukkan koreksi dalam format JSON.\n\n" +

      "Gunakan ID soal persis seperti pada sheet Bank.\n\n" +

      'Contoh:\n{"FORM-A-S1-01":"A","FORM-A-S2-03":"B,D"}'

    );

    if (correctionJson === null) return;

    const note = window.prompt(
      "Masukkan catatan atau alasan koreksi:"
    );

    if (note === null) return;

    await hrAdminSubmitCorrection({

      token: normalizedToken,

      corrections: correctionJson,

      note

    });

  } catch (error) {

    hrHandleError(
      error,
      "Open Correction Dialog"
    );

  }

}


/* =========================================================
   08. RETAKE FORM DIALOG
========================================================= */

function hrAdminEnsureRetakeDialog(){
  let modal=$("hrRetakeModal");
  if(modal)return modal;
  modal=document.createElement("div");modal.id="hrRetakeModal";modal.hidden=true;
  modal.innerHTML=`<div class="schedule-modal-container" role="dialog" aria-modal="true" aria-labelledby="hrRetakeTitle"><div class="schedule-modal-header"><div><h3 id="hrRetakeTitle">Pengulangan Tes Peserta</h3><p>Masukkan token peserta yang akan mengulang tes.</p></div><button type="button" class="btn btn-close" data-retake-close aria-label="Tutup">×</button></div><form class="schedule-modal-body" id="hrRetakeForm"><label for="hrRetakeToken">Token Peserta *</label><input id="hrRetakeToken" name="token" type="text" required autocomplete="off" placeholder="Masukkan token peserta"><label for="hrRetakeReason">Alasan Pengulangan (Opsional)</label><textarea id="hrRetakeReason" name="reason" placeholder="Tuliskan alasan jika diperlukan..."></textarea><div id="hrRetakeFeedback" role="status"></div><div class="schedule-modal-actions"><button type="button" class="btn btn-secondary" data-retake-close>Batal</button><button type="submit" class="btn btn-primary" id="btnSubmitRetake">Proses Pengulangan</button></div></form></div>`;
  document.body.appendChild(modal);
  const closeRetakeDialog = () => {
    if (modal.hidden) return;
    modal.hidden = true;
    const opener = $("btnRetake");
    if (opener && typeof opener.focus === "function") opener.focus();
  };

  // Tutup melalui klik backdrop atau tombol tutup/batal.
  modal.addEventListener("click", e => {
    if (e.target === modal || e.target.closest("[data-retake-close]")) {
      closeRetakeDialog();
    }
  });

  // Listener dipasang sekali bersama pembuatan modal. Capture=true memastikan
  // tombol Escape tetap tertangkap meskipun fokus berada di input/form.
  modal._retakeEscapeHandler = e => {
    if (e.key !== "Escape" || modal.hidden) return;
    e.preventDefault();
    e.stopPropagation();
    closeRetakeDialog();
  };
  document.addEventListener("keydown", modal._retakeEscapeHandler, true);

  modal.querySelector("#hrRetakeForm").addEventListener("submit",async e=>{
    e.preventDefault();const token=modal.querySelector("#hrRetakeToken").value;const reason=modal.querySelector("#hrRetakeReason").value;const btn=modal.querySelector("#btnSubmitRetake");const feedback=modal.querySelector("#hrRetakeFeedback");
    btn.disabled=true;feedback.textContent="";
    try{await hrAdminSubmitRetake({token,reason});modal.hidden=true;modal.querySelector("#hrRetakeForm").reset();}
    catch(error){feedback.textContent=error.message||"Pengulangan tes gagal diproses.";}
    finally{btn.disabled=false;}
  });
  return modal;
}

async function hrAdminOpenRetakeDialog(){
  try{hrAdminRequireAccess("retake.write");const modal=hrAdminEnsureRetakeDialog();modal.hidden=false;modal.querySelector("#hrRetakeToken").focus();}
  catch(error){hrHandleError(error,"Open Retake Dialog");}
}

function hrBindAdminEvents() {

  const correctionButton =
    $("btnCorrection");

  const retakeButton =
    $("btnRetake");

  if (correctionButton) {

    correctionButton.addEventListener(
      "click",
      hrAdminOpenCorrectionDialog
    );

  }

  if (retakeButton) {

    retakeButton.addEventListener(
      "click",
      hrAdminOpenRetakeDialog
    );

  }

}


/* =========================================================
   10. ADMIN MODULE CHECK
========================================================= */

function hrAdminModuleCheck() {

  const checks = [

    {
      name: "Admin access validation",
      passed:
        typeof hrAdminRequireAccess === "function"
    },

    {
      name: "Correction JSON validation",
      passed:
        typeof hrAdminValidateCorrections === "function"
    },

    {
      name: "Correction request",
      passed:
        typeof hrAdminSubmitCorrection === "function"
    },

    {
      name: "Retake request",
      passed:
        typeof hrAdminSubmitRetake === "function"
    },

    {
      name: "Correction dialog",
      passed:
        typeof hrAdminOpenCorrectionDialog === "function"
    },

    {
      name: "Retake dialog",
      passed:
        typeof hrAdminOpenRetakeDialog === "function"
    }

  ];

  const passed = checks.filter(
    item => item.passed
  ).length;

  const report = {

    module: "hr-admin.js",

    status:
      passed === checks.length
        ? "PASS"
        : "FAIL",

    passed,

    total: checks.length,

    checks

  };

  console.table(checks);

  return report;

}


/* =========================================================
   11. INITIALIZE ADMIN EVENTS
========================================================= */

document.addEventListener(
  "DOMContentLoaded",
  () => {

    hrBindAdminEvents();

  }
);


/* =========================================================
   END OF HR-ADMIN.JS
========================================================= */
