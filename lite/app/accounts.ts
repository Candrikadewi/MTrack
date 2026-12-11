// Login for CAMP Lite: Noreg + password, accounts made by a superadmin.
//
// There is no server, so the account list lives in the shared folder
// (CAMP-Lite-data/users.json) and is protected with signatures instead:
//
//   * users.json is signed with the folder's "registry key". Only
//     superadmins hold that key (wrapped with their own password), so only
//     they can add people or change roles. A hand-edited users.json fails
//     its signature and nobody can log in until it is restored.
//   * Every person has a signing key of their own, wrapped with their
//     password. Their events file (all their input) is signed with it, so a
//     file written by someone else, or edited by hand, is ignored.
//   * Passwords are stored only as PBKDF2 hashes.
//
// The browser remembers the registry key it first saw for a folder, so
// replacing users.json with a brand new one is noticed too.
import type { Role } from "@/lib/roles";
import { DATA_DIR, type Backend } from "./folder";

export const USERS_FILE = `${DATA_DIR}/users.json`;
const ITERATIONS = 250_000;
const SESSION_HOURS = 12;

export interface Wrapped {
  iv: string;
  data: string;
}

/** A password: the hash that checks it, and the person's signing key
 * encrypted with it. */
export interface Cred {
  salt: string;
  iter: number;
  hash: string;
  key: Wrapped;
}

export interface Account {
  noreg: string;
  name: string;
  role: Role;
  superadmin: boolean;
  active: boolean;
  /** Every role this person has held: their past input stays valid. */
  roles: Role[];
  /** Bumped by every reset: a password the person set themselves for an
   * older version stops working, and open sessions end. */
  pwv: number;
  cred: Cred;
  /** Public signing keys (JWK), newest last. */
  keys: JsonWebKey[];
  /** Superadmins: the registry key, encrypted with their password. */
  adminKey?: Wrapped;
  created: string;
  createdBy: string;
}

export interface Registry {
  folderId: string;
  created: string;
  updated: string;
  updatedBy: string;
  registryKey: JsonWebKey;
  accounts: Account[];
}

interface SignedFile {
  app: string;
  version: number;
  body: string;
  sig: string;
}

/** A password the person changed themselves (kept in their own, signed,
 * events file). */
export interface SelfCred {
  pwv: number;
  cred: Cred;
}

export interface Session {
  folderId: string;
  noreg: string;
  pwv: number;
  signKey: CryptoKey;
  /** Superadmins only. */
  registryKey?: CryptoKey;
  expires: number;
}

// ---------------------------------------------------------------------------
// Encoding
// ---------------------------------------------------------------------------

const enc = new TextEncoder();

function b64(bytes: ArrayBuffer | Uint8Array): string {
  const u = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
  let s = "";
  for (let i = 0; i < u.length; i++) s += String.fromCharCode(u[i]);
  return btoa(s);
}

