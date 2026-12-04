/* Pyaar Se Bunaa — optional Firebase bridge.
   Loaded only when the owner enables cloud sync in Studio -> Settings -> Cloud.
   The Firebase web config is public by design; writes are protected by
   Firestore security rules, not by hiding this file. */

const SDK = "https://www.gstatic.com/firebasejs/10.12.5";
let ctx = null;
let key = "";
let counter = 0;

function cleanConfig(config) {
  if (!config || typeof config !== "object") return null;
  const out = {
    apiKey: String(config.apiKey || "").trim(),
    authDomain: String(config.authDomain || "").trim(),
    projectId: String(config.projectId || "").trim(),
    appId: String(config.appId || "").trim(),
    storageBucket: String(config.storageBucket || "").trim(),
    messagingSenderId: String(config.messagingSenderId || "").trim()
  };
  if (!out.apiKey || !out.authDomain || !out.projectId) {
    throw new Error("Firebase config needs apiKey, authDomain and projectId.");
  }
  return out;
}

function configKey(config) {
  return [config.apiKey, config.authDomain, config.projectId, config.appId].join("|");
}

export async function init(config) {
  const clean = cleanConfig(config);
  const nextKey = configKey(clean);
  if (ctx && key === nextKey) return ctx;

  const [appMod, authMod, dbMod] = await Promise.all([
    import(`${SDK}/firebase-app.js`),
    import(`${SDK}/firebase-auth.js`),
    import(`${SDK}/firebase-firestore.js`)
  ]);

  counter += 1;
  const app = appMod.initializeApp(clean, `psb-cloud-${counter}`);
  const auth = authMod.getAuth(app);
  try {
    await authMod.setPersistence(auth, authMod.browserLocalPersistence);
  } catch (error) {
    // Persistence is best-effort; sign-in still works for this tab.
  }
  try {
    // Complete a redirect sign-in if the browser used one, then wait for the
    // restored auth state so currentUser() is accurate on the first read.
    await authMod.getRedirectResult(auth);
    if (typeof authMod.authStateReady === "function") await authMod.authStateReady(auth);
  } catch (error) {
    // A blocked redirect must not stop the panel from opening.
  }
  const db = dbMod.getFirestore(app);
  ctx = { app, auth, db, authMod, dbMod };
  key = nextKey;
  return ctx;
}

export function currentUser() {
  return ctx && ctx.auth ? ctx.auth.currentUser : null;
}

export function onAuthChange(callback) {
  if (!ctx || !ctx.auth) return () => {};
  return ctx.authMod.onAuthStateChanged(ctx.auth, callback);
}

export async function signInWithGoogle(config) {
  const local = await init(config);
  const provider = new local.authMod.GoogleAuthProvider();
  provider.setCustomParameters({ prompt: "select_account" });
  const result = await local.authMod.signInWithPopup(local.auth, provider);
  return result.user;
}

export async function signOutGoogle() {
  if (ctx && ctx.auth) await ctx.authMod.signOut(ctx.auth);
}

export async function hashEmail(email) {
  const text = String(email || "").trim().toLowerCase();
  if (!text) return "";
  const bytes = new TextEncoder().encode(text);
  const digest = await crypto.subtle.digest("SHA-256", bytes);
  return Array.from(new Uint8Array(digest))
    .map((byte) => byte.toString(16).padStart(2, "0"))
    .join("");
}

export async function fetchStudio(config, docPath) {
  const local = await init(config);
  const path = String(docPath || "studios/pyaar-se-bunaa").trim();
  const ref = local.dbMod.doc(local.db, path);
  const snapshot = await local.dbMod.getDoc(ref);
  if (!snapshot.exists()) return null;
  const data = snapshot.data() || {};
  return {
    products: Array.isArray(data.products) ? data.products : [],
    site: data.site && typeof data.site === "object" ? data.site : {},
    updatedAt: data.updatedAt && data.updatedAt.toMillis ? data.updatedAt.toMillis() : null,
    updatedBy: data.updatedBy || ""
  };
}

export async function saveStudio(config, docPath, payload) {
  const local = await init(config);
  const path = String(docPath || "studios/pyaar-se-bunaa").trim();
  const ref = local.dbMod.doc(local.db, path);
  const data = JSON.parse(JSON.stringify(payload || {}));
  data.updatedAt = local.dbMod.serverTimestamp();
  data.updatedBy = (local.auth.currentUser && local.auth.currentUser.email) || "";
  await local.dbMod.setDoc(ref, data, { merge: false });
  return true;
}
