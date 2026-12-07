// A stand-in for the Supabase client, for the single-file build. CAMP's
// stores (lib/storage.ts) and engine talk to `createClient()` exactly as
// they do online; this answers them from memory and keeps every change in
// the shared folder:
//
//   CAMP-Lite-data/events/<name>-<role>.json   one file per person, only
//                                              ever written by that person
//   CAMP-Lite-data/blobs/<table>/<id>.json.gz  large inserts (Vokasi upload,
//                                              PKWT reviews)
//   CAMP-Lite-data/zpar/<snapshot id>.json.gz  employees of one ZPAR month
//
// Each change is an event of row operations (insert / update / delete). On
// load every person's events are replayed in time order, so the tables are
// the same for everyone once OneDrive has synced; a field changed by two
// people keeps the later change. The database functions CAMP calls (RPCs)
// are implemented here with the same rules as supabase/*.sql.
import { REQUIRED_MIGRATIONS } from "@/lib/migrations";
import { DATA_DIR, gzName, packJson, unpackJson, type Backend } from "./folder";
import { slug, type Identity } from "./identity";

type Row = Record<string, unknown> & { id: string };
type Result = { data: unknown; error: { message: string } | null; count?: number | null };

type Op =
  | { op: "insert"; table: string; row: Row }
  | { op: "update"; table: string; id: string; patch: Record<string, unknown> }
  | { op: "delete"; table: string; id: string }
  | { op: "blob"; table: string; file: string; count: number };

export interface LiteEvent {
  id: string;
  ts: string;
  by: string;
  role: string;
  ops: Op[];
}

interface EventFile {
  app: "camp-lite";
  version: 3;
  user: string;
  role: string;
  updated: string;
  events: LiteEvent[];
}

const EVENTS_DIR = `${DATA_DIR}/events`;
const BLOB_DIR = `${DATA_DIR}/blobs`;
const ZPAR_DIR = `${DATA_DIR}/zpar`;
/** Inserts bigger than this go to their own compressed file. */
const BLOB_MIN_ROWS = 40;
/** Tables that live only in this tab (never saved). */
const MEMORY_ONLY = new Set(["app_errors"]);

// ---------------------------------------------------------------------------
// State
// ---------------------------------------------------------------------------

const tables = new Map<string, Map<string, Row>>();
/** Unique keys the database enforces (or the app relies on): a second row
 * with the same key — two people generating the same review at once — is
 * folded into the first, and later changes to it follow. */
const uniqueKeys: Record<string, (r: Row) => string | null> = {
  pkwt_reviews: (r) => `${r.noreg}|${r.tgl_review}`,
  vokasi_records: (r) => `${r.noreg}|${r.batch}`,
  zpar_snapshots: (r) => String(r.period),
  demands: (r) =>
    r.origin_type === "VokasiEnded" || r.origin_type === "PkwtTerminate" ? `${r.origin_type}|${r.origin_ref}` : null,
};
const keyIndex = new Map<string, Map<string, string>>();
const alias = new Map<string, string>();

let backend: Backend | null = null;
let me: Identity = { name: "", role: "guest" };
/** Every event known (all people), by id. */
const allEvents = new Map<string, LiteEvent>();
/** Mine, not yet on disk. */
let unsaved: LiteEvent[] = [];
/** Files to write before the events that refer to them. */
const pendingFiles = new Map<string, unknown>();
const pendingRemovals = new Set<string>();
const zparEmployees = new Map<string, Row[]>();
let lastTs = "";
let seq = 0;

export type SaveState = { status: "idle" | "saving" | "saved" | "error" | "readonly"; at?: string; message?: string };
let saveState: SaveState = { status: "idle" };
const saveListeners = new Set<(s: SaveState) => void>();
function setSaveState(s: SaveState) {
  saveState = s;
  saveListeners.forEach((l) => l(s));
}
export function onSaveState(cb: (s: SaveState) => void): () => void {
  saveListeners.add(cb);
  cb(saveState);
  return () => saveListeners.delete(cb);
}
export function getSaveState(): SaveState {
  return saveState;
}

export function myEventsFile(id: Identity = me): string {
  return `${EVENTS_DIR}/${slug(id.name)}-${id.role}.json`;
}

export function currentBackend(): Backend | null {
  return backend;
}

export function currentIdentity(): Identity {
  return me;
}

/** Can this session save? (Folder opened read-write, or sample data.) */
export function canSave(): boolean {
  return Boolean(backend && backend.kind !== "ro");
}

