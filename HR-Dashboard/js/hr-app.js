/* =========================================================
   HR DASHBOARD V2
   PT DHARMA PERKASA GEMILANG

   Main Application
   File: HR-Dashboard/js/hr-app.js
========================================================= */

"use strict";


/* =========================================================
   01. APPLICATION CONFIGURATION
========================================================= */

const HR_CONFIG = Object.freeze({

  APP_NAME: "HR Dashboard CFIT 3B",

  VERSION: "2.0.0",

  COMPANY: "PT Dharma Perkasa Gemilang",

  /*
   * Isi setelah URL deployment backend V2
   * sudah diverifikasi.
   *
   * JANGAN menggunakan URL deployment V1.
   */
 API_URL: "https://script.google.com/macros/s/AKfycbz9EnnxQ1XUScO1YYvTg7LvnNSf2jS0ikrqLXEdaErNtyh3xLycmT-p9_TrgMWyNPIb/exec",
   
  /*
   * Isi dengan Google OAuth Web Client ID
   * yang sesuai dengan konfigurasi backend V2.
   */
  GOOGLE_CLIENT_ID: "466817413435-am9r1rtk1rh0kt11c62cnhqojaq6ijn9.apps.googleusercontent.com",

  API_TIMEOUT: 30000,

  REPORT: {
    SUMMARY_COLUMNS: 7,
    DETAIL_ANSWER_COUNT: 66
  },

  ROLES: {
    ADMIN: "HR_ADMIN",
    OFFICER: "HR_OFFICER",
    VIEWER: "HR_VIEWER",
    PLANT_HEAD: "PLANT_HEAD"
  },

  ACTIONS: {
  AUTH: "hrAuth",
  DATA: "hrData",
  CORRECTION_CHECK: "correctionCheck",
  CORRECTION: "correction",
  RETAKE: "retake",
  SCHEDULES: "hrSchedules",
  PARTICIPANTS: "hrParticipants",
  SCHEDULE_DATA: "hrScheduleData",
  SCHEDULE_MEMBERSHIPS: "hrScheduleMemberships",
  CREATE_SCHEDULE: "hrCreateSchedule",
  FINALIZE_SCHEDULE: "hrFinalizeSchedule",
DELETE_DRAFT: "hrDeleteDraft"
}

});


/* =========================================================
   02. APPLICATION STATE
========================================================= */

const HR_STATE = {

  idToken: null,

  email: null,

  nama: null,

  role: null,

  permissions: [],

  headers: [],

  peserta: [],

  filteredPeserta: [],

  summary: null,

  isAuthenticated: false,

  isLoading: false,

  lastDataUpdate: null,

  currentReport: null,

  reportIncludeDetails: false

};


/* =========================================================
   03. DOM HELPER
========================================================= */

function $(id) {
  return document.getElementById(id);
}


/* =========================================================
   04. SAFE HTML HELPER
========================================================= */

/**
 * Escape HTML characters before inserting
 * untrusted values into HTML content.
 */