function unb64(s: string): Uint8Array<ArrayBuffer> {
  const bin = atob(s);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

function random(n: number): Uint8Array<ArrayBuffer> {
  return crypto.getRandomValues(new Uint8Array(n));
}

export async function sha256(data: Blob | string): Promise<string> {
  const buf = typeof data === "string" ? enc.encode(data) : await data.arrayBuffer();
  return b64(await crypto.subtle.digest("SHA-256", buf));
}

function equal(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let d = 0;
  for (let i = 0; i < a.length; i++) d |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return d === 0;
}

export function normNoreg(s: string): string {
  return s.trim().toUpperCase();
}

// ---------------------------------------------------------------------------
// Keys
// ---------------------------------------------------------------------------

const EC = { name: "ECDSA", namedCurve: "P-256" } as const;
const SIG = { name: "ECDSA", hash: "SHA-256" } as const;

async function newKeyPair(): Promise<CryptoKeyPair> {
  return crypto.subtle.generateKey(EC, true, ["sign", "verify"]);
}

async function publicJwk(key: CryptoKey): Promise<JsonWebKey> {
  const { kty, crv, x, y } = await crypto.subtle.exportKey("jwk", key);
  return { kty, crv, x, y };
}

async function verifyKey(jwk: JsonWebKey): Promise<CryptoKey> {
  return crypto.subtle.importKey("jwk", jwk, EC, false, ["verify"]);
}

export async function sign(key: CryptoKey, text: string): Promise<string> {
  return b64(await crypto.subtle.sign(SIG, key, enc.encode(text)));
}

export async function verify(jwk: JsonWebKey, text: string, sig: string): Promise<boolean> {
  try {
    return await crypto.subtle.verify(SIG, await verifyKey(jwk), unb64(sig), enc.encode(text));
  } catch {
    return false;
  }
}

/** Short code to compare by eye ("Kode folder"). */
export async function fingerprint(jwk: JsonWebKey): Promise<string> {
  const h = await crypto.subtle.digest("SHA-256", enc.encode(`${jwk.x}.${jwk.y}`));
  const hex = [...new Uint8Array(h).slice(0, 4)].map((b) => b.toString(16).padStart(2, "0")).join("");
  return `${hex.slice(0, 4)}-${hex.slice(4)}`.toUpperCase();
}

/** PBKDF2 → 32 bytes to check the password + an AES key to unwrap keys. */
async function derive(password: string, salt: string, iter: number): Promise<{ hash: string; aes: CryptoKey }> {
  const base = await crypto.subtle.importKey("raw", enc.encode(password), "PBKDF2", false, ["deriveBits"]);
  const bits = new Uint8Array(
    await crypto.subtle.deriveBits({ name: "PBKDF2", hash: "SHA-256", salt: unb64(salt), iterations: iter }, base, 512)
  );
  const aes = await crypto.subtle.importKey("raw", bits.slice(32), "AES-GCM", false, ["encrypt", "decrypt"]);
  return { hash: b64(bits.slice(0, 32)), aes };
}

async function wrap(aes: CryptoKey, key: CryptoKey): Promise<Wrapped> {
  const iv = random(12);
  const pkcs8 = await crypto.subtle.exportKey("pkcs8", key);
  return { iv: b64(iv), data: b64(await crypto.subtle.encrypt({ name: "AES-GCM", iv }, aes, pkcs8)) };
}

async function unwrap(aes: CryptoKey, w: Wrapped, extractable: boolean): Promise<CryptoKey> {
  const pkcs8 = await crypto.subtle.decrypt({ name: "AES-GCM", iv: unb64(w.iv) }, aes, unb64(w.data));
  return crypto.subtle.importKey("pkcs8", pkcs8, EC, extractable, ["sign"]);
}

/** A new password for a signing key. */
async function makeCred(password: string, key: CryptoKey, iter = ITERATIONS): Promise<{ cred: Cred; aes: CryptoKey }> {
  const salt = b64(random(16));
  const { hash, aes } = await derive(password, salt, iter);
  return { cred: { salt, iter, hash, key: await wrap(aes, key) }, aes };
}

export function passwordProblem(pw: string): string | null {
  if (pw.length < 8) return "Password minimal 8 karakter.";
  if (!/[A-Za-z]/.test(pw) || !/[0-9]/.test(pw)) return "Password harus berisi huruf dan angka.";
  return null;
}

// ---------------------------------------------------------------------------
// users.json
// ---------------------------------------------------------------------------

export type RegistryState =
  /** `signed`: the folder has input from a set-up folder, so users.json was
   * lost (restore it, don't start over). `legacy`: only old, unsigned input. */
  | { kind: "missing"; signed: boolean; legacy: number }
  | { kind: "ok"; registry: Registry; code: string }
  | { kind: "bad"; message: string };

let current: Registry | null = null;

export function registry(): Registry | null {
  return current;
}

export function account(noreg: string): Account | undefined {
  return current?.accounts.find((a) => a.noreg === noreg);
}

const PIN_KEY = "camp-lite-folder-keys";

function pins(): Record<string, string> {
  try {
    return JSON.parse(localStorage.getItem(PIN_KEY) || "{}") as Record<string, string>;
  } catch {
    return {};
  }
}

function pin(folderId: string, code: string): void {
  try {
    localStorage.setItem(PIN_KEY, JSON.stringify({ ...pins(), [folderId]: code }));
  } catch {
    // private mode
  }
}

export async function readRegistry(b: Backend, remember = true): Promise<RegistryState> {
  const blob = await b.read(USERS_FILE);
  if (!blob) {
    let signed = false;
    let legacy = 0;
    for (const f of await b.list(`${DATA_DIR}/events`)) {
      try {
        const v = (JSON.parse(await ((await b.read(f.path)) ?? new Blob(["{}"])).text()) as { version?: number }).version;
        if (v === 4) signed = true;
        else legacy++;
      } catch {
        signed = true; // can't tell: be safe
      }
    }
    return { kind: "missing", signed, legacy };
  }
  let file: SignedFile;
  let reg: Registry;
  try {
    file = JSON.parse(await blob.text()) as SignedFile;
    reg = JSON.parse(file.body) as Registry;
  } catch {
    return { kind: "bad", message: "users.json tidak terbaca (mungkin OneDrive masih sync). Coba lagi sebentar lagi." };
  }
  if (file.app !== "camp-lite-users" || !reg.registryKey || !(await verify(reg.registryKey, file.body, file.sig))) {
    return {
      kind: "bad",
      message:
        "users.json sudah diubah di luar CAMP Lite (tanda tangan tidak cocok). Pulihkan versi sebelumnya lewat Version history di OneDrive/SharePoint.",
    };
  }
  const code = await fingerprint(reg.registryKey);
  const pinned = pins()[reg.folderId];
  if (pinned && pinned !== code) {
    return {
      kind: "bad",
      message: `Daftar pengguna di folder ini diganti (kode folder ${code}, sebelumnya ${pinned}). Pulihkan users.json lewat Version history, atau hubungi superadmin.`,
    };
  }
  if (remember) pin(reg.folderId, code);
  current = reg;
  return { kind: "ok", registry: reg, code };
}

async function writeRegistry(b: Backend, reg: Registry, key: CryptoKey): Promise<void> {
  const body = JSON.stringify(reg);
  const file: SignedFile = { app: "camp-lite-users", version: 1, body, sig: await sign(key, body) };
  await b.write(USERS_FILE, new Blob([JSON.stringify(file, null, 1)], { type: "application/json" }));
  current = reg;
}

// ---------------------------------------------------------------------------
// Signing in
// ---------------------------------------------------------------------------

export class LoginError extends Error {}

/** The password that counts for an account: a self-set one (from the
 * person's own signed file) when it is for the current reset version. */
function effectiveCred(a: Account, self: SelfCred | null): Cred {
  return self && self.pwv === a.pwv ? self.cred : a.cred;
}

export async function login(
  noreg: string,
  password: string,
  self: (noreg: string) => Promise<SelfCred | null>
): Promise<Session> {
  const reg = current;
  if (!reg) throw new LoginError("Folder belum dibuka.");
  const a = account(normNoreg(noreg));
  if (!a) throw new LoginError("Noreg atau password salah.");
  const cred = effectiveCred(a, await self(a.noreg));
  const { hash, aes } = await derive(password, cred.salt, cred.iter);
  if (!equal(hash, cred.hash)) throw new LoginError("Noreg atau password salah.");
  if (!a.active) throw new LoginError("Akun ini dinonaktifkan. Hubungi superadmin.");
  const signKey = await unwrap(aes, cred.key, false);
  let registryKey: CryptoKey | undefined;
  if (a.superadmin && a.adminKey) registryKey = await unwrap(aes, a.adminKey, false);
  return {
    folderId: reg.folderId,
    noreg: a.noreg,
    pwv: a.pwv,
    signKey,
    registryKey,
    expires: Date.now() + SESSION_HOURS * 3600_000,
  };
}

/** Is a remembered session still good against the current users.json? */
export function sessionValid(s: Session | null): s is Session {
  if (!s || !current || s.folderId !== current.folderId || s.expires < Date.now()) return false;
  const a = account(s.noreg);
  return Boolean(a && a.active && a.pwv === s.pwv && (!a.superadmin || s.registryKey));
}

// ---------------------------------------------------------------------------
// Setting up a folder, managing accounts
// ---------------------------------------------------------------------------

export interface NewAccount {
  noreg: string;
  name: string;
  role: Role;
  superadmin: boolean;
  password: string;
}

/** First run on an empty folder: the registry key and the first superadmin. */
export async function createRegistry(b: Backend, first: NewAccount, iter = ITERATIONS): Promise<Registry> {
  const regPair = await newKeyPair();
  const now = new Date().toISOString();
  const noreg = normNoreg(first.noreg);
  const reg: Registry = {
    folderId: crypto.randomUUID(),
    created: now,
    updated: now,
    updatedBy: noreg,
    registryKey: await publicJwk(regPair.publicKey),
    accounts: [],
  };
  current = reg;
  reg.accounts.push(await buildAccount({ ...first, noreg, superadmin: true, role: "admin" }, noreg, regPair.privateKey, iter));
  await writeRegistry(b, reg, regPair.privateKey);
  pin(reg.folderId, await fingerprint(reg.registryKey));
  return reg;
}

async function buildAccount(n: NewAccount, by: string, registryPrivate: CryptoKey | null, iter: number): Promise<Account> {
  const pair = await newKeyPair();
  const { cred, aes } = await makeCred(n.password, pair.privateKey, iter);
  return {
    noreg: normNoreg(n.noreg),
    name: n.name.trim(),
    role: n.role,
    superadmin: n.superadmin,
    active: true,
    roles: [n.role],
    pwv: 1,
    cred,
    keys: [await publicJwk(pair.publicKey)],
    adminKey: n.superadmin && registryPrivate ? await wrap(aes, registryPrivate) : undefined,
    created: new Date().toISOString(),
    createdBy: by,
  };
}

/** Superadmin operations that hand out the registry key (making someone a
 * superadmin, resetting a superadmin's password) need it in a form that can
 * be re-encrypted, so they ask for the superadmin's own password again. */
async function exportableRegistryKey(me: Account, myPassword: string, self: SelfCred | null): Promise<CryptoKey> {
  const cred = effectiveCred(me, self);
  const { hash, aes } = await derive(myPassword, cred.salt, cred.iter);
  if (!equal(hash, cred.hash) || !me.adminKey) throw new LoginError("Password Anda salah.");
  return unwrap(aes, me.adminKey, true);
}

export interface AccountChange {
  name?: string;
  role?: Role;
  superadmin?: boolean;
  active?: boolean;
  /** Reset to this password. */
  password?: string;
}

async function freshRegistry(b: Backend): Promise<Registry> {
  const r = await readRegistry(b, b.kind !== "memory");
  if (r.kind !== "ok") throw new Error(r.kind === "bad" ? r.message : "users.json tidak ditemukan");
  return r.registry;
}

function requireSuper(s: Session, reg: Registry): Account {
  const me = reg.accounts.find((a) => a.noreg === s.noreg);
  if (!me || !me.active || !me.superadmin || !s.registryKey) throw new Error("Hanya superadmin yang bisa mengelola pengguna.");
  return me;
}

export function needsMyPassword(change: AccountChange & { superadmin?: boolean }, target: Account | null): boolean {
  const willBeSuper = change.superadmin ?? target?.superadmin ?? false;
  return willBeSuper && (!target || !target.superadmin || Boolean(change.password));
}

export async function addAccount(
  b: Backend,
  s: Session,
  n: NewAccount,
  myPassword: string,
  mySelf: SelfCred | null
): Promise<void> {
  const reg = await freshRegistry(b);
  const me = requireSuper(s, reg);
  const noreg = normNoreg(n.noreg);
  if (!noreg) throw new Error("Noreg wajib diisi.");
  if (reg.accounts.some((a) => a.noreg === noreg)) throw new Error(`Noreg ${noreg} sudah terdaftar.`);
  const regKey = n.superadmin ? await exportableRegistryKey(me, myPassword, mySelf) : null;
  const acc = await buildAccount({ ...n, noreg, role: n.superadmin ? "admin" : n.role }, s.noreg, regKey, ITERATIONS);
  const next = { ...reg, updated: new Date().toISOString(), updatedBy: s.noreg, accounts: [...reg.accounts, acc] };
  await writeRegistry(b, next, s.registryKey!);
}

export async function changeAccount(
  b: Backend,
  s: Session,
  noreg: string,
  change: AccountChange,
  myPassword: string,
  mySelf: SelfCred | null
): Promise<void> {
  const reg = await freshRegistry(b);
  const me = requireSuper(s, reg);
  const target = reg.accounts.find((a) => a.noreg === noreg);
  if (!target) throw new Error(`Noreg ${noreg} tidak ditemukan.`);
  const superCount = reg.accounts.filter((a) => a.superadmin && a.active).length;
  const losesSuper = target.superadmin && (change.superadmin === false || change.active === false);
  if (losesSuper && superCount <= 1) throw new Error("Harus ada minimal satu superadmin aktif.");

  const next: Account = { ...target };
  if (change.name !== undefined) next.name = change.name.trim();
  if (change.superadmin !== undefined) next.superadmin = change.superadmin;
  if (change.role !== undefined) next.role = next.superadmin ? "admin" : change.role;
  if (next.superadmin) next.role = "admin";
  if (!next.roles.includes(next.role)) next.roles = [...next.roles, next.role];
  if (change.active !== undefined) next.active = change.active;

  if (change.password) {
    // A reset gives a new signing key; the old public keys stay so the
    // person's earlier input still verifies.
    const pair = await newKeyPair();
    const { cred, aes } = await makeCred(change.password, pair.privateKey);
    next.cred = cred;
    next.keys = [...next.keys, await publicJwk(pair.publicKey)];
    next.pwv = target.pwv + 1;
    next.adminKey = next.superadmin ? await wrap(aes, await exportableRegistryKey(me, myPassword, mySelf)) : undefined;
  } else if (next.superadmin && !target.superadmin) {
    throw new Error("Untuk menjadikan superadmin, set juga password baru untuk akun ini.");
  } else if (!next.superadmin) {
    next.adminKey = undefined;
  }
  const next2 = {
    ...reg,
    updated: new Date().toISOString(),
    updatedBy: s.noreg,
    accounts: reg.accounts.map((a) => (a.noreg === noreg ? next : a)),
  };
  await writeRegistry(b, next2, s.registryKey!);
}

/** A person changes their own password. Superadmins rewrite users.json;
 * everyone else gets a SelfCred to put in their own signed events file. */
export async function changeOwnPassword(
  b: Backend | null,
  s: Session,
  oldPassword: string,
  newPassword: string,
  self: SelfCred | null
): Promise<{ selfCred: SelfCred | null; session: Session }> {
  const reg = b ? await freshRegistry(b) : current!;
  const me = reg.accounts.find((a) => a.noreg === s.noreg);
  if (!me) throw new Error("Akun tidak ditemukan.");
  const cred = effectiveCred(me, self);
  const { hash, aes } = await derive(oldPassword, cred.salt, cred.iter);
  if (!equal(hash, cred.hash)) throw new LoginError("Password lama salah.");
  const signKey = await unwrap(aes, cred.key, true);
  const made = await makeCred(newPassword, signKey);
  if (me.superadmin && me.adminKey && b) {
    const regKey = await unwrap(aes, me.adminKey, true);
    const updated: Account = { ...me, cred: made.cred, adminKey: await wrap(made.aes, regKey) };
    await writeRegistry(
      b,
      {
        ...reg,
        updated: new Date().toISOString(),
        updatedBy: s.noreg,
        accounts: reg.accounts.map((a) => (a === me ? updated : a)),
      },
      s.registryKey!
    );
    return { selfCred: null, session: s };
  }
  return { selfCred: { pwv: me.pwv, cred: made.cred }, session: s };
}

/** Is this signed events file really from `noreg`? */
export async function verifyOwner(noreg: string, body: string, sig: string): Promise<Account | null> {
  const a = account(noreg);
  if (!a) return null;
  for (const k of [...a.keys].reverse()) if (await verify(k, body, sig)) return a;
  return null;
}

// ---------------------------------------------------------------------------
// The session is remembered in IndexedDB (its keys cannot be read back out).
// ---------------------------------------------------------------------------

function idb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open("camp-lite", 3);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains("kv")) db.createObjectStore("kv");
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