// ---------------------------------------------------------------------------
// Rows
// ---------------------------------------------------------------------------

function tableOf(name: string): Map<string, Row> {
  let t = tables.get(name);
  if (!t) {
    t = new Map();
    tables.set(name, t);
  }
  return t;
}

function resolveId(id: string): string {
  return alias.get(id) ?? id;
}

function clone<T>(v: T): T {
  return v === undefined ? v : (JSON.parse(JSON.stringify(v)) as T);
}

function applyOp(op: Op, blobRows?: Map<string, Row[]>): void {
  if (op.op === "blob") {
    for (const row of blobRows?.get(op.file) ?? []) applyOp({ op: "insert", table: op.table, row });
    return;
  }
  const t = tableOf(op.table);
  if (op.op === "insert") {
    const keyFn = uniqueKeys[op.table];
    const key = keyFn?.(op.row) ?? null;
    if (key) {
      let idx = keyIndex.get(op.table);
      if (!idx) keyIndex.set(op.table, (idx = new Map()));
      const existing = idx.get(key);
      if (existing && existing !== op.row.id && t.has(existing)) {
        alias.set(op.row.id, existing);
        return;
      }
      idx.set(key, op.row.id);
    }
    t.set(op.row.id, { ...op.row });
  } else if (op.op === "update") {
    const id = resolveId(op.id);
    const row = t.get(id);
    if (row) t.set(id, { ...row, ...op.patch, id });
  } else if (op.op === "delete") {
    const id = resolveId(op.id);
    const row = t.get(id);
    if (!row) return;
    t.delete(id);
    const key = uniqueKeys[op.table]?.(row) ?? null;
    if (key && keyIndex.get(op.table)?.get(key) === id) keyIndex.get(op.table)!.delete(key);
  }
}

function nextTs(): string {
  const iso = new Date().toISOString();
  if (iso.slice(0, 23) === lastTs.slice(0, 23)) seq++;
  else seq = 0;
  lastTs = `${iso.slice(0, 23)}Z.${String(seq).padStart(4, "0")}`;
  return lastTs;
}

function newId(): string {
  return typeof crypto !== "undefined" && "randomUUID" in crypto
    ? crypto.randomUUID()
    : `${Date.now().toString(16)}-${Math.random().toString(16).slice(2)}`;
}

/** Applies a change made in this tab and queues it for saving. */
function commit(ops: Op[]): void {
  const kept = ops.filter((o) => !MEMORY_ONLY.has(o.table));
  for (const op of ops) applyOp(op);
  if (kept.length === 0) return;
  // Big inserts become a file of their own.
  const out: Op[] = [];
  const evId = newId();
  const bigInserts = new Map<string, Row[]>();
  for (const op of kept) {
    if (op.op === "insert") bigInserts.set(op.table, [...(bigInserts.get(op.table) ?? []), op.row]);
  }
  const blobTables = new Set([...bigInserts].filter(([, rows]) => rows.length >= BLOB_MIN_ROWS).map(([t]) => t));
  for (const op of kept) {
    if (op.op === "insert" && blobTables.has(op.table)) continue;
    out.push(op);
  }
  for (const t of blobTables) {
    const rows = bigInserts.get(t)!;
    const file = `${BLOB_DIR}/${t}/${gzName(`${slug(me.name)}-${evId}`)}`;
    pendingFiles.set(file, rows);
    blobCache.set(file, rows);
    out.push({ op: "blob", table: t, file, count: rows.length });
  }
  const ev: LiteEvent = { id: evId, ts: nextTs(), by: me.name, role: me.role, ops: out };
  allEvents.set(ev.id, ev);
  unsaved.push(ev);
  scheduleSave();
}

// ---------------------------------------------------------------------------
// Saving
// ---------------------------------------------------------------------------

let saveTimer: ReturnType<typeof setTimeout> | null = null;
let saving: Promise<void> | null = null;

function scheduleSave(): void {
  if (!backend) return;
  if (backend.kind === "ro") {
    setSaveState({ status: "readonly", message: "Mode lihat saja — perubahan tidak disimpan ke folder." });
    return;
  }
  setSaveState({ status: "saving" });
  if (saveTimer) clearTimeout(saveTimer);
  saveTimer = setTimeout(() => void flush(), 400);
}