function hrEscape(value) {

  return String(value ?? "").replace(
    /[&<>"']/g,
    character => ({
      "&": "&amp;",
      "<": "&lt;",
      ">": "&gt;",
      '"': "&quot;",
      "'": "&#39;"
    })[character]
  );

}


/* =========================================================
   05. DATE HELPER
========================================================= */

function hrFormatDateTime(value) {
  if (!value) return "-";

  const text = String(value).trim();
  let date;

  // Format Indonesia: DD/MM/YYYY atau DD-MM-YYYY
  const indo = text.match(
    /^(\d{1,2})[/-](\d{1,2})[/-](\d{4})/
  );

  if (indo) {
    const day = Number(indo[1]);
    const month = Number(indo[2]);
    const year = Number(indo[3]);

    date = new Date(year, month - 1, day);
  } else {
    // Format ISO: YYYY-MM-DD
    const iso = text.match(
      /^(\d{4})-(\d{2})-(\d{2})/
    );

    if (iso) {
      date = new Date(
        Number(iso[1]),
        Number(iso[2]) - 1,
        Number(iso[3])
      );
    } else {
      date = new Date(value);
    }
  }

  if (Number.isNaN(date.getTime())) return "-";

  return new Intl.DateTimeFormat("id-ID", {
    day: "2-digit",
    month: "long",
    year: "numeric"
  }).format(date);
}
/* =========================================================
   06. NUMBER HELPER
========================================================= */

function hrFormatNumber(value, decimals = 0) {

  const number = Number(value);

  if (!Number.isFinite(number)) {
    return "-";
  }

  return new Intl.NumberFormat("id-ID", {
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals
  }).format(number);

}


/* =========================================================
   07. ROLE HELPER
========================================================= */

function hrGetRoleLabel(role) {

  const labels = {
    HR_ADMIN: "HR Administrator",
    HR_OFFICER: "HR Officer"
    HR_VIEWER: "HR Viewer",
    PLANT_HEAD: "Plant Head"
  };

  return labels[role] || "Role tidak dikenal";

}


function hrHasPermission(permission) {

  return (
    HR_STATE.isAuthenticated &&
    Array.isArray(HR_STATE.permissions) &&
    HR_STATE.permissions.includes(permission)
  );

}


function hrIsAdmin() {

  return HR_STATE.role === HR_CONFIG.ROLES.ADMIN;

}


function hrCanReadDetails() {

  return hrHasPermission("participant.detail.read");

}


/* =========================================================
   08. API REQUEST
========================================================= */

/**
 * Central API communication.
 *
 * - POST JSON request
 * - No hardcoded production URL
 * - Timeout protection
 * - Consistent error handling
 *
 * Backend authorization remains authoritative.
 */

async function hrApiRequest(action, payload = {}) {

  if (!HR_CONFIG.API_URL) {
    throw new Error(
      "URL API V2 belum dikonfigurasi. " +
      "Hubungkan ke deployment backend V2 terlebih dahulu."
    );
  }

  if (
    typeof HR_CONFIG.API_URL !== "string" ||
    !HR_CONFIG.API_URL.startsWith("https://script.google.com/macros/s/")
  ) {
    throw new Error("Format URL API Apps Script tidak valid.");
  }

  const controller = new AbortController();
  const startedAt = performance.now();

  const timeout = setTimeout(
    () => controller.abort(),
    HR_CONFIG.API_TIMEOUT
  );

  try {

    const response = await fetch(HR_CONFIG.API_URL, {

      method: "POST",

      headers: {
        "Content-Type": "text/plain;charset=utf-8"
      },

      body: JSON.stringify({
        action,
        ...payload
      }),

      signal: controller.signal

    });

    if (!response.ok) {
      throw new Error(
        "Server mengembalikan HTTP " + response.status
      );
    }

    const result = await response.json();

    // Instrumentasi performa: catat durasi per action tanpa mencatat token/data pribadi.
    const elapsedMs = Math.round(performance.now() - startedAt);
    console.info(`[HR API] ${action}: ${elapsedMs} ms`);

    // Server-side profiling is returned as safe, non-sensitive metadata.
    // This avoids dependence on the Apps Script Executions log UI.
    if (action === "hrScheduleData" && result && result._perf) {
      console.info("[HR PERF][SERVER] hrScheduleData", result._perf);
    }

    if (!result || typeof result !== "object") {
      throw new Error("Format respons server tidak valid.");
    }

    return result;

  } catch (error) {

    if (error.name === "AbortError") {
      throw new Error(
        "Permintaan ke server melewati batas waktu."
      );
    }

    if (error instanceof TypeError) {
      throw new Error(
        "Tidak dapat menghubungi API. Periksa koneksi dan konfigurasi server."
      );
    }

    throw error;

  } finally {

    clearTimeout(timeout);

  }

}


/* =========================================================
   09. NOTIFICATION
========================================================= */

function hrNotify(message, type = "info", duration = 3500) {

  const notification = $("notification");
  const messageElement = $("notificationMessage");

  if (!notification || !messageElement) {
    console.log("[HR Notification]", message);
    return;
  }

  notification.className = "notification";

  if (type === "success") {
    notification.classList.add("success");
  } else if (type === "warning") {
    notification.classList.add("warning");
  } else if (type === "error") {
    notification.classList.add("error");
  }

  messageElement.textContent = String(message);

  notification.hidden = false;

  if (HR_STATE.notificationTimer) {
    clearTimeout(HR_STATE.notificationTimer);
  }

  HR_STATE.notificationTimer = setTimeout(() => {

    notification.hidden = true;

  }, duration);

}


/* =========================================================
   10. LOADING OVERLAY
========================================================= */

function hrShowLoading(message = "Memproses...") {

  const overlay = $("loadingOverlay");
  const label = $("loadingMessage");

  if (label) {
    label.textContent = message;
  }

  if (overlay) {
    overlay.hidden = false;
  }

  HR_STATE.isLoading = true;

}


function hrHideLoading() {

  const overlay = $("loadingOverlay");

  if (overlay) {
    overlay.hidden = true;
  }

  HR_STATE.isLoading = false;

}


/* =========================================================
   11. ERROR HANDLER
========================================================= */

function hrHandleError(error, context = "Aplikasi") {

  console.error(
    `[${HR_CONFIG.APP_NAME}] ${context}:`,
    error
  );

  const message =
    error && error.message
      ? error.message
      : "Terjadi kesalahan yang tidak diketahui.";

  hrNotify(message, "error", 5000);

}


/* =========================================================
   12. API DATA VALIDATION
========================================================= */

/**
 * Validate the response structure from hrData.
 * Header names must match the V2 backend contract.
 */

function hrValidateDashboardResponse(result) {

  if (!result || result.ok !== true) {
    throw new Error(
      result?.msg || "Server tidak mengembalikan data yang valid."
    );
  }

  if (!Object.values(HR_CONFIG.ROLES).includes(result.role)) {
    throw new Error("Role dari server tidak dikenali.");
  }

  if (result.role === HR_CONFIG.ROLES.PLANT_HEAD) {

    if (!result.summary || typeof result.summary !== "object") {
      throw new Error("Data ringkasan Plant Head tidak valid.");
    }

    return {
      role: result.role,
      summary: result.summary,
      headers: [],
      data: []
    };

  }

  if (!Array.isArray(result.headers)) {
    throw new Error("Header data peserta tidak valid.");
  }

  if (!Array.isArray(result.data)) {
    throw new Error("Isi data peserta tidak valid.");
  }

  const requiredHeaders = [
    "Waktu",
    "Token",
    "Employed ID",
    "Nama",
    "Total",
    "IQ Final",
    "Kategori IQ Final",
    "Score Math"
  ];

  for (const header of requiredHeaders) {

    if (!result.headers.includes(header)) {
      throw new Error(
        "Kolom wajib tidak ditemukan: " + header
      );
    }

  }

  if (result.role === HR_CONFIG.ROLES.ADMIN) {

    if (result.headers.length !== 74) {
      throw new Error(
        "Jumlah kolom HR Admin tidak sesuai. " +
        "Diharapkan 8 kolom rekap dan 66 kolom jawaban."
      );
    }

  } else if (result.role === HR_CONFIG.ROLES.VIEWER) {

    if (result.headers.length !== 8) {
      throw new Error(
        "HR Viewer hanya boleh menerima 8 kolom rekap."
      );
    }

  }

  for (const row of result.data) {

    if (
      !Array.isArray(row) ||
      row.length !== result.headers.length
    ) {
      throw new Error(
        "Struktur salah satu baris data tidak sesuai dengan header."
      );
    }

  }

  return {
    role: result.role,
    email: result.email || "",
    headers: result.headers,
    data: result.data,
    summary: result.summary || null
  };

}


/* =========================================================
   13. LOGOUT STATE RESET
========================================================= */

function hrResetState() {

  HR_STATE.idToken = null;
  HR_STATE.email = null;
  HR_STATE.nama = null;
  HR_STATE.role = null;

  HR_STATE.permissions = [];

  HR_STATE.headers = [];
  HR_STATE.peserta = [];
  HR_STATE.filteredPeserta = [];

  HR_STATE.summary = null;

  HR_STATE.isAuthenticated = false;
  HR_STATE.isLoading = false;

  HR_STATE.lastDataUpdate = null;

  HR_STATE.currentReport = null;
  HR_STATE.reportIncludeDetails = false;

}


/* =========================================================
   14. APPLICATION BOOTSTRAP
========================================================= */

function hrAppInit() {

  console.info(
    `${HR_CONFIG.APP_NAME} v${HR_CONFIG.VERSION}`
  );

  console.info("HR Dashboard V2 initialized.");

  /*
   * Bind synchronous UI events once the DOM is ready.
   * Previously these functions existed but were never called,
   * so Logout and the report download button had no click handler.
   */

  if (typeof hrBindAuthEvents === "function") {
    hrBindAuthEvents();
  } else {
    console.error("hrBindAuthEvents() tidak tersedia.");
  }

  if (typeof hrBindReportEvents === "function") {
    hrBindReportEvents();
  } else {
    console.error("hrBindReportEvents() tidak tersedia.");
  }

  /*
   * Initialize Google Identity Services after event binding.
   */

  if (typeof hrInitAuth === "function") {

    hrInitAuth();

  } else {

    console.warn(
      "Modul autentikasi belum tersedia."
    );

  }

}


/* =========================================================
   15. APPLICATION START
========================================================= */

document.addEventListener("DOMContentLoaded", () => {

  try {

    hrAppInit();

  } catch (error) {

    hrHandleError(error, "Application Initialization");

  }

});


/* =========================================================
   END OF HR-APP.JS
========================================================= */