export async function rememberSession(s: Session | null): Promise<void> {
  try {
    const db = await idb();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction("kv", "readwrite");
      if (s) tx.objectStore("kv").put(s, "session");
      else tx.objectStore("kv").delete("session");
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
  } catch {
    // private mode etc.
  }
}

export async function rememberedSession(): Promise<Session | null> {
  try {
    const db = await idb();
    return await new Promise((resolve) => {
      const req = db.transaction("kv").objectStore("kv").get("session");
      req.onsuccess = () => resolve((req.result as Session) ?? null);
      req.onerror = () => resolve(null);
    });
  } catch {
    return null;
  }
}

// ---------------------------------------------------------------------------
// Sample data: a throwaway folder with demo accounts
// ---------------------------------------------------------------------------

export const SAMPLE_PASSWORD = "contoh123";
export const SAMPLE_ACCOUNTS: Omit<NewAccount, "password">[] = [
  { noreg: "SA001", name: "Superadmin Contoh", role: "admin", superadmin: true },
  { noreg: "PAD001", name: "Admin PAD Contoh", role: "admin", superadmin: false },
  { noreg: "HR001", name: "HR Contoh", role: "hr", superadmin: false },
  { noreg: "SHOP01", name: "Shop Contoh", role: "shop", superadmin: false },
  { noreg: "GUEST1", name: "Guest Contoh", role: "guest", superadmin: false },
];
export const SAMPLE_SEEDER = "SEED";