/** Writes pending files and my events. Resolves when done (or failed). */
export async function flush(): Promise<void> {
  if (saveTimer) {
    clearTimeout(saveTimer);
    saveTimer = null;
  }
  if (saving) await saving;
  if (!backend || backend.kind === "ro" || (unsaved.length === 0 && pendingFiles.size === 0)) return;
  const b = backend;
  saving = (async () => {
    const batch = unsaved;
    unsaved = [];
    try {
      for (const [path, value] of [...pendingFiles]) {
        await b.write(path, await packJson(value, path));
        pendingFiles.delete(path);
      }
      for (const path of [...pendingRemovals]) {
        await b.remove(path);
        pendingRemovals.delete(path);
      }
      // Someone (me, on another laptop) may have written this file since it
      // was read: merge what's on disk with what's new.
      const path = myEventsFile();
      const onDisk = await readEventFile(path);
      const byId = new Map<string, LiteEvent>();
      for (const e of onDisk?.events ?? []) byId.set(e.id, e);
      for (const e of allEvents.values()) if (e.by === me.name && e.role === me.role) byId.set(e.id, e);
      const events = [...byId.values()].sort((a, b2) => a.ts.localeCompare(b2.ts));
      const file: EventFile = {
        app: "camp-lite",
        version: 3,
        user: me.name,
        role: me.role,
        updated: new Date().toISOString(),
        events,
      };
      await b.write(path, new Blob([JSON.stringify(file)], { type: "application/json" }));
      ownFileSeen.set(path, Date.now());
      setSaveState({ status: "saved", at: new Date().toISOString() });
    } catch (err) {
      unsaved = [...batch, ...unsaved];
      setSaveState({ status: "error", message: err instanceof Error ? err.message : String(err) });
    }
  })();
  await saving;
  saving = null;
}

window.addEventListener("beforeunload", (e) => {
  if (unsaved.length > 0 || pendingFiles.size > 0) {
    void flush();
    e.preventDefault();
  }
});

/** Unsaved changes in this tab (to warn before leaving). */
export function hasUnsaved(): boolean {
  return unsaved.length > 0 || pendingFiles.size > 0;
}

// ---------------------------------------------------------------------------
// Loading
// ---------------------------------------------------------------------------

const blobCache = new Map<string, Row[]>();
const ownFileSeen = new Map<string, number>();
let fileStamps = new Map<string, number>();

async function readEventFile(path: string): Promise<EventFile | null> {
  if (!backend) return null;
  const blob = await backend.read(path);
  if (!blob) return null;
  try {
    const parsed = JSON.parse(await blob.text()) as EventFile;
    return parsed && Array.isArray(parsed.events) ? parsed : null;
  } catch {
    return null;
  }
}

export interface LoadReport {
  people: { user: string; role: string; events: number; updated: string }[];
  events: number;
  unreadable: string[];
}

/** Reads every person's events from the folder and rebuilds the tables. */
export async function loadAll(b: Backend, who: Identity): Promise<LoadReport> {
  backend = b;
  me = who;
  const files = (await b.list(EVENTS_DIR)).filter((f) => f.name.endsWith(".json"));
  fileStamps = new Map(files.map((f) => [f.path, f.lastModified]));
  const report: LoadReport = { people: [], events: 0, unreadable: [] };
  const loaded = new Map<string, LiteEvent>();
  for (const f of files) {
    const file = await readEventFile(f.path);
    if (!file) {
      report.unreadable.push(f.name);
      continue;
    }
    report.people.push({ user: file.user, role: file.role, events: file.events.length, updated: file.updated });
    for (const e of file.events) loaded.set(e.id, e);
  }
  // Mine from this tab that aren't on disk yet stay.
  for (const e of unsaved) loaded.set(e.id, e);
  await rebuild(loaded);
  report.events = loaded.size;
  setSaveState(b.kind === "ro" ? { status: "readonly" } : { status: unsaved.length ? "saving" : "idle" });
  return report;
}

async function rebuild(events: Map<string, LiteEvent>): Promise<void> {
  const sorted = [...events.values()].sort((a, b) => a.ts.localeCompare(b.ts) || a.id.localeCompare(b.id));
  const blobs = new Set<string>();
  for (const e of sorted) for (const op of e.ops) if (op.op === "blob") blobs.add(op.file);
  await Promise.all(
    [...blobs]
      .filter((f) => !blobCache.has(f))
      .map(async (f) => {
        const blob = await backend?.read(f);
        if (!blob) return;
        try {
          blobCache.set(f, await unpackJson<Row[]>(blob, f));
        } catch {
          // unreadable (still syncing): try again on the next load
        }
      })
  );
  tables.clear();
  keyIndex.clear();
  alias.clear();
  allEvents.clear();
  for (const e of sorted) {
    allEvents.set(e.id, e);
    for (const op of e.ops) applyOp(op, blobCache);
  }
}

