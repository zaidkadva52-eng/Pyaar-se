/* Pyaar Se Bunaa — studio admin
   A local, no-backend admin panel. Everything is stored in this browser.

   Security model (read this before changing it):
   - The PIN and recovery code are stored only as PBKDF2-SHA256 hashes with
     random salts. The plain PIN is never saved.
   - Five wrong attempts trigger a timed lockout.
   - This protects the panel on the owner's device. It is NOT a server login.
     Anyone with the device unlocked or the browser profile can still inspect
     local storage. A public, multi-device admin needs a real backend. */

(function () {
  "use strict";

  const APP = "pyaar-se-bunaa-admin";
  const PIN_ITER = 150000;
  const IDLE_MS = 45 * 60 * 1000;
  const KEYS = {
    cred: "psb.admin.credential.v1",
    recovery: "psb.admin.recovery.v1",
    attempts: "psb.admin.attempts.v1",
    session: "psb.admin.session.v1",
    log: "psb.admin.log.v1",
    tasks: "psb.admin.tasks.v1",
    catalog: "psb.catalog.v1",
    site: "psb.site.v1",
    cloud: "psb.cloud.v1"
  };

  const BASE_PRODUCTS = (Array.isArray(window.PRODUCTS) ? window.PRODUCTS : []).map((p) => ({ ...p }));
  const BASE_SITE = { ...(window.SITE || {}) };
  const CLOUD_DEFAULT = {
    enabled: false,
    config: null,
    ownerEmails: [],
    ownerEmailHashes: [],
    docPath: "studios/pyaar-se-bunaa",
    autoPush: true
  };
  const DESIGN_PRESETS = {
    rosewater: {
      ivory: "#fbf5f2", paper: "#fffdfb", sand: "#f3e3e0", sandDeep: "#e9cfcd",
      ink: "#2b1a22", muted: "#6d5860", accent: "#a74f62", accentDark: "#84394a",
      sage: "#6b7a61", sageDark: "#536149", line: "#e8d6d3", lineSoft: "#f2e6e3",
      blush: "#efd7d7", pistachio: "#e2e8d9", cream: "#fff8f4",
      footerBg: "#24151d", footerText: "#f7ebe8"
    },
    pistachio: {
      ivory: "#f8f6ef", paper: "#fffdf7", sand: "#e8ecd9", sandDeep: "#d9e0c5",
      ink: "#243024", muted: "#5d6b58", accent: "#63744f", accentDark: "#536247",
      sage: "#6d7f5b", sageDark: "#4c5c42", line: "#dde3d2", lineSoft: "#edf0e5",
      blush: "#efe3d8", pistachio: "#e2e8d9", cream: "#fffaf0",
      footerBg: "#1f2a1f", footerText: "#f3f5ea"
    },
    lavender: {
      ivory: "#f7f4fa", paper: "#fffdfd", sand: "#ece4f2", sandDeep: "#ded1e9",
      ink: "#2a2233", muted: "#6b6077", accent: "#7b5ea7", accentDark: "#63488c",
      sage: "#7b8a70", sageDark: "#5d6a54", line: "#e3d8ec", lineSoft: "#f1eaf7",
      blush: "#efe1ea", pistachio: "#e6e9dc", cream: "#fff9fd",
      footerBg: "#241d2e", footerText: "#f4eef9"
    },
    clay: {
      ivory: "#fdf6f0", paper: "#fffdfa", sand: "#f6e2d7", sandDeep: "#eccfbe",
      ink: "#31221c", muted: "#725b4f", accent: "#b85c3f", accentDark: "#94442d",
      sage: "#78806a", sageDark: "#5d6551", line: "#eed7c8", lineSoft: "#f8eae0",
      blush: "#f3d8ce", pistachio: "#e7e3d5", cream: "#fff8f1",
      footerBg: "#2a1c17", footerText: "#fbecdf"
    },
    midnight: {
      ivory: "#f4f2f4", paper: "#fffdfd", sand: "#e9d8de", sandDeep: "#dcc2cb",
      ink: "#201a24", muted: "#665a6b", accent: "#9c3f5a", accentDark: "#7d2d45",
      sage: "#65745f", sageDark: "#4f5c49", line: "#e1d4da", lineSoft: "#efe7eb",
      blush: "#e9d8de", pistachio: "#dfe4d8", cream: "#fdf6f8",
      footerBg: "#1b151f", footerText: "#f5edf2"
    }
  };
  const inr = new Intl.NumberFormat("en-IN", {
    style: "currency",
    currency: "INR",
    maximumFractionDigits: 0
  });

  const state = {
    cred: null,
    tab: "overview",
    products: [],
    editingSlug: null,
    site: {},
    catalogDirty: false,
    settingsDirty: false,
    designDirty: false,
    cloudModule: null,
    cloudUser: null,
    cloudBusy: false,
    cloudTimer: null,
    googleBusy: false,
    pendingRecovery: "",
    newRecovery: "",
    idleTimer: null,
    loginTimer: null,
    toastTimer: null,
    lastTouch: 0,
    busy: false
  };

  const $ = (selector, root = document) => root.querySelector(selector);
  const $$ = (selector, root = document) => Array.from(root.querySelectorAll(selector));

  /* ---------- Small utilities ---------- */

  function escapeHTML(value) {
    return String(value)
      .replaceAll("&", "&amp;")
      .replaceAll("<", "&lt;")
      .replaceAll(">", "&gt;")
      .replaceAll('"', "&quot;")
      .replaceAll("'", "&#039;");
  }

  function getJSON(key, fallback) {
    try {
      const raw = localStorage.getItem(key);
      if (!raw) return fallback;
      const parsed = JSON.parse(raw);
      return parsed === null || parsed === undefined ? fallback : parsed;
    } catch (error) {
      return fallback;
    }
  }

  function setJSON(key, value) {
    try {
      localStorage.setItem(key, JSON.stringify(value));
      return true;
    } catch (error) {
      adminToast("Storage is full or blocked. Your browser could not save this change.");
      return false;
    }
  }

  function readAttempts() {
    const stored = getJSON(KEYS.attempts, null);
    if (!stored || typeof stored !== "object" || Array.isArray(stored)) {
      return { count: 0, lockedUntil: 0 };
    }
    return {
      count: Number(stored.count) || 0,
      lockedUntil: Number(stored.lockedUntil) || 0
    };
  }

  function normalizePhone(value) {
    return String(value || "").replace(/\D/g, "");
  }

  function prettyPhone(value) {
    const digits = normalizePhone(value);
    if (digits.length === 12 && digits.startsWith("91")) {
      return `+91 ${digits.slice(2, 7)} ${digits.slice(7)}`;
    }
    return digits ? `+${digits}` : "";
  }

  function formatWhen(timestamp) {
    if (!timestamp) return "—";
    try {
      return new Date(timestamp).toLocaleString("en-IN", {
        day: "numeric",
        month: "short",
        hour: "numeric",
        minute: "2-digit"
      });
    } catch (error) {
      return "—";
    }
  }

  function formatDay(timestamp) {
    if (!timestamp) return "—";
    try {
      return new Date(timestamp).toLocaleDateString("en-IN", { day: "numeric", month: "short" });
    } catch (error) {
      return "—";
    }
  }

  function dateStamp() {
    const d = new Date();
    const pad = (n) => String(n).padStart(2, "0");
    return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
  }

  function adminToast(text) {
    const toast = $("[data-admin-toast]");
    if (!toast) return;
    toast.textContent = text;
    toast.classList.add("show");
    clearTimeout(state.toastTimer);
    state.toastTimer = setTimeout(() => toast.classList.remove("show"), 4000);
  }

  async function copyText(text) {
    try {
      if (navigator.clipboard && window.isSecureContext) {
        await navigator.clipboard.writeText(text);
        return true;
      }
    } catch (error) {
      // fall through
    }
    const area = document.createElement("textarea");
    area.value = text;
    area.setAttribute("readonly", "");
    area.style.position = "fixed";
    area.style.top = "-1000px";
    area.style.opacity = "0";
    document.body.appendChild(area);
    area.select();
    let copied = false;
    try {
      copied = document.execCommand("copy");
    } catch (error) {
      copied = false;
    }
    area.remove();
    return copied;
  }

  function downloadFile(filename, text, mime) {
    const blob = new Blob([text], { type: `${mime || "text/plain"};charset=utf-8` });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = filename;
    link.rel = "noopener";
    document.body.appendChild(link);
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(url), 5000);
  }

  function addLog(type, text) {
    const log = getJSON(KEYS.log, []);
    if (!Array.isArray(log)) {
      // ignore a corrupted log rather than losing the entry
    }
    const next = Array.isArray(log) ? log.slice(0, 39) : [];
    next.unshift({ at: Date.now(), type, text });
    setJSON(KEYS.log, next);
    if (!$("[data-shell]").hidden) renderActivity();
  }

  /* ---------- Crypto ---------- */

  const bytesToB64 = (bytes) => btoa(String.fromCharCode(...bytes));
  const b64ToBytes = (b64) => Uint8Array.from(atob(b64), (c) => c.charCodeAt(0));

  function randomB64(length) {
    const bytes = new Uint8Array(length || 16);
    crypto.getRandomValues(bytes);
    return bytesToB64(bytes);
  }

  function normalizeRecovery(value) {
    return String(value || "").toUpperCase().replace(/[^A-Z0-9]/g, "");
  }

  function formatRecovery(raw) {
    return String(raw).match(/.{1,4}/g).join("-");
  }

  function makeRecoveryCode() {
    const alphabet = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
    const bytes = new Uint8Array(12);
    crypto.getRandomValues(bytes);
    let raw = "";
    for (const byte of bytes) raw += alphabet[byte % alphabet.length];
    return formatRecovery(raw);
  }

  async function derive(secret, saltB64, iterations) {
    const key = await crypto.subtle.importKey(
      "raw",
      new TextEncoder().encode(secret),
      "PBKDF2",
      false,
      ["deriveBits"]
    );
    const bits = await crypto.subtle.deriveBits(
      {
        name: "PBKDF2",
        hash: "SHA-256",
        salt: b64ToBytes(saltB64),
        iterations: iterations || PIN_ITER
      },
      key,
      256
    );
    return bytesToB64(new Uint8Array(bits));
  }

  function safeEqual(a, b) {
    if (typeof a !== "string" || typeof b !== "string" || a.length !== b.length) return false;
    let diff = 0;
    for (let index = 0; index < a.length; index += 1) {
      diff |= a.charCodeAt(index) ^ b.charCodeAt(index);
    }
    return diff === 0;
  }

  async function verifySecret(secret, record) {
    if (!record || !record.salt || !record.hash) return false;
    const hash = await derive(secret, record.salt, record.iter || PIN_ITER);
    return safeEqual(hash, record.hash);
  }

  async function storeRecovery(code) {
    const salt = randomB64(16);
    const hash = await derive(normalizeRecovery(code), salt, PIN_ITER);
    setJSON(KEYS.recovery, {
      v: 1,
      salt,
      hash,
      iter: PIN_ITER,
      createdAt: Date.now()
    });
  }

  /* ---------- Session ---------- */

  function getSession() {
    try {
      const raw = sessionStorage.getItem(KEYS.session);
      return raw ? JSON.parse(raw) : null;
    } catch (error) {
      return null;
    }
  }

  function hasSession() {
    const session = getSession();
    return Boolean(session && session.exp > Date.now());
  }

  function startSession() {
    const now = Date.now();
    sessionStorage.setItem(
      KEYS.session,
      JSON.stringify({ token: randomB64(12), started: now, exp: now + IDLE_MS })
    );
    state.lastTouch = now;
  }

  function touchSession() {
    if (!hasSession()) return;
    const now = Date.now();
    if (now - state.lastTouch < 20000) return;
    const session = getSession();
    session.exp = now + IDLE_MS;
    sessionStorage.setItem(KEYS.session, JSON.stringify(session));
    state.lastTouch = now;
  }

  function clearSession() {
    sessionStorage.removeItem(KEYS.session);
    clearInterval(state.idleTimer);
    state.idleTimer = null;
  }

  function startIdleTimer() {
    clearInterval(state.idleTimer);
    state.idleTimer = setInterval(() => {
      if (!hasSession()) lockPanel(true);
    }, 30000);
  }

  /* ---------- Gate ---------- */

  function isLocalHost() {
    const host = (window.location && window.location.hostname) || "";
    return host === "localhost" || host === "127.0.0.1" || host === "[::1]";
  }

  function setGateError(selector, message) {
    const el = $(selector);
    if (el) el.textContent = message || "";
  }

  function refreshLoginMode() {
    const hasLocalPin = Boolean(getJSON(KEYS.cred, null));
    const form = $("[data-login-form]");
    const divider = $("[data-login-divider]");
    const recoverBtn = $("[data-goto-recover]");
    const title = $("[data-login-title]");
    const copy = $("[data-login-copy]");
    if (form) form.hidden = !hasLocalPin;
    if (divider) divider.hidden = !hasLocalPin;
    if (recoverBtn) recoverBtn.hidden = !hasLocalPin;
    if (title) title.textContent = hasLocalPin ? "Welcome back." : "Owner sign in.";
    if (copy) {
      copy.textContent = hasLocalPin
        ? "Enter the admin PIN for this device, or continue with Google."
        : "Sign in with the owner Google account to open the studio panel.";
    }
  }

  function showGate(name) {
    const gate = $("[data-gate]");
    const shell = $("[data-shell]");
    if (!gate || !shell) return;
    gate.hidden = false;
    shell.hidden = true;
    clearInterval(state.loginTimer);
    state.loginTimer = null;
    $$("[data-gate-view]").forEach((view) => {
      view.hidden = view.dataset.gateView !== name;
    });
    if (name === "login") {
      refreshLoginMode();
      refreshLoginLock();
    }
    refreshGoogleGate();
    const card = $(`[data-gate-view="${name}"]`);
    const focusTarget = card ? Array.from(card.querySelectorAll("input, button")).find((el) => !el.hidden && !el.closest("[hidden]") && !el.disabled) : null;
    if (focusTarget) setTimeout(() => focusTarget.focus(), 60);
  }

  function refreshLoginLock() {
    clearInterval(state.loginTimer);
    const attemptsEl = $("[data-login-attempts]");
    const button = $("[data-login-submit]");
    if (!attemptsEl || !button) return;

    const tick = () => {
      const attempts = readAttempts();
      const left = Math.ceil((attempts.lockedUntil - Date.now()) / 1000);
      if (left > 0) {
        button.disabled = true;
        attemptsEl.textContent = `Too many attempts. Try again in ${left}s.`;
        return;
      }
      button.disabled = false;
      if (attempts.lockedUntil) {
        attempts.lockedUntil = 0;
        setJSON(KEYS.attempts, attempts);
      }
      if ((attempts.count || 0) >= 3) {
        attemptsEl.textContent = `${attempts.count} failed attempts. Five wrong tries lock the panel for a minute.`;
      } else {
        attemptsEl.textContent = "";
      }
    };

    tick();
    state.loginTimer = setInterval(tick, 1000);
  }

  function lockPanel(timedOut) {
    const wasOpen = !$("[data-shell]").hidden;
    if (state.cloudModule) {
      try { state.cloudModule.signOutGoogle().catch(() => {}); } catch (error) {}
    }
    state.cloudUser = null;
    clearSession();
    setGateError("[data-login-error]", "");
    setGateError("[data-recover-error]", "");
    const pin = $("#loginPin");
    if (pin) pin.value = "";
    showGate("login");
    if (wasOpen) {
      addLog("lock", timedOut ? "Panel locked after inactivity" : "Panel locked");
      adminToast(timedOut ? "Session timed out. Enter your PIN again." : "Panel locked.");
    }
  }

  /* ---------- Setup / login / recovery ---------- */

  async function handleSetup(event) {
    event.preventDefault();
    if (state.busy) return;
    if (!isLocalHost()) {
      showGate("login");
      return;
    }
    const pinEl = $("#setupPin");
    const pin2El = $("#setupPin2");
    const submit = $("[data-setup-submit]");
    const pin = String(pinEl.value || "").trim();
    const pin2 = String(pin2El.value || "").trim();
    setGateError("[data-setup-error]", "");

    if (pin.length < 6) {
      setGateError("[data-setup-error]", "Use at least 6 characters.");
      pinEl.focus();
      return;
    }
    if (pin !== pin2) {
      setGateError("[data-setup-error]", "The two PINs do not match.");
      pin2El.focus();
      return;
    }

    state.busy = true;
    submit.disabled = true;
    submit.textContent = "Creating…";
    try {
      const salt = randomB64(16);
      const hash = await derive(pin, salt, PIN_ITER);
      const now = Date.now();
      const credential = {
        v: 1,
        salt,
        hash,
        iter: PIN_ITER,
        createdAt: now,
        lastLoginAt: now
      };
      if (!setJSON(KEYS.cred, credential)) return;
      state.cred = credential;
      const recovery = makeRecoveryCode();
      await storeRecovery(recovery);
      setJSON(KEYS.attempts, { count: 0, lockedUntil: 0 });
      addLog("setup", "Admin PIN created on this device");
      showRecovery(recovery, {
        title: "Your recovery code.",
        copy: "If you forget your PIN, this code is the only way back in. It is shown only once."
      });
    } catch (error) {
      setGateError("[data-setup-error]", "Could not create the PIN. Please try again.");
    } finally {
      state.busy = false;
      submit.disabled = false;
      submit.textContent = "Create admin PIN";
      pinEl.value = "";
      pin2El.value = "";
    }
  }

  function showRecovery(code, options) {
    state.pendingRecovery = code;
    const codeEl = $("[data-recovery-code]");
    const titleEl = $("[data-recovery-title]");
    const copyEl = $("[data-recovery-copy]");
    if (codeEl) codeEl.textContent = code;
    if (titleEl) titleEl.textContent = options.title;
    if (copyEl) copyEl.textContent = options.copy;
    showGate("recovery-show");
  }

  async function handleLogin(event) {
    event.preventDefault();
    if (state.busy) return;
    const pinEl = $("#loginPin");
    const submit = $("[data-login-submit]");
    const pin = String(pinEl.value || "").trim();
    setGateError("[data-login-error]", "");
    if (!pin) {
      setGateError("[data-login-error]", "Enter your PIN.");
      pinEl.focus();
      return;
    }

    const attempts = readAttempts();
    if (attempts.lockedUntil > Date.now()) {
      refreshLoginLock();
      return;
    }

    const credential = getJSON(KEYS.cred, null);
    if (!credential) {
      boot();
      return;
    }

    state.busy = true;
    submit.disabled = true;
    submit.textContent = "Checking…";
    try {
      const ok = await verifySecret(pin, credential);
      if (!ok) {
        attempts.count += 1;
        if (attempts.count >= 5) {
          const lockSeconds = Math.min(15 * 60, 60 * 2 ** (attempts.count - 5));
          attempts.lockedUntil = Date.now() + lockSeconds * 1000;
        }
        setJSON(KEYS.attempts, attempts);
        addLog("fail", `Failed sign-in attempt (${attempts.count})`);
        setGateError(
          "[data-login-error]",
          attempts.lockedUntil
            ? "Too many wrong tries. The panel is locked for a while."
            : "That PIN is not correct."
        );
        refreshLoginLock();
        pinEl.value = "";
        pinEl.focus();
        return;
      }

      setJSON(KEYS.attempts, { count: 0, lockedUntil: 0 });
      credential.lastLoginAt = Date.now();
      setJSON(KEYS.cred, credential);
      state.cred = credential;
      addLog("login", "Admin signed in");
      startSession();
      openPanel();
    } catch (error) {
      setGateError("[data-login-error]", "Could not check the PIN. Reload and try again.");
    } finally {
      state.busy = false;
      submit.textContent = "Open panel";
      pinEl.value = "";
      if ($("[data-shell]").hidden) {
        // On failure, let the countdown own the button state.
        submit.disabled = false;
        refreshLoginLock();
      }
    }
  }

  async function handleRecover(event) {
    event.preventDefault();
    if (state.busy) return;
    const codeEl = $("#recoverCode");
    const pinEl = $("#recoverPin");
    const pin2El = $("#recoverPin2");
    const submit = $("[data-recover-submit]");
    const code = normalizeRecovery(codeEl.value);
    const pin = String(pinEl.value || "").trim();
    const pin2 = String(pin2El.value || "").trim();
    setGateError("[data-recover-error]", "");

    if (code.length < 8) {
      setGateError("[data-recover-error]", "Enter the recovery code you saved.");
      codeEl.focus();
      return;
    }
    if (pin.length < 6) {
      setGateError("[data-recover-error]", "The new PIN needs at least 6 characters.");
      pinEl.focus();
      return;
    }
    if (pin !== pin2) {
      setGateError("[data-recover-error]", "The two new PINs do not match.");
      pin2El.focus();
      return;
    }

    const recovery = getJSON(KEYS.recovery, null);
    if (!recovery) {
      setGateError("[data-recover-error]", "No recovery code is stored on this device.");
      return;
    }

    state.busy = true;
    submit.disabled = true;
    submit.textContent = "Checking…";
    try {
      const ok = await verifySecret(normalizeRecovery(code), recovery);
      if (!ok) {
        setGateError("[data-recover-error]", "That recovery code is not correct.");
        addLog("fail", "Failed recovery-code attempt");
        return;
      }

      const salt = randomB64(16);
      const hash = await derive(pin, salt, PIN_ITER);
      const now = Date.now();
      const credential = {
        v: 1,
        salt,
        hash,
        iter: PIN_ITER,
        createdAt: now,
        lastLoginAt: now
      };
      setJSON(KEYS.cred, credential);
      setJSON(KEYS.attempts, { count: 0, lockedUntil: 0 });
      state.cred = credential;

      const nextRecovery = makeRecoveryCode();
      await storeRecovery(nextRecovery);
      addLog("recovery", "PIN reset with the recovery code");
      showRecovery(nextRecovery, {
        title: "PIN reset. New recovery code.",
        copy: "The old code no longer works. Save this new code before you continue."
      });
    } catch (error) {
      setGateError("[data-recover-error]", "Could not reset the PIN. Please try again.");
    } finally {
      state.busy = false;
      submit.disabled = false;
      submit.textContent = "Reset PIN";
      codeEl.value = "";
      pinEl.value = "";
      pin2El.value = "";
    }
  }

  /* ---------- Panel ---------- */

  function loadDrafts() {
    state.products = readCatalog();
    const site = getJSON(KEYS.site, {});
    state.site = site && typeof site === "object" && !Array.isArray(site) ? site : {};
    state.catalogDirty = false;
    state.settingsDirty = false;
    state.designDirty = false;
    refreshSaveState();
  }

  function openPanel() {
    const gate = $("[data-gate]");
    const shell = $("[data-shell]");
    if (gate) gate.hidden = true;
    if (shell) shell.hidden = false;
    clearInterval(state.loginTimer);
    state.loginTimer = null;
    loadDrafts();
    renderAll();
    showTab(state.tab || "overview");
    startSession();
    startIdleTimer();
    window.scrollTo(0, 0);
  }

  async function checkExistingGoogleSession() {
    const cloud = readCloudSettings();
    if (!cloud.config || !cloud.ownerEmailHashes.length) return;
    try {
      const mod = await initCloud();
      if (!mod) return;
      const user = mod.currentUser();
      if (!user) return;
      const hash = await mod.hashEmail(user.email);
      if (cloud.ownerEmailHashes.includes(hash)) {
        state.cloudUser = user;
        startSession();
        if ($("[data-shell]").hidden) openPanel();
      } else {
        await mod.signOutGoogle();
        clearSession();
        window.location.replace("about.html");
      }
    } catch (error) {
      // Leave the login gate in place if Firebase is unreachable.
    }
  }

  function boot() {
    if (!window.crypto || !window.crypto.subtle) {
      showGate("unsupported");
      return;
    }
    refreshGoogleGate();
    const credential = getJSON(KEYS.cred, null);
    if (credential && credential.hash && credential.salt) {
      state.cred = credential;
      if (hasSession()) openPanel();
      else {
        showGate("login");
        checkExistingGoogleSession();
      }
      return;
    }
    const cloud = readCloudSettings();
    if (isLocalHost() && !cloud.config) {
      showGate("setup");
      return;
    }
    if (hasSession()) openPanel();
    else showGate("login");
    checkExistingGoogleSession();
  }

  function refreshSaveState() {
    const indicator = $("[data-save-state]");
    if (!indicator) return;
    const dirty = state.catalogDirty || state.settingsDirty || state.designDirty;
    indicator.textContent = dirty ? "Unsaved changes" : "Saved";
    indicator.classList.toggle("dirty", dirty);
  }

  function renderAll() {
    renderStats();
    renderTasks();
    renderActivity();
    renderCatalog();
    fillSettings();
    fillDesign();
    fillCloud();
  }

  function renderCatalogue() {
    renderStats();
    renderCatalog();
  }

  function clone(value) {
    return JSON.parse(JSON.stringify(value));
  }

  function deepMerge(base, extra) {
    const out = clone(base && typeof base === "object" ? base : {});
    if (!extra || typeof extra !== "object" || Array.isArray(extra)) return out;
    Object.entries(extra).forEach(([key, value]) => {
      if (value && typeof value === "object" && !Array.isArray(value)) {
        out[key] = deepMerge(out[key] && typeof out[key] === "object" ? out[key] : {}, value);
      } else if (value !== undefined) {
        out[key] = value;
      }
    });
    return out;
  }

  function validHex(value) {
    return /^#[0-9a-f]{6}$/i.test(String(value || "").trim());
  }

  function contrastRatio(foreground, background) {
    const lum = (hex) => {
      const clean = String(hex || "").replace("#", "");
      if (!/^[0-9a-f]{6}$/i.test(clean)) return null;
      const rgb = [0, 2, 4].map((i) => parseInt(clean.slice(i, i + 2), 16) / 255);
      const linear = rgb.map((c) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4));
      return 0.2126 * linear[0] + 0.7152 * linear[1] + 0.0722 * linear[2];
    };
    const a = lum(foreground);
    const b = lum(background);
    if (a === null || b === null) return null;
    const high = Math.max(a, b);
    const low = Math.min(a, b);
    return (high + 0.05) / (low + 0.05);
  }

  function asList(value, fallback) {
    let list = value;
    if (typeof list === "string") list = list.split(/\r?\n|,/);
    if (!Array.isArray(list)) return (fallback || []).slice();
    list = list.map((item) => String(item || "").trim()).filter(Boolean);
    return list.length ? list : (fallback || []).slice();
  }

  function publishedCatalog() {
    return BASE_PRODUCTS.map((product) => normalizeProduct(product, product));
  }

  function normalizeProduct(raw, base) {
    const source = raw && typeof raw === "object" ? raw : {};
    const fallback = base && typeof base === "object" ? base : {};
    const pick = (key) => (source[key] !== undefined ? source[key] : fallback[key]);
    const price = Math.max(0, Math.round(Number(pick("price")) || 0));
    const compareRaw = Number(pick("compareAt"));
    const compareAt = Number.isFinite(compareRaw) && compareRaw > price ? Math.round(compareRaw) : 0;

    let images = [];
    if (Array.isArray(source.images)) images = source.images;
    else if (typeof source.images === "string") images = source.images.split(/\r?\n|,/);
    else if (Array.isArray(fallback.images)) images = fallback.images.slice();
    else if (fallback.image) images = [fallback.image];
    images = images.map((item) => String(item || "").trim()).filter(Boolean);

    const image = String(pick("image") || images[0] || "assets/img/photos/pink-crochet-bow.jpg").trim();
    if (!images.length) images = [image];
    else if (!images.includes(image)) images.unshift(image);

    return {
      slug: String(pick("slug") || "").trim(),
      name: String(pick("name") || "").trim(),
      category: String(pick("category") || "New pieces").trim(),
      price,
      ...(compareAt ? { compareAt } : {}),
      makeTime: String(pick("makeTime") || "3-5 days").trim(),
      short: String(pick("short") || "").trim(),
      description: String(pick("description") || "").trim(),
      details: String(pick("details") || "").trim(),
      care: String(pick("care") || "").trim(),
      colors: asList(pick("colors"), ["Custom palette"]),
      includes: asList(pick("includes"), ["Care card"]),
      image,
      images,
      badge: String(pick("badge") || "").trim(),
      bestseller: Boolean(pick("bestseller")),
      hidden: Boolean(pick("hidden"))
    };
  }

  function readCatalog() {
    const stored = getJSON(KEYS.catalog, null);
    if (stored && typeof stored === "object" && !Array.isArray(stored) && Array.isArray(stored.products)) {
      return stored.products
        .map((item) => normalizeProduct(item))
        .filter((item) => item.slug);
    }
    // Older drafts stored only { slug: { price, name, ... } } overrides.
    if (stored && typeof stored === "object" && !Array.isArray(stored)) {
      return BASE_PRODUCTS.map((base) => {
        const override = stored[base.slug];
        if (!override || typeof override !== "object") return normalizeProduct(base, base);
        return normalizeProduct({ ...base, ...override }, base);
      });
    }
    return publishedCatalog();
  }

  function slugify(value) {
    return String(value || "")
      .toLowerCase()
      .replace(/['’]/g, "")
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-+|-+$/g, "")
      .slice(0, 60);
  }

  function uniqueSlug(name) {
    const root = slugify(name) || "piece";
    let slug = root;
    let count = 2;
    while (state.products.some((product) => product.slug === slug)) {
      slug = `${root}-${count}`;
      count += 1;
    }
    return slug;
  }

  function productBySlug(slug) {
    return state.products.find((product) => product.slug === slug) || null;
  }

  function renderStats() {
    const live = state.products.filter((product) => !product.hidden);
    const hidden = state.products.length - live.length;
    const average = live.length
      ? Math.round(live.reduce((sum, product) => sum + product.price, 0) / live.length)
      : 0;

    const liveEl = $("[data-stat-live]");
    const hiddenEl = $("[data-stat-hidden]");
    const avgEl = $("[data-stat-avg]");
    const lastEl = $("[data-stat-last]");
    const badge = $("[data-count-badge]");
    if (liveEl) liveEl.textContent = String(live.length);
    if (hiddenEl) hiddenEl.textContent = String(hidden);
    if (avgEl) avgEl.textContent = inr.format(average);
    if (badge) badge.textContent = String(live.length);
    if (lastEl) {
      const last = state.cred && state.cred.lastLoginAt;
      lastEl.textContent = last ? formatDay(last) : "—";
      lastEl.title = last ? formatWhen(last) : "";
    }
  }

  function renderTasks() {
    const tasks = getJSON(KEYS.tasks, {}) || {};
    let done = 0;
    $$("[data-task]").forEach((input) => {
      const checked = Boolean(tasks[input.dataset.task]);
      input.checked = checked;
      if (checked) done += 1;
    });
    const score = $("[data-checklist-score]");
    if (score) score.textContent = `${done}/4`;
  }

  function renderActivity() {
    const list = $("[data-activity]");
    if (!list) return;
    const log = getJSON(KEYS.log, []);
    if (!Array.isArray(log) || !log.length) {
      list.innerHTML = '<li class="activity-empty">No activity yet. Sign-ins, saves and exports appear here.</li>';
      return;
    }
    list.innerHTML = log
      .slice(0, 12)
      .map(
        (entry) =>
          `<li><span>${escapeHTML((entry && entry.text) || "Activity")}</span><span class="activity-time">${escapeHTML(
            formatWhen(entry && entry.at)
          )}</span></li>`
      )
      .join("");
  }

  function renderCatalog() {
    const list = $("[data-catalog-list]");
    if (!list) return;
    fillCatalogDatalists();
    if (!state.products.length) {
      list.innerHTML = `
        <div class="admin-card cat-empty">
          <p class="card-copy">No pieces in the catalogue. Add the first one, or restore the published catalogue.</p>
          <div class="button-row">
            <button class="admin-btn dark" type="button" data-cat-add>Add a new piece</button>
            <button class="admin-btn ghost" type="button" data-catalog-reset-all>Restore published catalogue</button>
          </div>
        </div>`;
      return;
    }
    list.innerHTML = state.products.map((product, index) => {
      const meta = [product.category, product.badge].filter(Boolean).map((item) => `<span>${escapeHTML(item)}</span>`).join("");
      return `
        <article class="cat-item" data-cat-item data-slug="${escapeHTML(product.slug)}">
          <img class="cat-thumb" src="${escapeHTML(product.image)}" alt="" loading="lazy" width="86" height="108">
          <div class="cat-main">
            <div class="cat-meta">${meta}<span class="cat-status${product.hidden ? " is-hidden" : ""}">${product.hidden ? "Hidden" : "Live"}</span></div>
            <label class="cat-field">
              <span>Name</span>
              <input type="text" data-cat-name value="${escapeHTML(product.name)}" autocomplete="off">
            </label>
            <div class="cat-row">
              <label class="cat-field">
                <span>Price (₹)</span>
                <input type="number" data-cat-price value="${escapeHTML(product.price)}" min="0" step="1" inputmode="numeric">
              </label>
              <label class="cat-field">
                <span>Make time</span>
                <input type="text" data-cat-time value="${escapeHTML(product.makeTime)}" autocomplete="off">
              </label>
            </div>
            <p class="cat-short">${escapeHTML(product.short || "No short description yet.")}</p>
          </div>
          <div class="cat-side">
            <label class="switch"><input type="checkbox" data-cat-hidden ${product.hidden ? "checked" : ""}> <span>Hidden</span></label>
            <div class="cat-actions">
              <button class="admin-btn ghost small" type="button" data-cat-edit>Edit</button>
              <button class="icon-btn" type="button" data-cat-up aria-label="Move ${escapeHTML(product.name)} up" ${index === 0 ? "disabled" : ""}>↑</button>
              <button class="icon-btn" type="button" data-cat-down aria-label="Move ${escapeHTML(product.name)} down" ${index === state.products.length - 1 ? "disabled" : ""}>↓</button>
              <button class="link-btn cat-delete" type="button" data-cat-delete>Delete</button>
            </div>
          </div>
        </article>`;
    }).join("");
  }

  function fillCatalogDatalists() {
    const categories = [...new Set(state.products.map((product) => product.category).filter(Boolean))];
    const categoryList = $("#category-options");
    if (categoryList) {
      categoryList.innerHTML = categories.map((category) => `<option value="${escapeHTML(category)}"></option>`).join("");
    }
    const photos = new Set();
    state.products.forEach((product) => {
      (product.images || []).forEach((image) => photos.add(image));
      if (product.image) photos.add(product.image);
    });
    BASE_PRODUCTS.forEach((product) => {
      (product.images || []).forEach((image) => photos.add(image));
      if (product.image) photos.add(product.image);
    });
    const photoList = $("#photo-options");
    if (photoList) {
      photoList.innerHTML = [...photos].map((photo) => `<option value="${escapeHTML(photo)}"></option>`).join("");
    }
  }

  function fillSettings() {
    $$("[data-setting]").forEach((input) => {
      const key = input.dataset.setting;
      const saved = Object.prototype.hasOwnProperty.call(state.site, key) ? state.site[key] : BASE_SITE[key];
      input.value = saved === undefined || saved === null ? "" : saved;
    });
    setGateError("[data-settings-error]", "");
  }

  function collectCatalog() {
    for (const item of $$("[data-cat-item]")) {
      const product = productBySlug(item.dataset.slug);
      if (!product) continue;
      const nameEl = $("[data-cat-name]", item);
      const priceEl = $("[data-cat-price]", item);
      const timeEl = $("[data-cat-time]", item);
      const hiddenEl = $("[data-cat-hidden]", item);
      const name = nameEl.value.trim();
      const priceRaw = priceEl.value.trim();
      const price = Number(priceRaw);
      const makeTime = timeEl.value.trim();

      if (!name) {
        adminToast("Every piece needs a name.");
        nameEl.focus();
        return false;
      }
      if (!priceRaw || !Number.isFinite(price) || price < 0) {
        adminToast("Enter a valid price (0 or more).");
        priceEl.focus();
        return false;
      }
      if (!makeTime) {
        adminToast("Every piece needs a make time.");
        timeEl.focus();
        return false;
      }

      product.name = name;
      product.price = Math.round(price);
      product.makeTime = makeTime;
      product.hidden = hiddenEl.checked;
    }
    return true;
  }

  function saveCatalog(options) {
    const quiet = options && options.quiet;
    if (!collectCatalog()) return false;
    const saved = setJSON(KEYS.catalog, { version: 2, products: state.products });
    if (!saved) return false;
    state.catalogDirty = false;
    refreshSaveState();
    renderCatalogue();
    addLog("catalogue", "Catalogue draft saved");
    if (!quiet) {
      adminToast("Catalogue draft saved on this device.");
      maybeCloudPush();
    }
    return true;
  }

  function discardCatalog() {
    if (!state.catalogDirty) {
      adminToast("No unsaved catalogue changes.");
      return;
    }
    loadDrafts();
    renderAll();
    adminToast("Unsaved catalogue changes discarded.");
  }

  function resetCatalog() {
    if (!window.confirm("Restore every piece to the published products.js file? Your unsaved catalogue changes in this browser will be replaced.")) return;
    state.products = publishedCatalog();
    state.catalogDirty = true;
    renderCatalogue();
    refreshSaveState();
    adminToast("Published catalogue restored in this draft. Save it to keep the change.");
  }

  function deleteProduct(slug) {
    const product = productBySlug(slug);
    if (!product) return;
    if (!window.confirm(`Delete “${product.name}” from the draft? It disappears from the storefront when you publish products.js.`)) return;
    state.products = state.products.filter((item) => item.slug !== slug);
    state.catalogDirty = true;
    renderCatalogue();
    refreshSaveState();
    adminToast("Piece deleted from the draft. Save the draft, then download products.js to publish.");
  }

  function moveProduct(slug, direction) {
    if (!collectCatalog()) return;
    const index = state.products.findIndex((product) => product.slug === slug);
    const nextIndex = index + direction;
    if (index < 0 || nextIndex < 0 || nextIndex >= state.products.length) return;
    const copy = state.products.slice();
    const [item] = copy.splice(index, 1);
    copy.splice(nextIndex, 0, item);
    state.products = copy;
    state.catalogDirty = true;
    renderCatalogue();
    refreshSaveState();
  }

  function setField(name, value) {
    const field = $(`[data-pf="${name}"]`);
    if (!field) return;
    if (field.type === "checkbox") field.checked = Boolean(value);
    else field.value = value === undefined || value === null ? "" : value;
  }

  function readField(name) {
    const field = $(`[data-pf="${name}"]`);
    if (!field) return "";
    return field.type === "checkbox" ? field.checked : field.value.trim();
  }

  function updatePhotoPreview() {
    const input = $('[data-pf="image"]');
    const preview = $("[data-pf-preview]");
    const note = $("[data-pf-preview-note]");
    if (!input || !preview) return;
    const value = input.value.trim();
    if (!value) {
      preview.style.visibility = "hidden";
      if (note) note.textContent = "Add an image path to see the preview.";
      return;
    }
    preview.style.visibility = "visible";
    preview.src = value;
    if (note) note.textContent = "Use a 4:5 photo, at least 900 × 1125 px.";
  }

  function openProductDialog(slug) {
    const dialog = $("[data-product-dialog]");
    const form = $("[data-product-form]");
    if (!dialog || !form) return;
    const product = slug ? productBySlug(slug) : null;
    state.editingSlug = product ? product.slug : null;
    form.reset();
    setGateError("[data-product-error]", "");
    const title = $("[data-product-dialog-title]");
    if (title) title.textContent = product ? "Edit this piece" : "Add a new piece";

    if (product) {
      setField("name", product.name);
      setField("category", product.category);
      setField("price", product.price);
      setField("makeTime", product.makeTime);
      setField("badge", product.badge);
      setField("short", product.short);
      setField("image", product.image);
      setField("extraImages", product.images.slice(1).join(", "));
      setField("description", product.description);
      setField("details", product.details);
      setField("care", product.care);
      setField("colors", product.colors.join(", "));
      setField("includes", product.includes.join(", "));
      setField("bestseller", product.bestseller);
      setField("hidden", product.hidden);
    } else {
      setField("makeTime", "3-5 days");
      setField("category", state.products[0] ? state.products[0].category : "Bouquets");
      setField("colors", "Custom palette");
      setField("includes", "Gift wrap, Care card");
    }
    updatePhotoPreview();
    if (typeof dialog.showModal === "function") dialog.showModal();
    else dialog.setAttribute("open", "");
    const nameInput = $('[data-pf="name"]');
    if (nameInput) setTimeout(() => nameInput.focus(), 50);
  }

  function closeProductDialog() {
    const dialog = $("[data-product-dialog]");
    if (!dialog) return;
    if (typeof dialog.close === "function" && dialog.open) dialog.close();
    else dialog.removeAttribute("open");
    state.editingSlug = null;
  }

  function saveProductFromDialog(event) {
    event.preventDefault();
    const name = readField("name");
    const category = readField("category") || "New pieces";
    const priceRaw = readField("price");
    const price = Number(priceRaw);
    const makeTime = readField("makeTime");
    const short = readField("short");
    const image = readField("image");
    const description = readField("description");

    const fail = (message, field) => {
      setGateError("[data-product-error]", message);
      const input = $(`[data-pf="${field}"]`);
      if (input) input.focus();
    };

    if (!name) return fail("Give this piece a name.", "name");
    if (!priceRaw || !Number.isFinite(price) || price < 0) return fail("Enter a valid price (0 or more).", "price");
    if (!makeTime) return fail("Add a make time, for example 3-5 days.", "makeTime");
    if (!short) return fail("Add one short line for the product card.", "short");
    if (!image) return fail("Add the main photo path or URL.", "image");
    if (!description) return fail("Add a description for the product page.", "description");

    const extras = asList(readField("extraImages"), []);
    const images = [image, ...extras.filter((item) => item !== image)];
    const existing = state.editingSlug ? productBySlug(state.editingSlug) : null;
    const product = normalizeProduct({
      slug: existing ? existing.slug : uniqueSlug(name),
      name,
      category,
      price: Math.round(price),
      ...(existing && existing.compareAt ? { compareAt: existing.compareAt } : {}),
      makeTime,
      short,
      description,
      details: readField("details") || "Details coming soon.",
      care: readField("care") || "Spot clean gently and store away from water.",
      colors: asList(readField("colors"), ["Custom palette"]),
      includes: asList(readField("includes"), ["Care card"]),
      image,
      images,
      badge: readField("badge"),
      bestseller: readField("bestseller"),
      hidden: readField("hidden")
    });

    if (existing) Object.assign(existing, product);
    else state.products.push(product);
    state.catalogDirty = true;
    closeProductDialog();
    renderCatalogue();
    refreshSaveState();
    adminToast(existing ? "Piece updated in the draft. Save it to keep the change." : "New piece added to the draft. Save it to keep the change.");
  }

  function productsFile() {
    const rows = state.products.map((product) => {
      const out = {
        slug: product.slug,
        name: product.name,
        category: product.category,
        price: Number(product.price),
        ...(product.compareAt ? { compareAt: Number(product.compareAt) } : {}),
        makeTime: product.makeTime,
        short: product.short,
        description: product.description,
        details: product.details,
        care: product.care,
        colors: product.colors,
        includes: product.includes,
        image: product.image,
        images: product.images,
        badge: product.badge,
        bestseller: Boolean(product.bestseller)
      };
      if (product.hidden) out.hidden = true;
      return out;
    });
    const header =
      "/* Pyaar Se Bunaa product catalog\n" +
      `   Exported from Studio admin on ${dateStamp()}.\n` +
      "   Replace assets/js/products.js with this file, then redeploy.\n" +
      "   Images live in assets/img/photos/. Real photos are still recommended.\n" +
      "   Only add compareAt if the piece was genuinely sold at that higher price. */\n\n";
    return `${header}window.PRODUCTS = ${JSON.stringify(rows, null, 2)};\n`;
  }

  function exportProducts() {
    if (!saveCatalog({ quiet: true })) return;
    downloadFile("products.js", productsFile(), "text/javascript");
    addLog("export", "products.js downloaded");
    adminToast("products.js downloaded. Replace assets/js/products.js on your host.");
  }

  function collectSettings() {
    const read = (key) => {
      const input = $(`[data-setting="${key}"]`);
      return input ? input.value : "";
    };
    const phone = normalizePhone(read("phone"));
    const phoneDisplay = read("phoneDisplay").trim();
    const brand = read("brand").trim() || String(BASE_SITE.brand || "Pyaar Se Bunaa");
    const tagline = read("tagline").trim();
    const instagram = read("instagram").trim();
    const instagramHandle = read("instagramHandle").trim();
    const orderChannel = read("orderChannel") === "instagram" ? "instagram" : "whatsapp";
    const whatsappMessageUrl = read("whatsappMessageUrl").trim();
    const city = read("city").trim();
    const responseTime = read("responseTime").trim();
    const hours = read("hours").trim();
    const freeRaw = read("freeShipping").trim();
    const freeShipping = freeRaw === "" ? null : Math.round(Number(freeRaw));

    if (phone && (phone.length < 10 || phone.length > 15)) {
      return { error: "WhatsApp number needs 10-15 digits including the country code.", field: "phone" };
    }
    if (freeShipping !== null && (!Number.isFinite(freeShipping) || freeShipping < 0)) {
      return { error: "Enter a valid free-shipping amount (0 or more).", field: "freeShipping" };
    }
    if (instagram && !/^https?:\/\//i.test(instagram)) {
      return { error: "Instagram link should start with https://.", field: "instagram" };
    }
    if (whatsappMessageUrl && !/^https?:\/\//i.test(whatsappMessageUrl)) {
      return { error: "WhatsApp link should start with https://.", field: "whatsappMessageUrl" };
    }
    return {
      phone,
      phoneDisplay,
      brand,
      tagline,
      instagram,
      instagramHandle,
      orderChannel,
      whatsappMessageUrl,
      city,
      responseTime,
      hours,
      freeShipping
    };
  }

  function saveSettings(options) {
    const quiet = options && options.quiet;
    const result = collectSettings();
    if (result.error) {
      setGateError("[data-settings-error]", result.error);
      const field = $(`[data-setting="${result.field}"]`);
      if (field) field.focus();
      return false;
    }
    setGateError("[data-settings-error]", "");

    const next = { ...state.site };
    const put = (key, value, baseValue) => {
      if (value !== baseValue) next[key] = value;
      else delete next[key];
    };
    put("brand", result.brand, BASE_SITE.brand || "Pyaar Se Bunaa");
    put("tagline", result.tagline, BASE_SITE.tagline || "");
    put("phone", result.phone, normalizePhone(BASE_SITE.phone));
    put("phoneDisplay", result.phoneDisplay, BASE_SITE.phoneDisplay || "");
    put("instagram", result.instagram, BASE_SITE.instagram || "");
    put("instagramHandle", result.instagramHandle, BASE_SITE.instagramHandle || "");
    put("orderChannel", result.orderChannel, BASE_SITE.orderChannel || "whatsapp");
    put("whatsappMessageUrl", result.whatsappMessageUrl, BASE_SITE.whatsappMessageUrl || "");
    if (result.city) put("city", result.city, BASE_SITE.city || "");
    if (result.responseTime) put("responseTime", result.responseTime, BASE_SITE.responseTime || "");
    if (result.hours) put("hours", result.hours, BASE_SITE.hours || "");
    if (result.freeShipping !== null) {
      put("freeShipping", result.freeShipping, Number(BASE_SITE.freeShipping));
    }

    state.site = next;
    if (Object.keys(next).length) setJSON(KEYS.site, next);
    else localStorage.removeItem(KEYS.site);
    state.settingsDirty = false;
    refreshSaveState();
    addLog("settings", "Store settings draft saved");
    if (!quiet) {
      adminToast(
        result.phone.length >= 10
          ? "Saved. Prefilled WhatsApp orders now work on this device."
          : "Store settings saved on this device."
      );
      maybeCloudPush();
    }
    return true;
  }

  function discardSettings() {
    if (!state.settingsDirty) {
      adminToast("No unsaved store-setting changes.");
      return;
    }
    fillSettings();
    state.settingsDirty = false;
    refreshSaveState();
    adminToast("Unsaved store-setting changes discarded.");
  }

  function configFile() {
    const values = collectSettings();
    if (values.error) return null;
    const site = deepMerge(clone(BASE_SITE), state.site);
    site.brand = values.brand;
    site.tagline = values.tagline;
    site.phone = values.phone;
    site.phoneDisplay = values.phoneDisplay || "";
    site.instagram = values.instagram;
    site.instagramHandle = values.instagramHandle;
    site.orderChannel = values.orderChannel;
    site.whatsappMessageUrl = values.whatsappMessageUrl;
    site.city = values.city || BASE_SITE.city || "";
    site.responseTime = values.responseTime || BASE_SITE.responseTime || "";
    site.hours = values.hours || BASE_SITE.hours || "";
    site.freeShipping =
      values.freeShipping === null ? Number(BASE_SITE.freeShipping) || 999 : values.freeShipping;
    site.theme = deepMerge(clone(BASE_SITE.theme || {}), state.site.theme || {});
    site.content = deepMerge(clone(BASE_SITE.content || {}), state.site.content || {});
    site.customCss =
      state.site.customCss !== undefined ? state.site.customCss : BASE_SITE.customCss || "";
    site.cloud = publicCloudSettings();
    delete site.cloud.ownerEmails;

    const header =
      "/* Store settings, design and optional Firebase config. Exported from Studio admin on " +
      dateStamp() +
      ".\n" +
      "   Replace assets/js/config.js with this file, then redeploy.\n" +
      "   A 10-15 digit `phone` enables fully written WhatsApp order messages.\n" +
      "   `cloud` is a public web config; Firestore rules protect writes. */\n\n";
    return `${header}window.SITE = ${JSON.stringify(site, null, 2)};\n`;
  }

  async function exportConfig() {
    if (!saveSettings({ quiet: true })) return;
    if (!saveDesign({ quiet: true })) return;
    state.site.cloud = publicCloudSettings();
    const text = configFile();
    if (!text) {
      adminToast("Check the highlighted settings before exporting.");
      return;
    }
    downloadFile("config.js", text, "text/javascript");
    addLog("export", "config.js downloaded");
    adminToast("config.js downloaded. Replace assets/js/config.js on your host.");
  }

  /* ---------- Design & words ---------- */

  function currentThemeFromInputs() {
    const theme = {};
    $$("[data-theme]").forEach((input) => {
      theme[input.dataset.theme] = input.value;
    });
    $$("[data-theme-range]").forEach((input) => {
      theme[input.dataset.themeRange] = `${input.value}px`;
    });
    return theme;
  }

  function updateDesignContrast(theme) {
    const el = $("[data-contrast-check]");
    if (!el) return;
    const ink = contrastRatio(theme.ink, theme.ivory);
    const muted = contrastRatio(theme.muted, theme.ivory);
    const accent = contrastRatio(theme.accentDark || theme.accent, theme.ivory);
    const button = contrastRatio("#ffffff", theme.accent);
    const footer = contrastRatio(theme.footerText, theme.footerBg);
    const fmt = (value) => (value === null ? "—" : `${value.toFixed(1)}:1`);
    const ok = (value, min) => value !== null && value >= min;
    const parts = [
      `Text <strong class="${ok(ink, 7) ? "" : "warn"}">${fmt(ink)}</strong>`,
      `Muted <strong class="${ok(muted, 4.5) ? "" : "warn"}">${fmt(muted)}</strong>`,
      `Accent <strong class="${ok(accent, 4.5) ? "" : "warn"}">${fmt(accent)}</strong>`,
      `Button <strong class="${ok(button, 4.5) ? "" : "warn"}">${fmt(button)}</strong>`,
      `Footer <strong class="${ok(footer, 4.5) ? "" : "warn"}">${fmt(footer)}</strong>`
    ];
    el.innerHTML = `Contrast check · ${parts.join(" · ")}`;
  }

  function updatePresetState(theme) {
    $$("[data-preset]").forEach((button) => {
      const preset = DESIGN_PRESETS[button.dataset.preset];
      if (!preset) return;
      const match = Object.entries(preset).every(
        ([key, value]) => String(theme[key] || "").toLowerCase() === value.toLowerCase()
      );
      button.classList.toggle("active", match);
    });
  }

  function fillDesign() {
    const theme = deepMerge(clone(BASE_SITE.theme || {}), state.site.theme || {});
    const content = deepMerge(clone(BASE_SITE.content || {}), state.site.content || {});

    $$("[data-theme]").forEach((input) => {
      const value = theme[input.dataset.theme];
      if (value !== undefined && value !== null) input.value = value;
    });
    $$("[data-theme-hex]").forEach((code) => {
      const input = $(`[data-theme="${code.dataset.themeHex}"]`);
      if (input) code.textContent = input.value;
    });
    $$("[data-theme-range]").forEach((input) => {
      const numeric = parseInt(String(theme[input.dataset.themeRange] || ""), 10);
      input.value = Number.isFinite(numeric) ? numeric : 14;
    });
    $$("[data-range-out]").forEach((output) => {
      const input = $(`[data-theme-range="${output.dataset.rangeOut}"]`);
      if (input) output.textContent = `${input.value}px`;
    });
    $$("[data-content]").forEach((input) => {
      const value = content[input.dataset.content];
      if (value !== undefined && value !== null) input.value = value;
    });
    const css = $("[data-custom-css]");
    if (css) css.value = state.site.customCss !== undefined ? state.site.customCss : BASE_SITE.customCss || "";

    state.designDirty = false;
    updatePresetState(theme);
    updateDesignContrast(theme);
    refreshSaveState();
  }

  function collectDesign() {
    const theme = deepMerge(clone(BASE_SITE.theme || {}), {});
    const colors = $$("[data-theme]");
    for (const input of colors) {
      if (input.tagName === "SELECT") {
        theme[input.dataset.theme] = input.value;
        continue;
      }
      const value = input.value.trim();
      if (!validHex(value)) {
        return { error: `Choose a valid colour for “${input.dataset.theme}”.`, field: input };
      }
      theme[input.dataset.theme] = value.toLowerCase();
    }
    $$("[data-theme-range]").forEach((input) => {
      const numeric = Math.max(0, Math.min(48, parseInt(input.value, 10) || 0));
      theme[input.dataset.themeRange] = `${numeric}px`;
    });

    const content = deepMerge(clone(BASE_SITE.content || {}), {});
    $$("[data-content]").forEach((input) => {
      content[input.dataset.content] = input.value;
    });
    if (!String(content.heroTitle || "").trim()) {
      return { error: "Hero title cannot be empty.", field: $('[data-content="heroTitle"]') };
    }
    if (!String(content.heroText || "").trim()) {
      return { error: "Hero paragraph cannot be empty.", field: $('[data-content="heroText"]') };
    }

    const css = $("[data-custom-css]");
    return {
      theme,
      content,
      customCss: css ? css.value : ""
    };
  }

  function saveDesign(options) {
    const quiet = options && options.quiet;
    const result = collectDesign();
    if (result.error) {
      adminToast(result.error);
      if (result.field) result.field.focus();
      return false;
    }
    const next = {
      ...state.site,
      theme: result.theme,
      content: result.content,
      customCss: result.customCss
    };
    state.site = next;
    if (!setJSON(KEYS.site, next)) return false;
    state.designDirty = false;
    refreshSaveState();
    updateDesignContrast(result.theme);
    addLog("design", "Design and words draft saved");
    if (!quiet) {
      adminToast("Design saved on this device. Preview it or export config.js.");
      maybeCloudPush();
    }
    return true;
  }

  function discardDesign() {
    if (!state.designDirty) {
      adminToast("No unsaved design changes.");
      return;
    }
    const stored = getJSON(KEYS.site, {});
    state.site = stored && typeof stored === "object" && !Array.isArray(stored) ? stored : {};
    fillDesign();
    fillSettings();
    state.designDirty = false;
    state.settingsDirty = false;
    refreshSaveState();
    adminToast("Unsaved design changes discarded.");
  }

  function resetDesign() {
    if (!window.confirm("Load the original Rosewater design and all default words? This replaces the current design draft when you save.")) return;
    state.site = {
      ...state.site,
      theme: clone(BASE_SITE.theme || {}),
      content: clone(BASE_SITE.content || {}),
      customCss: BASE_SITE.customCss || ""
    };
    fillDesign();
    state.designDirty = true;
    refreshSaveState();
    adminToast("Original design loaded. Press “Save design draft” to keep it.");
  }

  function previewDesign() {
    if (!saveDesign({ quiet: true })) return;
    const win = window.open(`index.html?preview=${Date.now()}`, "_blank");
    if (!win) {
      adminToast("The browser blocked the preview tab. Allow pop-ups and try again.");
      return;
    }
    try { win.opener = null; } catch (error) {}
    adminToast("Preview opened with the saved draft. Publish config.js when it looks right.");
  }

  function applyPreset(name) {
    const preset = DESIGN_PRESETS[name];
    if (!preset) return;
    Object.entries(preset).forEach(([key, value]) => {
      const input = $(`[data-theme="${key}"]`);
      if (input) input.value = value;
    });
    const theme = currentThemeFromInputs();
    $$("[data-theme-hex]").forEach((code) => {
      const input = $(`[data-theme="${code.dataset.themeHex}"]`);
      if (input) code.textContent = input.value;
    });
    updatePresetState(theme);
    updateDesignContrast(theme);
    state.designDirty = true;
    refreshSaveState();
  }

  /* ---------- Cloud sync & Google login ---------- */

  function readCloudSettings() {
    const base = BASE_SITE.cloud && typeof BASE_SITE.cloud === "object" ? BASE_SITE.cloud : {};
    const saved = getJSON(KEYS.cloud, null);
    const merged = {
      ...CLOUD_DEFAULT,
      ...base,
      ...(saved && typeof saved === "object" ? saved : {})
    };
    merged.ownerEmails = Array.isArray(merged.ownerEmails)
      ? merged.ownerEmails.map((email) => String(email).trim().toLowerCase()).filter(Boolean)
      : [];
    merged.ownerEmailHashes = Array.isArray(merged.ownerEmailHashes)
      ? merged.ownerEmailHashes.map((hash) => String(hash).trim().toLowerCase()).filter(Boolean)
      : [];
    merged.docPath = String(merged.docPath || CLOUD_DEFAULT.docPath).trim();
    merged.config = merged.config && typeof merged.config === "object" ? merged.config : null;
    return merged;
  }

  function publicCloudSettings() {
    const cloud = readCloudSettings();
    return {
      enabled: Boolean(cloud.enabled),
      config: cloud.config || null,
      docPath: cloud.docPath || CLOUD_DEFAULT.docPath,
      ownerEmailHashes: cloud.ownerEmailHashes.slice()
    };
  }

  function parseCloudConfig(raw) {
    const text = String(raw || "").trim();
    if (!text) return null;
    let parsed;
    try {
      parsed = JSON.parse(text);
    } catch (error) {
      throw new Error("That is not valid JSON. Paste the whole Firebase config object.");
    }
    if (parsed && parsed.firebaseConfig && typeof parsed.firebaseConfig === "object") {
      parsed = parsed.firebaseConfig;
    }
    if (parsed && parsed.config && typeof parsed.config === "object") parsed = parsed.config;
    if (!parsed || typeof parsed !== "object") {
      throw new Error("Firebase config must be a JSON object.");
    }
    if (!parsed.apiKey || !parsed.authDomain || !parsed.projectId) {
      throw new Error("Firebase config needs apiKey, authDomain and projectId.");
    }
    return {
      apiKey: String(parsed.apiKey).trim(),
      authDomain: String(parsed.authDomain).trim(),
      projectId: String(parsed.projectId).trim(),
      appId: String(parsed.appId || "").trim(),
      storageBucket: String(parsed.storageBucket || "").trim(),
      messagingSenderId: String(parsed.messagingSenderId || "").trim()
    };
  }

  function splitEmails(value) {
    return String(value || "")
      .split(/[\s,;]+/)
      .map((email) => email.trim().toLowerCase())
      .filter(Boolean);
  }

  async function hashEmails(emails) {
    const list = [];
    for (const email of emails) {
      const bytes = new TextEncoder().encode(email);
      const digest = await crypto.subtle.digest("SHA-256", bytes);
      list.push(
        Array.from(new Uint8Array(digest))
          .map((byte) => byte.toString(16).padStart(2, "0"))
          .join("")
      );
    }
    return list;
  }

  async function loadCloudModule() {
    if (state.cloudModule) return state.cloudModule;
    const url = new URL("assets/js/firebase-cloud.js?v=3", document.baseURI).href;
    state.cloudModule = await import(url);
    return state.cloudModule;
  }

  async function initCloud() {
    const cloud = readCloudSettings();
    if (!cloud.config) {
      state.cloudUser = null;
      return null;
    }
    const mod = await loadCloudModule();
    await mod.init(cloud.config);
    state.cloudUser = mod.currentUser();
    return mod;
  }

  function cloudErrorMessage(error) {
    const code = error && error.code ? String(error.code) : "";
    if (code === "auth/popup-closed-by-user" || code === "auth/cancelled-popup-request") {
      return "Google window was closed before finishing. Try again.";
    }
    if (code === "auth/unauthorized-domain") {
      return "This website is not authorised in Firebase. Add localhost and your domain in Authentication → Settings → Authorized domains.";
    }
    if (code === "auth/operation-not-allowed") {
      return "Google sign-in is not enabled in Firebase. Turn it on in Authentication → Sign-in method.";
    }
    if (code === "auth/popup-blocked") {
      return "Browser ne Google window block kar di. Pop-ups allow karo, ya site Chrome me kholo.";
    }
    if (code === "auth/network-request-failed") {
      return "The network blocked Firebase. Check the internet connection and try again.";
    }
    if (/dynamically imported module|importing a module script|error loading/i.test((error && error.message) || "")) {
      return "Firebase library load nahi hui. Internet check karo, page refresh karo, phir dobara try karo.";
    }
    if (code === "permission-denied" || (error && /permission/i.test(error.message || ""))) {
      return "Firestore rules blocked this action. Add your Gmail address to the rules in FIREBASE-SETUP.md and publish them.";
    }
    return (error && error.message) || "Cloud action failed. Try again.";
  }

  function notOwnerMessage(email) {
    const messages = [
      `Arre! ${email} is allowed list me nahi hai. Yeh panel sirf maker ke liye hai — par aap customer ho toh WhatsApp pe hello bolna! 😄`,
      "Oops! Yeh private studio door hai. Aapka Google account owner list me nahi mila. Shop ka darwaza hamesha khula hai. 🌸",
      "Nice try! 😄 Par yeh admin panel sirf Pyaar Se Bunaa ke owner ke liye hai. Aapke liye ek handmade smile reserved hai."
    ];
    return messages[Math.floor(Math.random() * messages.length)];
  }

  function refreshGoogleGate() {
    const button = $("[data-google-login]");
    const hint = $("[data-google-hint]");
    if (!button) return;
    const cloud = readCloudSettings();
    const ready = Boolean(cloud.config && cloud.ownerEmailHashes.length);
    button.disabled = !ready;
    if (hint) {
      hint.hidden = ready;
      if (!ready) {
        const hasLocalPin = Boolean(getJSON(KEYS.cred, null));
        hint.textContent = hasLocalPin
          ? "Google login is off. Sign in with the PIN, then open Settings → Cloud sync and add Firebase plus your Gmail address."
          : "Panel is locked to the owner Google account. Add your Firebase web config in assets/js/config.js (cloud.config) to enable Google sign-in.";
      }
    }
  }

  async function googleOwnerUser() {
    const cloud = readCloudSettings();
    if (!cloud.config) throw new Error("Firebase is not connected yet.");
    if (!cloud.ownerEmailHashes.length) throw new Error("Add the owner Gmail address in Settings → Cloud sync first.");
    const mod = await loadCloudModule();
    await mod.init(cloud.config);
    const existing = mod.currentUser();
    if (existing) {
      const existingHash = await mod.hashEmail(existing.email);
      if (cloud.ownerEmailHashes.includes(existingHash)) return { user: existing, mod };
      await mod.signOutGoogle();
    }
    const user = await mod.signInWithGoogle(cloud.config);
    const hash = await mod.hashEmail(user.email);
    if (!cloud.ownerEmailHashes.includes(hash)) {
      await mod.signOutGoogle();
      const error = new Error("not-owner");
      error.notOwner = true;
      error.email = user.email;
      throw error;
    }
    return { user, mod };
  }

  async function handleGoogleLogin() {
    if (state.googleBusy) return;
    const button = $("[data-google-login]");
    const cloud = readCloudSettings();
    if (!cloud.config || !cloud.ownerEmailHashes.length) {
      refreshGoogleGate();
      return;
    }
    state.googleBusy = true;
    if (button) button.disabled = true;
    setGateError("[data-login-error]", "");
    try {
      const { user } = await googleOwnerUser();
      state.cloudUser = user;
      startSession();
      openPanel();
      adminToast(`Google connected as ${user.email}.`);
    } catch (error) {
      if (error && error.notOwner) {
        clearSession();
        window.location.replace("about.html");
        return;
      } else {
        setGateError("[data-login-error]", cloudErrorMessage(error));
      }
    } finally {
      state.googleBusy = false;
      refreshGoogleGate();
    }
  }

  function fillCloud() {
    const cloud = readCloudSettings();
    const configEl = $("[data-cloud-config]");
    const owners = $("[data-cloud-owners]");
    const path = $("[data-cloud-path]");
    const enabled = $("[data-cloud-enabled]");
    const auto = $("[data-cloud-autopush]");
    if (configEl) configEl.value = cloud.config ? JSON.stringify(cloud.config, null, 2) : "";
    if (owners) owners.value = cloud.ownerEmails.join(", ");
    if (path) path.value = cloud.docPath;
    if (enabled) enabled.checked = Boolean(cloud.enabled);
    if (auto) auto.checked = cloud.autoPush !== false;
    setGateError("[data-cloud-error]", "");
    refreshCloudStatus();
  }

  function refreshCloudStatus() {
    const status = $("[data-cloud-status]");
    const cloud = readCloudSettings();
    if (status) {
      status.classList.remove("ok", "warn");
      if (!cloud.config) {
        status.textContent = "Not set up";
        status.classList.add("warn");
      } else if (state.cloudUser) {
        status.textContent = `Connected · ${state.cloudUser.email}`;
        status.classList.add("ok");
      } else {
        status.textContent = cloud.enabled ? "Configured · sign in" : "Configured · sync off";
      }
    }
    const connect = $("[data-cloud-google]");
    const signout = $("[data-cloud-signout]");
    const push = $("[data-cloud-push]");
    const pull = $("[data-cloud-pull]");
    if (connect) connect.disabled = !cloud.config;
    if (signout) signout.disabled = !state.cloudUser;
    if (push) push.disabled = !cloud.config || !state.cloudUser;
    if (pull) pull.disabled = !cloud.config;
  }

  async function saveCloudSettings(options) {
    const quiet = options && options.quiet;
    const configEl = $("[data-cloud-config]");
    const ownersEl = $("[data-cloud-owners]");
    const pathEl = $("[data-cloud-path]");
    const enabledEl = $("[data-cloud-enabled]");
    const autoEl = $("[data-cloud-autopush]");
    setGateError("[data-cloud-error]", "");

    let config = null;
    try {
      config = parseCloudConfig(configEl ? configEl.value : "");
    } catch (error) {
      setGateError("[data-cloud-error]", error.message);
      if (configEl) configEl.focus();
      return false;
    }
    const enabled = Boolean(enabledEl && enabledEl.checked);
    if (enabled && !config) {
      setGateError("[data-cloud-error]", "Paste the Firebase web config before enabling cloud sync.");
      if (configEl) configEl.focus();
      return false;
    }

    const ownerEmails = splitEmails(ownersEl ? ownersEl.value : "");
    if (ownerEmails.some((email) => !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email))) {
      setGateError("[data-cloud-error]", "One of the Gmail addresses looks incomplete.");
      if (ownersEl) ownersEl.focus();
      return false;
    }
    const previous = readCloudSettings();
    let ownerEmailHashes = previous.ownerEmailHashes.slice();
    if (ownerEmails.length) ownerEmailHashes = await hashEmails(ownerEmails);
    if (config && !ownerEmailHashes.length) {
      setGateError("[data-cloud-error]", "Add at least one owner Gmail address so Google login can be locked to you.");
      if (ownersEl) ownersEl.focus();
      return false;
    }

    const docPath = String((pathEl && pathEl.value) || CLOUD_DEFAULT.docPath).trim();
    if (!/^[A-Za-z0-9_-]+(\/[A-Za-z0-9_-]+)+$/.test(docPath)) {
      setGateError("[data-cloud-error]", "Firestore path should look like studios/pyaar-se-bunaa (two or more parts).");
      if (pathEl) pathEl.focus();
      return false;
    }

    const record = {
      ...previous,
      enabled,
      config,
      ownerEmails,
      ownerEmailHashes,
      docPath,
      autoPush: Boolean(autoEl && autoEl.checked),
      updatedAt: new Date().toISOString()
    };
    if (!setJSON(KEYS.cloud, record)) return false;

    state.site = {
      ...state.site,
      cloud: {
        enabled,
        config,
        docPath,
        ownerEmailHashes
      }
    };
    setJSON(KEYS.site, state.site);
    refreshCloudStatus();
    refreshGoogleGate();
    addLog("settings", config ? "Cloud settings saved" : "Cloud settings cleared");
    try {
      const mod = await initCloud();
      state.cloudUser = mod ? mod.currentUser() : null;
    } catch (error) {
      setGateError("[data-cloud-error]", cloudErrorMessage(error));
      if (!quiet) adminToast("Cloud settings saved, but Firebase could not start yet.");
      refreshCloudStatus();
      return true;
    }
    refreshCloudStatus();
    if (!quiet) adminToast(config ? "Cloud settings saved. Connect Google to sync." : "Cloud settings cleared.");
    return true;
  }

  async function connectGoogleFromPanel() {
    setGateError("[data-cloud-error]", "");
    try {
      const { user } = await googleOwnerUser();
      state.cloudUser = user;
      refreshCloudStatus();
      adminToast(`Google connected as ${user.email}.`);
    } catch (error) {
      if (error && error.notOwner) {
        setGateError("[data-cloud-error]", notOwnerMessage(error.email || "this account"));
      } else {
        setGateError("[data-cloud-error]", cloudErrorMessage(error));
      }
    }
  }

  async function signOutCloud() {
    try {
      const mod = await loadCloudModule();
      await mod.signOutGoogle();
      state.cloudUser = null;
      refreshCloudStatus();
      adminToast("Google signed out. PIN still works on this device.");
    } catch (error) {
      setGateError("[data-cloud-error]", cloudErrorMessage(error));
    }
  }

  function cloudSnapshot() {
    const site = deepMerge(clone(BASE_SITE), state.site);
    delete site.cloud;
    site.theme = deepMerge(clone(BASE_SITE.theme || {}), state.site.theme || {});
    site.content = deepMerge(clone(BASE_SITE.content || {}), state.site.content || {});
    site.customCss = state.site.customCss !== undefined ? state.site.customCss : BASE_SITE.customCss || "";
    return { products: clone(state.products), site };
  }

  async function cloudPush(options) {
    const silent = options && options.silent;
    if (state.cloudBusy) return false;
    const cloud = readCloudSettings();
    if (!cloud.config) {
      if (!silent) setGateError("[data-cloud-error]", "Add Firebase config first.");
      return false;
    }
    if (!state.cloudUser) {
      if (!silent) setGateError("[data-cloud-error]", "Connect Google before uploading.");
      return false;
    }
    state.cloudBusy = true;
    try {
      const mod = await initCloud();
      const user = mod.currentUser();
      if (!user) throw new Error("Google session expired. Connect Google again.");
      const hash = await mod.hashEmail(user.email);
      if (!cloud.ownerEmailHashes.includes(hash)) {
        await mod.signOutGoogle();
        state.cloudUser = null;
        refreshCloudStatus();
        throw new Error("This Google account is not on the owner list.");
      }
      await mod.saveStudio(cloud.config, cloud.docPath, cloudSnapshot());
      const latest = readCloudSettings();
      setJSON(KEYS.cloud, { ...latest, lastPushAt: Date.now(), lastPushBy: user.email });
      addLog("export", "Cloud catalogue uploaded");
      if (!silent) adminToast("Uploaded to Firebase. The storefront will read it on the next load.");
      return true;
    } catch (error) {
      if (!silent) setGateError("[data-cloud-error]", cloudErrorMessage(error));
      return false;
    } finally {
      state.cloudBusy = false;
    }
  }

  function maybeCloudPush() {
    const cloud = readCloudSettings();
    if (!cloud.enabled || cloud.autoPush === false || !state.cloudUser || state.cloudBusy) return;
    clearTimeout(state.cloudTimer);
    state.cloudTimer = setTimeout(() => {
      cloudPush({ silent: true }).then((ok) => {
        if (ok) adminToast("Cloud me bhi save ho gaya.");
      });
    }, 1200);
  }

  async function cloudPull() {
    const cloud = readCloudSettings();
    if (!cloud.config) {
      setGateError("[data-cloud-error]", "Add Firebase config first.");
      return;
    }
    const dirty = state.catalogDirty || state.settingsDirty || state.designDirty;
    const warning = dirty
      ? "Cloud se pull karne par is device ke unsaved changes replace ho jayenge. Continue?"
      : "Cloud catalogue aur design is device par copy karein?";
    if (!window.confirm(warning)) return;
    setGateError("[data-cloud-error]", "");
    state.cloudBusy = true;
    try {
      const mod = await initCloud();
      const data = await mod.fetchStudio(cloud.config, cloud.docPath);
      if (!data) {
        adminToast("Cloud me abhi kuch upload nahi hai.");
        return;
      }
      const products = (Array.isArray(data.products) ? data.products : [])
        .map((item) => normalizeProduct(item))
        .filter((item) => item.slug && item.name);
      state.products = products;
      state.site = deepMerge(clone(BASE_SITE), data.site || {});
      state.site.cloud = publicCloudSettings();
      delete state.site.cloud.ownerEmails;
      setJSON(KEYS.catalog, { version: 2, products: state.products });
      setJSON(KEYS.site, state.site);
      state.catalogDirty = false;
      state.settingsDirty = false;
      state.designDirty = false;
      renderAll();
      refreshSaveState();
      addLog("settings", "Cloud catalogue pulled to this device");
      adminToast(`Cloud se ${products.length} pieces is device par aa gaye.`);
    } catch (error) {
      setGateError("[data-cloud-error]", cloudErrorMessage(error));
    } finally {
      state.cloudBusy = false;
    }
  }

  /* ---------- Tabs ---------- */

  function showTab(name) {
    state.tab = name;
    const titles = {
      overview: "Overview",
      catalogue: "Catalogue",
      design: "Design & words",
      settings: "Store settings",
      backup: "Backup",
      security: "Security"
    };
    $$("[data-view]").forEach((view) => {
      view.hidden = view.dataset.view !== name;
    });
    $$("[data-tab]").forEach((button) => {
      const active = button.dataset.tab === name;
      button.classList.toggle("active", active);
      if (active) button.setAttribute("aria-current", "page");
      else button.removeAttribute("aria-current");
    });
    const title = $("[data-page-title]");
    if (title) title.textContent = titles[name] || "Studio";
    if (name === "overview") {
      renderStats();
      renderTasks();
      renderActivity();
    }
    if (name === "settings") {
      fillSettings();
      fillCloud();
      refreshCloudStatus();
    }
    if (name === "design") fillDesign();
  }

  /* ---------- Backup ---------- */

  function downloadBackup() {
    const data = {
      meta: {
        app: APP,
        version: 1,
        exportedAt: new Date().toISOString()
      },
      credential: getJSON(KEYS.cred, null),
      recovery: getJSON(KEYS.recovery, null),
      catalog: getJSON(KEYS.catalog, {}),
      site: getJSON(KEYS.site, {}),
      cloud: getJSON(KEYS.cloud, {}),
      tasks: getJSON(KEYS.tasks, {}),
      log: getJSON(KEYS.log, [])
    };
    downloadFile(
      `pyaar-se-bunaa-admin-${dateStamp()}.json`,
      JSON.stringify(data, null, 2),
      "application/json"
    );
    addLog("backup", "Backup downloaded");
    adminToast("Backup downloaded. Keep it private — it contains your PIN hash.");
  }

  async function restoreBackup(file) {
    if (!file) return;
    let data;
    try {
      data = JSON.parse(await file.text());
    } catch (error) {
      adminToast("That file is not valid JSON.");
      return;
    }
    if (!data || !data.meta || data.meta.app !== APP || !data.credential || !data.credential.hash) {
      adminToast("That is not a Pyaar Se Bunaa admin backup.");
      return;
    }
    const ok = window.confirm(
      "Restore this backup? It will replace the PIN, recovery code, drafts, checklist and activity in this browser."
    );
    if (!ok) return;

    setJSON(KEYS.cred, data.credential);
    if (data.recovery && data.recovery.hash) setJSON(KEYS.recovery, data.recovery);
    else localStorage.removeItem(KEYS.recovery);
    setJSON(KEYS.catalog, data.catalog && typeof data.catalog === "object" ? data.catalog : {});
    setJSON(KEYS.site, data.site && typeof data.site === "object" ? data.site : {});
    if (data.cloud && typeof data.cloud === "object") setJSON(KEYS.cloud, data.cloud);
    else localStorage.removeItem(KEYS.cloud);
    setJSON(KEYS.tasks, data.tasks && typeof data.tasks === "object" ? data.tasks : {});
    setJSON(KEYS.log, Array.isArray(data.log) ? data.log.slice(0, 40) : []);
    setJSON(KEYS.attempts, { count: 0, lockedUntil: 0 });
    addLog("restore", "Backup restored");
    clearSession();
    adminToast("Backup restored. Sign in with its PIN.");
    setTimeout(() => window.location.reload(), 700);
  }

  function wipePanel() {
    if (!window.confirm("Erase the admin PIN, recovery code, drafts, checklist and activity from this browser?")) return;
    if (!window.confirm("Last check: this cannot be undone. Exported files and the live site stay safe. Erase panel data?")) return;
    Object.values(KEYS).forEach((key) => {
      try {
        localStorage.removeItem(key);
      } catch (error) {
        // ignore
      }
    });
    clearSession();
    window.location.reload();
  }

  /* ---------- Security ---------- */

  async function changePin(event) {
    event.preventDefault();
    if (state.busy) return;
    const currentEl = $("#currentPin");
    const newEl = $("#newPin");
    const new2El = $("#newPin2");
    const submit = event.target.querySelector('button[type="submit"]');
    const current = String(currentEl.value || "").trim();
    const next = String(newEl.value || "").trim();
    const next2 = String(new2El.value || "").trim();
    setGateError("[data-pin-error]", "");

    if (next.length < 6) {
      setGateError("[data-pin-error]", "The new PIN needs at least 6 characters.");
      newEl.focus();
      return;
    }
    if (next !== next2) {
      setGateError("[data-pin-error]", "The two new PINs do not match.");
      new2El.focus();
      return;
    }

    const credential = getJSON(KEYS.cred, null);
    if (!credential) return;
    state.busy = true;
    if (submit) submit.disabled = true;
    try {
      const ok = await verifySecret(current, credential);
      if (!ok) {
        setGateError("[data-pin-error]", "The current PIN is not correct.");
        currentEl.focus();
        return;
      }
      const salt = randomB64(16);
      const hash = await derive(next, salt, PIN_ITER);
      const updated = { ...credential, salt, hash, iter: PIN_ITER, updatedAt: Date.now() };
      setJSON(KEYS.cred, updated);
      state.cred = updated;
      addLog("security", "Admin PIN changed");
      event.target.reset();
      adminToast("PIN updated on this device.");
    } catch (error) {
      setGateError("[data-pin-error]", "Could not update the PIN. Try again.");
    } finally {
      state.busy = false;
      if (submit) submit.disabled = false;
    }
  }

  async function regenerateRecovery(event) {
    event.preventDefault();
    if (state.busy) return;
    const pinEl = $("#regenPin");
    const submit = event.target.querySelector('button[type="submit"]');
    const pin = String(pinEl.value || "").trim();
    setGateError("[data-regen-error]", "");
    const credential = getJSON(KEYS.cred, null);
    if (!credential) return;

    state.busy = true;
    if (submit) submit.disabled = true;
    try {
      const ok = await verifySecret(pin, credential);
      if (!ok) {
        setGateError("[data-regen-error]", "That PIN is not correct.");
        pinEl.focus();
        return;
      }
      const code = makeRecoveryCode();
      await storeRecovery(code);
      state.newRecovery = code;
      const output = $("[data-regen-output]");
      const codeEl = $("[data-regen-code]");
      if (output) output.hidden = false;
      if (codeEl) codeEl.textContent = code;
      addLog("security", "Recovery code regenerated");
      event.target.reset();
      adminToast("New recovery code generated. Save it now.");
    } catch (error) {
      setGateError("[data-regen-error]", "Could not generate a code. Try again.");
    } finally {
      state.busy = false;
      if (submit) submit.disabled = false;
    }
  }

  /* ---------- Event wiring ---------- */

  function wireEvents() {
    const setupForm = $("[data-setup-form]");
    if (setupForm) setupForm.addEventListener("submit", handleSetup);

    const loginForm = $("[data-login-form]");
    if (loginForm) loginForm.addEventListener("submit", handleLogin);

    const recoverForm = $("[data-recover-form]");
    if (recoverForm) recoverForm.addEventListener("submit", handleRecover);

    // Clear the previous error as soon as the owner starts typing again.
    [
      ["#setupPin", "[data-setup-error]"],
      ["#setupPin2", "[data-setup-error]"],
      ["#loginPin", "[data-login-error]"],
      ["#recoverCode", "[data-recover-error]"],
      ["#recoverPin", "[data-recover-error]"],
      ["#recoverPin2", "[data-recover-error]"],
      ["#currentPin", "[data-pin-error]"],
      ["#newPin", "[data-pin-error]"],
      ["#newPin2", "[data-pin-error]"],
      ["#regenPin", "[data-regen-error]"]
    ].forEach(([inputSelector, errorSelector]) => {
      const input = $(inputSelector);
      if (input) input.addEventListener("input", () => setGateError(errorSelector, ""));
    });

    $$("[data-goto-recover]").forEach((button) => {
      button.addEventListener("click", () => {
        setGateError("[data-login-error]", "");
        showGate("recover");
      });
    });
    $$("[data-back-login]").forEach((button) => {
      button.addEventListener("click", () => showGate("login"));
    });

    const recoveryCopy = $("[data-recovery-copy-btn]");
    if (recoveryCopy) {
      recoveryCopy.addEventListener("click", async () => {
        const ok = await copyText(state.pendingRecovery || "");
        adminToast(ok ? "Recovery code copied. Save it somewhere safe." : "Copy failed. Write the code down.");
      });
    }
    const recoveryContinue = $("[data-recovery-continue]");
    if (recoveryContinue) {
      recoveryContinue.addEventListener("click", () => {
        startSession();
        openPanel();
      });
    }

    $$("[data-tab]").forEach((button) => {
      button.addEventListener("click", () => showTab(button.dataset.tab));
    });
    $$("[data-goto]").forEach((button) => {
      button.addEventListener("click", () => showTab(button.dataset.goto));
    });
    $$("[data-lock], [data-lock-signout]").forEach((button) => {
      button.addEventListener("click", () => lockPanel(false));
    });

    const catalogList = $("[data-catalog-list]");
    if (catalogList) {
      const markDirty = () => {
        state.catalogDirty = true;
        refreshSaveState();
      };
      catalogList.addEventListener("input", markDirty);
      catalogList.addEventListener("change", markDirty);
      catalogList.addEventListener("click", (event) => {
        const item = event.target.closest("[data-cat-item]");
        if (!item) return;
        const slug = item.dataset.slug;
        const product = productBySlug(slug);
        if (!product) return;

        if (event.target.closest("[data-cat-edit]")) {
          // Keep the quick fields and the full editor in sync without forcing
          // every other row to be valid first.
          const name = $("[data-cat-name]", item).value.trim();
          const priceRaw = $("[data-cat-price]", item).value.trim();
          const makeTime = $("[data-cat-time]", item).value.trim();
          const price = Number(priceRaw);
          if (name) product.name = name;
          if (priceRaw && Number.isFinite(price) && price >= 0) product.price = Math.round(price);
          if (makeTime) product.makeTime = makeTime;
          product.hidden = $("[data-cat-hidden]", item).checked;
          openProductDialog(slug);
          return;
        }
        if (event.target.closest("[data-cat-delete]")) {
          deleteProduct(slug);
          return;
        }
        if (event.target.closest("[data-cat-up]")) {
          moveProduct(slug, -1);
          return;
        }
        if (event.target.closest("[data-cat-down]")) {
          moveProduct(slug, 1);
        }
      });
    }
    const catalogSave = $("[data-catalog-save]");
    if (catalogSave) catalogSave.addEventListener("click", () => saveCatalog());
    const catalogDiscard = $("[data-catalog-discard]");
    if (catalogDiscard) catalogDiscard.addEventListener("click", discardCatalog);
    $$("[data-cat-add]").forEach((button) => button.addEventListener("click", () => openProductDialog(null)));
    $$("[data-catalog-reset-all]").forEach((button) => button.addEventListener("click", resetCatalog));
    $$("[data-export-products]").forEach((button) => button.addEventListener("click", exportProducts));

    const productForm = $("[data-product-form]");
    if (productForm) productForm.addEventListener("submit", saveProductFromDialog);
    $$("[data-product-cancel]").forEach((button) => button.addEventListener("click", closeProductDialog));
    const productDialog = $("[data-product-dialog]");
    if (productDialog) {
      productDialog.addEventListener("close", () => {
        state.editingSlug = null;
        setGateError("[data-product-error]", "");
      });
      productDialog.addEventListener("click", (event) => {
        // Clicking the dimmed backdrop closes the dialog.
        if (event.target !== productDialog) return;
        const box = productDialog.getBoundingClientRect();
        const outside =
          event.clientX < box.left ||
          event.clientX > box.right ||
          event.clientY < box.top ||
          event.clientY > box.bottom;
        if (outside) closeProductDialog();
      });
    }
    const imageField = $('[data-pf="image"]');
    if (imageField) {
      imageField.addEventListener("input", updatePhotoPreview);
      const preview = $("[data-pf-preview]");
      if (preview) preview.addEventListener("error", () => {
        const note = $("[data-pf-preview-note]");
        if (note) note.textContent = "That image could not load. Check the path or URL.";
      });
    }

    const settingsForm = $("[data-settings-form]");
    if (settingsForm) {
      settingsForm.addEventListener("input", () => {
        state.settingsDirty = true;
        refreshSaveState();
      });
      settingsForm.addEventListener("submit", (event) => {
        event.preventDefault();
        saveSettings();
      });
      settingsForm.addEventListener(
        "blur",
        (event) => {
          if (event.target.matches('[data-setting="phone"]')) {
            const display = $('[data-setting="phoneDisplay"]');
            if (display && !display.value.trim()) {
              const pretty = prettyPhone(event.target.value);
              if (pretty) {
                display.value = pretty;
                state.settingsDirty = true;
                refreshSaveState();
              }
            }
          }
        },
        true
      );
    }
    const settingsDiscard = $("[data-settings-discard]");
    if (settingsDiscard) settingsDiscard.addEventListener("click", discardSettings);
    $$("[data-export-config]").forEach((button) => button.addEventListener("click", exportConfig));

    const googleLogin = $("[data-google-login]");
    if (googleLogin) googleLogin.addEventListener("click", handleGoogleLogin);

    const designView = $('[data-view="design"]');
    if (designView) {
      const markDesign = (event) => {
        const target = event.target;
        if (
          target.matches("[data-theme]") ||
          target.matches("[data-theme-range]") ||
          target.matches("[data-content]") ||
          target.matches("[data-custom-css]")
        ) {
          if (target.matches("[data-theme]") && target.type === "color") {
            const code = $(`[data-theme-hex="${target.dataset.theme}"]`);
            if (code) code.textContent = target.value;
          }
          if (target.matches("[data-theme-range]")) {
            const output = $(`[data-range-out="${target.dataset.themeRange}"]`);
            if (output) output.textContent = `${target.value}px`;
          }
          state.designDirty = true;
          refreshSaveState();
          const theme = currentThemeFromInputs();
          updatePresetState(theme);
          updateDesignContrast(theme);
        }
      };
      designView.addEventListener("input", markDesign);
      designView.addEventListener("change", markDesign);
      designView.addEventListener("click", (event) => {
        const preset = event.target.closest("[data-preset]");
        if (preset) {
          applyPreset(preset.dataset.preset);
          return;
        }
        if (event.target.closest("[data-design-save]")) {
          saveDesign();
          return;
        }
        if (event.target.closest("[data-design-discard]")) {
          discardDesign();
          return;
        }
        if (event.target.closest("[data-design-preview]")) {
          previewDesign();
          return;
        }
        if (event.target.closest("[data-design-reset]")) {
          resetDesign();
        }
      });
    }

    const cloudSave = $("[data-cloud-save]");
    if (cloudSave) {
      cloudSave.addEventListener("click", async () => {
        const ok = await saveCloudSettings();
        if (ok) {
          state.cloudUser = state.cloudModule ? state.cloudModule.currentUser() : null;
          refreshCloudStatus();
        }
      });
    }
    const cloudGoogle = $("[data-cloud-google]");
    if (cloudGoogle) cloudGoogle.addEventListener("click", connectGoogleFromPanel);
    const cloudSignout = $("[data-cloud-signout]");
    if (cloudSignout) cloudSignout.addEventListener("click", signOutCloud);
    const cloudPushBtn = $("[data-cloud-push]");
    if (cloudPushBtn) {
      cloudPushBtn.addEventListener("click", async () => {
        if (cloudPushBtn.disabled) return;
        setGateError("[data-cloud-error]", "");
        if (!saveCatalog({ quiet: true })) return;
        if (!saveSettings({ quiet: true })) return;
        if (!saveDesign({ quiet: true })) return;
        await cloudPush();
      });
    }
    const cloudPullBtn = $("[data-cloud-pull]");
    if (cloudPullBtn) cloudPullBtn.addEventListener("click", cloudPull);
    const cloudCard = $("[data-cloud-card]");
    if (cloudCard) {
      cloudCard.addEventListener("input", () => setGateError("[data-cloud-error]", ""));
    }

    const taskInputs = $$("[data-task]");
    taskInputs.forEach((input) => {
      input.addEventListener("change", () => {
        const tasks = getJSON(KEYS.tasks, {}) || {};
        tasks[input.dataset.task] = input.checked;
        setJSON(KEYS.tasks, tasks);
        renderTasks();
      });
    });

    const backupButton = $("[data-backup-download]");
    if (backupButton) backupButton.addEventListener("click", downloadBackup);
    const backupFile = $("[data-backup-file]");
    if (backupFile) {
      backupFile.addEventListener("change", () => {
        const file = backupFile.files && backupFile.files[0];
        restoreBackup(file).finally(() => {
          backupFile.value = "";
        });
      });
    }
    const wipeButton = $("[data-wipe]");
    if (wipeButton) wipeButton.addEventListener("click", wipePanel);

    const pinForm = $("[data-pin-form]");
    if (pinForm) pinForm.addEventListener("submit", changePin);
    const regenForm = $("[data-regen-form]");
    if (regenForm) regenForm.addEventListener("submit", regenerateRecovery);
    const regenCopy = $("[data-regen-copy]");
    if (regenCopy) {
      regenCopy.addEventListener("click", async () => {
        const ok = await copyText(state.newRecovery || "");
        adminToast(ok ? "Recovery code copied." : "Copy failed. Write the code down.");
      });
    }

    ["pointerdown", "keydown", "touchstart"].forEach((eventName) => {
      document.addEventListener(eventName, touchSession, { passive: true });
    });
    document.addEventListener("visibilitychange", () => {
      if (document.visibilityState === "visible" && !$("[data-shell]").hidden && !hasSession()) {
        lockPanel(true);
      }
    });

    window.addEventListener("beforeunload", (event) => {
      if (state.catalogDirty || state.settingsDirty || state.designDirty) {
        event.preventDefault();
        event.returnValue = "";
      }
    });

    document.addEventListener("keydown", (event) => {
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "s") {
        if ($("[data-shell]").hidden) return;
        event.preventDefault();
        if (state.tab === "catalogue") saveCatalog();
        else if (state.tab === "design") saveDesign();
        else if (state.tab === "settings") saveSettings();
      }
    });
  }

  document.addEventListener("DOMContentLoaded", () => {
    wireEvents();
    boot();
  });
})();