/** Registry for the sample folder (cheap key stretching: nothing is saved).
 * Returns the seeder's session, used to write the sample input. */
export async function createSampleRegistry(b: Backend): Promise<Session> {
  const iter = 1000;
  const regPair = await newKeyPair();
  const now = new Date().toISOString();
  const reg: Registry = {
    folderId: crypto.randomUUID(),
    created: now,
    updated: now,
    updatedBy: "SA001",
    registryKey: await publicJwk(regPair.publicKey),
    accounts: [],
  };
  for (const n of SAMPLE_ACCOUNTS) {
    reg.accounts.push(
      await buildAccount({ ...n, password: SAMPLE_PASSWORD }, "SA001", n.superadmin ? regPair.privateKey : null, iter)
    );
  }
  const seedPair = await newKeyPair();
  const seedCred = await makeCred(crypto.randomUUID(), seedPair.privateKey, iter);
  reg.accounts.push({
    noreg: SAMPLE_SEEDER,
    name: "Data contoh",
    role: "admin",
    superadmin: false,
    active: false,
    roles: ["admin"],
    pwv: 1,
    cred: seedCred.cred,
    keys: [await publicJwk(seedPair.publicKey)],
    created: now,
    createdBy: "SA001",
  });
  await writeRegistry(b, reg, regPair.privateKey);
  return { folderId: reg.folderId, noreg: SAMPLE_SEEDER, pwv: 1, signKey: seedPair.privateKey, expires: Date.now() + 3600_000 };
}