/** Whether another person's file changed since the last load (cheap: file
 * dates only). */
export async function folderChanged(): Promise<boolean> {
  if (!backend) return false;
  const files = (await backend.list(EVENTS_DIR)).filter((f) => f.name.endsWith(".json"));
  if (files.length !== fileStamps.size) return true;
  for (const f of files) {
    if (f.path === myEventsFile()) continue;
    if (fileStamps.get(f.path) !== f.lastModified) return true;
  }
  return false;
}

/** Every event, newest first (for the activity list). */
export function eventLog(): LiteEvent[] {
  return [...allEvents.values()].sort((a, b) => b.ts.localeCompare(a.ts));
}

async function employeesOf(snapshotId: string): Promise<Row[]> {
  const known = zparEmployees.get(snapshotId);
  if (known) return known;
  const row = tableOf("zpar_snapshots").get(snapshotId);
  const file = (row?.employees_file as string) || `${ZPAR_DIR}/${gzName(snapshotId)}`;
  const pending = pendingFiles.get(file) as Row[] | undefined;
  if (pending) return pending;
  const blob = await backend?.read(file);
  if (!blob) return [];
  const rows = await unpackJson<Row[]>(blob, file);
  zparEmployees.set(snapshotId, rows);
  return rows;
}

// ---------------------------------------------------------------------------
// Filters (the PostgREST subset CAMP uses)
// ---------------------------------------------------------------------------

type Pred = (r: Row) => boolean;

function cmp(a: unknown, b: unknown): number {
  if (typeof a === "number" && typeof b === "number") return a - b;
  return String(a).localeCompare(String(b));
}

function isBlank(v: unknown): boolean {
  return v === null || v === undefined || v === "";
}

function likeRegex(pattern: string): RegExp {
  const esc = pattern.replace(/[.+?^${}()|[\]\\]/g, "\\$&").replace(/[%*]/g, ".*");
  return new RegExp(`^${esc}$`, "i");
}

function predicate(col: string, op: string, value: unknown): Pred {
  switch (op) {
    case "eq":
      return (r) => r[col] === value || (isBlank(r[col]) && isBlank(value));
    case "neq":
      return (r) => !(r[col] === value || (isBlank(r[col]) && isBlank(value)));
    case "gt":
      return (r) => !isBlank(r[col]) && cmp(r[col], value) > 0;
    case "gte":
      return (r) => !isBlank(r[col]) && cmp(r[col], value) >= 0;
    case "lt":
      return (r) => !isBlank(r[col]) && cmp(r[col], value) < 0;
    case "lte":
      return (r) => !isBlank(r[col]) && cmp(r[col], value) <= 0;
    case "like":
    case "ilike": {
      const re = likeRegex(String(value));
      return (r) => !isBlank(r[col]) && re.test(String(r[col]));
    }
    case "in": {
      const set = new Set((value as unknown[]).map(String));
      return (r) => set.has(String(r[col]));
    }
    case "is":
      return (r) => (value === null ? isBlank(r[col]) : r[col] === value);
    default:
      return () => true;
  }
}

function splitTop(s: string): string[] {
  const out: string[] = [];
  let depth = 0;
  let quote = false;
  let cur = "";
  for (const ch of s) {
    if (ch === '"') quote = !quote;
    if (!quote && ch === "(") depth++;
    if (!quote && ch === ")") depth--;
    if (!quote && depth === 0 && ch === ",") {
      out.push(cur);
      cur = "";
    } else cur += ch;
  }
  if (cur) out.push(cur);
  return out;
}

function parseFilter(term: string): Pred {
  const t = term.trim();
  const group = /^(and|or)\((.*)\)$/.exec(t);
  if (group) {
    const parts = splitTop(group[2]).map(parseFilter);
    return group[1] === "and" ? (r) => parts.every((p) => p(r)) : (r) => parts.some((p) => p(r));
  }
  const m = /^([^.]+)\.(not\.)?([a-z]+)\.(.*)$/.exec(t);
  if (!m) return () => true;
  let raw: unknown = m[4].replace(/^"(.*)"$/, "$1");
  if (raw === "null") raw = null;
  if (m[3] === "in")
    raw = String(raw)
      .replace(/^\(|\)$/g, "")
      .split(",");
  const p = predicate(m[1], m[3], raw);
  return m[2] ? (r) => !p(r) : p;
}

// ---------------------------------------------------------------------------
// Query builder
// ---------------------------------------------------------------------------

type Action = "select" | "insert" | "upsert" | "update" | "delete" | "rpc";

class Query implements PromiseLike<Result> {
  private preds: Pred[] = [];
  private orders: { col: string; asc: boolean }[] = [];
  private from = 0;
  private to = Infinity;
  private columns = "*";
  private one: "" | "single" | "maybe" = "";

  constructor(
    private table: string,
    private action: Action,
    private payload?: unknown,
    private rpcParams?: Record<string, unknown>
  ) {}

  select(columns = "*") {
    this.columns = columns;
    return this;
  }
  eq(c: string, v: unknown) {
    this.preds.push(predicate(c, "eq", v));
    return this;
  }
  neq(c: string, v: unknown) {
    this.preds.push(predicate(c, "neq", v));
    return this;
  }
  gt(c: string, v: unknown) {
    this.preds.push(predicate(c, "gt", v));
    return this;
  }
  gte(c: string, v: unknown) {
    this.preds.push(predicate(c, "gte", v));
    return this;
  }
  lt(c: string, v: unknown) {
    this.preds.push(predicate(c, "lt", v));
    return this;
  }
  lte(c: string, v: unknown) {
    this.preds.push(predicate(c, "lte", v));
    return this;
  }
  like(c: string, v: string) {
    this.preds.push(predicate(c, "like", v));
    return this;
  }
  ilike(c: string, v: string) {
    this.preds.push(predicate(c, "ilike", v));
    return this;
  }
  in(c: string, v: readonly unknown[]) {
    this.preds.push(predicate(c, "in", v));
    return this;
  }
  is(c: string, v: unknown) {
    this.preds.push(predicate(c, "is", v));
    return this;
  }
  not(c: string, op: string, v: unknown) {
    const p = predicate(c, op, v);
    this.preds.push((r) => !p(r));
    return this;
  }
  or(filters: string) {
    const parts = splitTop(filters).map(parseFilter);
    this.preds.push((r) => parts.some((p) => p(r)));
    return this;
  }
  match(obj: Record<string, unknown>) {
    for (const [k, v] of Object.entries(obj)) this.eq(k, v);
    return this;
  }
  order(col: string, opts: { ascending?: boolean } = {}) {
    this.orders.push({ col, asc: opts.ascending !== false });
    return this;
  }
  range(a: number, b: number) {
    this.from = a;
    this.to = b;
    return this;
  }
  limit(n: number) {
    this.to = this.from + n - 1;
    return this;
  }
  single() {
    this.one = "single";
    return this;
  }
  maybeSingle() {
    this.one = "maybe";
    return this;
  }

  then<A = Result, B = never>(
    onFulfilled?: ((value: Result) => A | PromiseLike<A>) | null,
    onRejected?: ((reason: unknown) => B | PromiseLike<B>) | null
  ): PromiseLike<A | B> {
    return this.run().then(onFulfilled, onRejected);
  }

  private matching(): Row[] {
    const rows = [...tableOf(this.table).values()];
    return this.preds.length ? rows.filter((r) => this.preds.every((p) => p(r))) : rows;
  }

  private async run(): Promise<Result> {
    try {
      switch (this.action) {
        case "select":
          return this.shape(await this.selectRows());
        case "rpc":
          return await this.runRpc();
        default:
          return this.write();
      }
    } catch (err) {
      return { data: null, error: { message: err instanceof Error ? err.message : String(err) } };
    }
  }

  private async selectRows(): Promise<Row[]> {
    if (this.table === "app_migrations") return REQUIRED_MIGRATIONS.map((name) => ({ id: name, name }));
    let rows = this.matching();
    for (const o of [...this.orders].reverse()) {
      rows = [...rows].sort((a, b) => {
        if (isBlank(a[o.col]) !== isBlank(b[o.col])) return isBlank(a[o.col]) ? 1 : -1;
        return o.asc ? cmp(a[o.col], b[o.col]) : cmp(b[o.col], a[o.col]);
      });
    }
    rows = rows.slice(this.from, this.to === Infinity ? undefined : this.to + 1);
    return this.project(rows);
  }

  private async project(rows: Row[]): Promise<Row[]> {
    const wantsEmployees = this.table === "zpar_snapshots" && /\bemployees\b/.test(this.columns);
    const out: Row[] = [];
    for (const r of rows) {
      const copy = clone(r);
      if (this.table === "zpar_snapshots") {
        delete copy.employees_file;
        if (wantsEmployees) copy.employees = await employeesOf(r.id);
      }
      out.push(copy);
    }
    return out;
  }

  private shape(rows: Row[]): Result {
    if (this.one) {
      if (rows.length === 0)
        return this.one === "maybe" ? { data: null, error: null } : { data: null, error: { message: "No rows found" } };
      return { data: rows[0], error: null };
    }
    return { data: rows, error: null };
  }

  private write(): Result {
    assertWritable();
    const ops: Op[] = [];
    if (this.action === "insert" || this.action === "upsert") {
      const items = (Array.isArray(this.payload) ? this.payload : [this.payload]) as Row[];
      for (const item of items) {
        const row = { ...item, id: item.id || newId() };
        if (this.action === "upsert" && tableOf(this.table).has(resolveId(row.id))) {
          ops.push({ op: "update", table: this.table, id: row.id, patch: prepare(this.table, row) });
        } else ops.push({ op: "insert", table: this.table, row: prepare(this.table, row) as Row });
      }
      commit(ops);
      return { data: this.columns !== "*" || true ? items : null, error: null };
    }
    const targets = this.matching();
    if (this.action === "update") {
      for (const r of targets) ops.push({ op: "update", table: this.table, id: r.id, patch: clone(this.payload) as Row });
    } else if (this.action === "delete") {
      for (const r of targets) {
        ops.push({ op: "delete", table: this.table, id: r.id });
        if (this.table === "zpar_snapshots") {
          const file = (r.employees_file as string) || "";
          if (file) pendingRemovals.add(file);
        }
      }
    }
    commit(ops);
    return { data: targets.map((r) => clone(r)), error: null };
  }

  private async runRpc(): Promise<Result> {
    const fn = RPCS[this.table];
    if (!fn) return { data: null, error: { message: `Could not find the function public.${this.table}` } };
    const data = await fn(this.rpcParams ?? {});
    if (Array.isArray(data)) return this.shape(data as Row[]);
    return { data: data ?? null, error: null };
  }
}

/** Big blobs out of the row: a ZPAR snapshot's employees go to their own file. */
function prepare(table: string, row: Record<string, unknown>): Record<string, unknown> {
  if (table !== "zpar_snapshots" || !Array.isArray(row.employees)) return clone(row);
  const { employees, ...rest } = row as Row & { employees: Row[] };
  const file = `${ZPAR_DIR}/${gzName(String(row.id))}`;
  pendingFiles.set(file, employees);
  zparEmployees.set(String(row.id), employees);
  return { ...clone(rest), employees_file: file, employee_count: employees.length };
}

function assertWritable(): void {
  if (me.role === "guest") throw new Error("Guest hanya bisa melihat");
}

// ---------------------------------------------------------------------------
// Database functions (supabase/*.sql)
// ---------------------------------------------------------------------------

function demand(id: string): Row {
  const d = tableOf("demands").get(resolveId(id));
  if (!d) throw new Error("Demand not found");
  return d;
}

function canFill(category: unknown, what: string): void {
  if (me.role === "admin") return;
  if (me.role === "shop" && category === "PKWT") return;
  throw new Error(`Not permitted: role ${me.role} cannot ${what} for ${String(category)} demand`);
}

const upd = (table: string, id: string, patch: Record<string, unknown>): Op => ({ op: "update", table, id, patch });

const RPCS: Record<string, (p: Record<string, unknown>) => unknown> = {
  apply_changes(p) {
    assertWritable();
    const ops: Op[] = [];
    for (const c of (p.ops ?? []) as { op: string; table: string; row?: Row; id?: string; patch?: Record<string, unknown> }[]) {
      if (c.op === "delete") ops.push({ op: "delete", table: c.table, id: c.id! });
      else if (c.op === "update") ops.push(upd(c.table, c.id!, clone(c.patch!)));
      else if (c.op === "upsert" && tableOf(c.table).has(resolveId(c.row!.id)))
        ops.push(upd(c.table, c.row!.id, prepare(c.table, c.row!)));
      else ops.push({ op: "insert", table: c.table, row: prepare(c.table, c.row!) as Row });
    }
    commit(ops);
    return null;
  },

  set_review_result(p) {
    if (me.role !== "admin" && me.role !== "hr") throw new Error(`Not permitted: role ${me.role} cannot set review result`);
    const result = String(p.p_result ?? "");
    if (!["", "Continue", "Terminate"].includes(result)) throw new Error(`Invalid review result: ${result}`);
    const review = tableOf("pkwt_reviews").get(resolveId(String(p.p_review_id)));
    if (!review) throw new Error("Review not found");
    const ops: Op[] = [upd("pkwt_reviews", review.id, { review_result: result })];
    if (result === "Terminate" && !review.demand_id) {
      const id = newId();
      ops.push({
        op: "insert",
        table: "demands",
        row: {
          ...blankDemand(),
          id,
          category: "PKWT",
          origin_type: "PkwtTerminate",
          origin_ref: review.id,
          outgoing_noreg: review.noreg,
          outgoing_nama: review.nama,
          div: review.div,
          dept: review.dept,
          tgl_masuk_outgoing: review.tgl_masuk ?? null,
          tgl_ended_outgoing: review.tgl_review ?? null,
          status: "Open",
        },
      });
      ops.push(upd("pkwt_reviews", review.id, { demand_id: id }));
    }
    commit(ops);
    return null;
  },

  set_demand_replacement(p) {
    const d = demand(String(p.p_demand_id));
    canFill(d.category, "fill replacement");
    if (p.p_replacement_status === "No Replace") {
      commit([
        upd("demands", d.id, {
          replacement_status: "No Replace",
          no_replace_reason: p.p_no_replace_reason ?? "",
          replacement_noreg: "",
          replacement_nama: "",
          replacement_batch: "",
          replacement_tgl_masuk: null,
          replacement_dept: "",
          replacement_employment_status: "",
          fs_status: "",
          fulfillment_confirmed_date: null,
          shop_confirmed_date: null,
          status: "Open",
        }),
      ]);
    } else {
      commit([
        upd("demands", d.id, {
          replacement_status: p.p_replacement_status ?? "",
          no_replace_reason: "",
          replacement_noreg: p.p_noreg ?? "",
          replacement_nama: p.p_nama ?? "",
          replacement_batch: p.p_batch ?? "",
          replacement_tgl_masuk: p.p_tgl_masuk || null,
          replacement_dept: p.p_dept ?? "",
          replacement_employment_status: p.p_employment_status ?? "",
          fs_status: p.p_fs_status ?? "",
        }),
      ]);
    }
    return null;
  },

  confirm_demand_fulfillment(p) {
    const d = demand(String(p.p_demand_id));
    if (me.role !== "admin" && me.role !== "hr")
      throw new Error(`Not permitted: role ${me.role} cannot verify fulfillment (admin/HR only)`);
    const date = p.p_confirmed_date || null;
    commit([upd("demands", d.id, { fulfillment_confirmed_date: date, status: date ? "Fulfilled" : "Open" })]);
    return null;
  },

  confirm_shop_receipt(p) {
    const d = demand(String(p.p_demand_id));
    canFill(d.category, "confirm shop receipt");
    commit([upd("demands", d.id, { shop_confirmed_date: p.p_confirmed_date || null })]);
    return null;
  },

  propose_pool_candidate(p) {
    const d = demand(String(p.p_demand_id));
    canFill(d.category, "propose a candidate");
    if (d.fulfillment_confirmed_date)
      throw new Error("Demand sudah diverifikasi — batalkan verifikasi dulu sebelum mengganti kandidat");
    const pool = tableOf("util_pool");
    const entryId = p.p_pool_entry_id ? resolveId(String(p.p_pool_entry_id)) : null;
    const entry = entryId ? pool.get(entryId) : undefined;
    if (entryId && !entry) throw new Error("Supply Pool entry not found");
    if (entry && entry.status !== "Open" && entry.noreg !== d.replacement_noreg)
      throw new Error(`${String(entry.nama)} sudah diusulkan untuk demand lain`);
    const ops: Op[] = [];
    if (d.replacement_noreg && (!entry || entry.noreg !== d.replacement_noreg)) {
      for (const e of pool.values())
        if (e.noreg === d.replacement_noreg && e.status === "Assigned")
          ops.push(upd("util_pool", e.id, { status: "Open", action_note: "" }));
    }
    if (!entry) {
      ops.push(
        upd("demands", d.id, {
          replacement_noreg: "",
          replacement_nama: "",
          replacement_dept: "",
          replacement_batch: "",
          fs_status: "",
          status: "Open",
        })
      );
    } else {
      ops.push(
        upd("demands", d.id, {
          replacement_status:
            d.replacement_status === "" || d.replacement_status === "No Replace" || !d.replacement_status
              ? "MP Excess"
              : d.replacement_status,
          no_replace_reason: "",
          replacement_noreg: entry.noreg,
          replacement_nama: entry.nama,
          replacement_dept: entry.prev_dept,
          replacement_batch: "",
          fs_status: p.p_fs_status ?? "",
          status: "Open",
        })
      );
      ops.push(upd("util_pool", entry.id, { status: "Assigned", action_note: `Diusulkan untuk demand ${d.id}` }));
    }
    commit(ops);
    return null;
  },

  reject_demand_candidate(p) {
    if (me.role !== "admin" && me.role !== "shop") throw new Error(`Not permitted: role ${me.role} cannot reject a candidate`);
    const reason = String(p.p_reason ?? "").trim();
    if (!reason) throw new Error("Alasan penolakan wajib diisi");
    const d = demand(String(p.p_demand_id));
    if (!d.replacement_noreg) throw new Error("Demand ini belum punya kandidat");
    if (d.shop_confirmed_date) throw new Error("Kandidat sudah diterima shop — batalkan konfirmasi shop dulu");
    const ops: Op[] = [
      {
        op: "insert",
        table: "candidate_rejections",
        row: {
          id: newId(),
          noreg: d.replacement_noreg,
          nama: d.replacement_nama ?? "",
          div: d.div ?? "",
          dept: d.dept,
          demand_id: d.id,
          demand_origin: d.origin_type ?? "",
          reason,
          note: String(p.p_note ?? "").trim(),
          rejected_by: null,
          rejected_by_name: me.name,
          rejected_by_role: me.role,
          created_at: new Date().toISOString(),
        },
      },
    ];
    for (const e of tableOf("util_pool").values())
      if (e.noreg === d.replacement_noreg && e.status === "Assigned")
        ops.push(upd("util_pool", e.id, { status: "Open", action_note: "" }));
    ops.push(
      upd("demands", d.id, {
        replacement_noreg: "",
        replacement_nama: "",
        replacement_dept: "",
        replacement_batch: "",
        replacement_tgl_masuk: null,
        replacement_employment_status: "",
        fs_status: "",
        fulfillment_confirmed_date: null,
        candidate_note: "",
        candidate_note_noreg: "",
        status: "Open",
      })
    );
    commit(ops);
    return null;
  },

  set_candidate_note(p) {
    if (me.role !== "admin" && me.role !== "shop")
      throw new Error(`Not permitted: role ${me.role} cannot change a candidate note`);
    const d = demand(String(p.p_demand_id));
    const note = String(p.p_note ?? "").trim();
    commit([upd("demands", d.id, { candidate_note: note, candidate_note_noreg: note ? (p.p_noreg ?? "") : "" })]);
    return null;
  },

  my_role() {
    return me.role;
  },
};

function blankDemand(): Record<string, unknown> {
  return {
    origin_label: "",
    outgoing_label: "",
    fulfill_date: null,
    replacement_status: "",
    no_replace_reason: "",
    replacement_noreg: "",
    replacement_nama: "",
    replacement_batch: "",
    replacement_tgl_masuk: null,
    replacement_dept: "",
    replacement_employment_status: "",
    fs_status: "",
    fulfillment_confirmed_date: null,
    shop_confirmed_date: null,
    candidate_note: "",
    candidate_note_noreg: "",
    created_at: new Date().toISOString(),
  };
}

// ---------------------------------------------------------------------------
// The client
// ---------------------------------------------------------------------------

const channelStub = {
  on() {
    return channelStub;
  },
  subscribe() {
    return channelStub;
  },
  unsubscribe() {
    return Promise.resolve("ok");
  },
};

const client = {
  from(table: string) {
    return {
      select: (columns = "*") => new Query(table, "select").select(columns),
      insert: (rows: unknown) => new Query(table, "insert", rows),
      upsert: (rows: unknown) => new Query(table, "upsert", rows),
      update: (patch: unknown) => new Query(table, "update", patch),
      delete: () => new Query(table, "delete"),
    };
  },
  rpc(fn: string, params?: Record<string, unknown>) {
    return new Query(fn, "rpc", undefined, params);
  },
  channel() {
    return channelStub;
  },
  removeChannel() {
    return Promise.resolve("ok");
  },
  auth: {
    async getUser() {
      return { data: { user: { id: slug(me.name), email: me.name } }, error: null };
    },
    async signInWithPassword() {
      return { data: null, error: null };
    },
    async signOut() {
      return { error: null };
    },
  },
};

export function createClient() {
  return client as never;
}

/** For tests and the sample data: the rows of a table right now. */
export function rowsOf(table: string): Row[] {
  return [...tableOf(table).values()];
}
