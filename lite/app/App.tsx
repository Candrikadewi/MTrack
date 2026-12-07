// CAMP Lite: the real CAMP pages in one HTML file, reading and writing a
// shared folder instead of Supabase (see localdb.ts).
import { Component, createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from "react";
import { FolderOpen, Eye, FlaskConical, RefreshCw, CheckCircle2, AlertTriangle, Loader2, HardDrive } from "lucide-react";
import { RoleProvider } from "@/lib/RoleContext";
import { MpProfileProvider } from "@/components/mp-profile/MpProfileContext";
import { ToastHost } from "@/components/ui/ToastHost";
import { NavTracker } from "@/components/NavTracker";
import { Sidebar } from "@/components/Sidebar";
import { MobileNav } from "@/components/MobileNav";
import { BrandMark } from "@/components/ui/BrandMark";
import { Button } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import { Field, Input, Select } from "@/components/ui/Form";
import { canAccessModule, type Role } from "@/lib/roles";
import { pushToast } from "@/lib/toast";
import DashboardPage from "@/app/(app)/dashboard/page";
import { DemandPageClient } from "@/app/(app)/demand/DemandPageClient";
import { SupplyPageClient } from "@/app/(app)/supply/SupplyPageClient";
import { HistoryPageClient } from "@/app/(app)/history/HistoryPageClient";
import { HandoverClient } from "@/app/(app)/handover/HandoverClient";
import { ProjectsPageClient } from "@/app/(app)/projects/ProjectsPageClient";
import { ProjectDetailPageClient } from "@/app/(app)/projects/[id]/ProjectDetailPageClient";
import { TaktPageClient } from "@/app/(app)/takt/TaktPageClient";
import { TaktDownDetailPageClient } from "@/app/(app)/takt/[id]/TaktDownDetailPageClient";
import { UploadCenterClient } from "@/app/(app)/upload/UploadCenterClient";
import { ErrorLogClient } from "@/app/(app)/errors/ErrorLogClient";
import {
  ensurePermission,
  fileListBackend,
  handleBackend,
  hasDirectoryPicker,
  memoryBackend,
  pickDirectory,
  rememberHandle,
  rememberedHandle,
  DATA_DIR,
  type Backend,
} from "./folder";
import { loadIdentity, saveIdentity, ROLE_OPTIONS, type Identity } from "./identity";
import { eventLog, flush, folderChanged, loadAll, myEventsFile, onSaveState, type LoadReport, type SaveState } from "./localdb";
import { allStores, loadStores, refetchStores, runDailyChecks } from "./maintenance";
import { matchRoute, navigate, setRouteParams, usePath } from "./router";
import { seedSampleData } from "./sample";

type Phase = { name: "setup" } | { name: "loading"; text: string } | { name: "ready" };

export function App() {
  const [identity, setIdentity] = useState<Identity | null>(() => loadIdentity());
  const [phase, setPhase] = useState<Phase>({ name: "loading", text: "Membuka CAMP Lite…" });
  const [backend, setBackend] = useState<Backend | null>(null);
  const [report, setReport] = useState<LoadReport | null>(null);
  const [error, setError] = useState("");

  const open = useCallback(async (b: Backend, who: Identity, sample = false) => {
    setError("");
    setPhase({ name: "loading", text: sample ? "Menyiapkan data contoh…" : `Membaca folder ${b.label}…` });
    try {
      if (sample) await seedSampleData(b, who);
      const r = await loadAll(b, who);
      await loadStores();
      setBackend(b);
      setReport(r);
      setPhase({ name: "ready" });
      if (b.kind !== "ro" && (who.role === "admin" || who.role === "hr")) void runDailyChecks();
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
      setPhase({ name: "setup" });
    }
  }, []);

  // Reopen the folder used last time when the browser still allows it.
  useEffect(() => {
    (async () => {
      const who = loadIdentity();
      const handle = who && hasDirectoryPicker() ? await rememberedHandle() : null;
      if (who && handle && (await ensurePermission(handle, false))) {
        await open(handleBackend(handle), who);
      } else setPhase({ name: "setup" });
    })();
  }, [open]);

  if (phase.name === "loading") return <Splash text={phase.text} />;
  if (phase.name === "setup" || !identity || !backend) {
    return (
      <Setup
        identity={identity}
        error={error}
        onStart={async (who, how, files) => {
          saveIdentity(who);
          setIdentity(who);
          if (how === "folder") {
            try {
              const remembered = await rememberedHandle();
              const handle =
                remembered && (await ensurePermission(remembered, true).catch(() => false)) ? remembered : await pickDirectory();
              if (!(await ensurePermission(handle, true))) throw new Error("Izin edit folder tidak diberikan.");
              await rememberHandle(handle);
              await open(handleBackend(handle), who);
            } catch (err) {
              if ((err as DOMException)?.name !== "AbortError") setError(err instanceof Error ? err.message : String(err));
            }
          } else if (how === "pick-other") {
            try {
              const handle = await pickDirectory();
              if (!(await ensurePermission(handle, true))) throw new Error("Izin edit folder tidak diberikan.");
              await rememberHandle(handle);
              await open(handleBackend(handle), who);
            } catch (err) {
              if ((err as DOMException)?.name !== "AbortError") setError(err instanceof Error ? err.message : String(err));
            }
          } else if (how === "readonly" && files) {
            await open(fileListBackend(files), who);
          } else if (how === "sample") {
            await open(memoryBackend(), who, true);
          }
        }}
      />
    );
  }

  return (
    <Shell
      identity={identity}
      backend={backend}
      report={report}
      onReload={async () => {
        await flush();
        const r = await loadAll(backend, identity);
        setReport(r);
        refetchStores();
      }}
    />
  );
}

// ---------------------------------------------------------------------------
// Start screen
// ---------------------------------------------------------------------------

function Splash({ text }: { text: string }) {
  return (
    <div className="flex min-h-screen items-center justify-center bg-slate-50 dark:bg-slate-950">
      <div className="flex items-center gap-3 text-sm text-slate-600 dark:text-slate-300">
        <BrandMark className="h-9 w-9" />
        <Loader2 size={16} className="animate-spin" aria-hidden />
        {text}
      </div>
    </div>
  );
}

type StartHow = "folder" | "pick-other" | "readonly" | "sample";

function Setup({
  identity,
  error,
  onStart,
}: {
  identity: Identity | null;
  error: string;
  onStart: (who: Identity, how: StartHow, files?: FileList) => void;
}) {
  const [name, setName] = useState(identity?.name ?? "");
  const [role, setRole] = useState<Role>(identity?.role ?? "hr");
  const [hasRemembered, setHasRemembered] = useState(false);
  const fileInput = useRef<HTMLInputElement>(null);
  const canWrite = hasDirectoryPicker();
  const who = { name: name.trim(), role };
  const nameMissing = !who.name;

  useEffect(() => {
    if (canWrite) void rememberedHandle().then((h) => setHasRemembered(Boolean(h)));
  }, [canWrite]);

  return (
    <div className="relative flex min-h-screen items-center justify-center overflow-hidden bg-slate-50 px-4 py-10 dark:bg-slate-950">
      <div className="pointer-events-none absolute -left-24 -top-24 h-72 w-72 rounded-full bg-blue-400/20 blur-3xl" />
      <div className="pointer-events-none absolute -bottom-24 -right-24 h-72 w-72 rounded-full bg-amber-400/20 blur-3xl" />
      <div className="relative w-full max-w-lg rounded-2xl border border-slate-200/80 bg-white/90 p-7 shadow-xl shadow-slate-200/60 backdrop-blur-sm dark:border-slate-800 dark:bg-slate-900/90 dark:shadow-none">
        <div className="mb-6 flex items-center gap-2.5">
          <BrandMark className="h-10 w-10" />
          <div>
            <div className="text-sm font-bold tracking-tight text-slate-800 dark:text-slate-100">
              CAMP <span className="ml-1 rounded-full bg-blue-50 px-2 py-0.5 text-[11px] font-semibold text-blue-700">Lite</span>
            </div>
            <div className="text-[11px] leading-tight text-slate-600 dark:text-slate-400">
              Centralized Access for Manpower Planning
            </div>
          </div>
        </div>

        <div className="space-y-4">
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label="Nama">
              <Input value={name} onChange={(e) => setName(e.target.value)} placeholder="Nama Anda" autoFocus />
            </Field>
            <Field label="Peran">
              <Select value={role} onChange={(e) => setRole(e.target.value as Role)}>
                {ROLE_OPTIONS.map((r) => (
                  <option key={r.value} value={r.value}>
                    {r.label}
                  </option>
                ))}
              </Select>
            </Field>
          </div>
          <p className="-mt-2 text-xs text-slate-500 dark:text-slate-400">{ROLE_OPTIONS.find((r) => r.value === role)?.note}</p>

          {canWrite ? (
            <div className="space-y-2">
              <Button variant="primary" className="w-full" disabled={nameMissing} onClick={() => onStart(who, "folder")}>
                <FolderOpen size={16} aria-hidden /> {hasRemembered ? "Buka folder data" : "Pilih folder data"}
              </Button>
              {hasRemembered && (
                <button
                  type="button"
                  disabled={nameMissing}
                  onClick={() => onStart(who, "pick-other")}
                  className="w-full text-center text-xs font-medium text-blue-700 hover:underline disabled:opacity-50 dark:text-blue-300"
                >
                  Pilih folder lain
                </button>
              )}
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Pilih folder <b>CAMP Data</b> di OneDrive (yang muncul di File Explorer), lalu izinkan <b>lihat dan edit</b>.
                Semua orang memakai folder yang sama; input Anda disimpan di <code>{DATA_DIR}/events</code>.
              </p>
            </div>
          ) : (
            <div className="rounded-xl border border-amber-200 bg-amber-50 p-3 text-xs text-amber-800 dark:border-amber-500/30 dark:bg-amber-500/10 dark:text-amber-200">
              Browser ini tidak bisa menyimpan ke folder (butuh Edge/Chrome di laptop, dan file dibuka langsung, bukan di dalam
              halaman lain). Data tetap bisa dilihat.
            </div>
          )}

          <div className="grid gap-2 sm:grid-cols-2">
            <Button variant="secondary" disabled={nameMissing} onClick={() => fileInput.current?.click()}>
              <Eye size={15} aria-hidden /> Buka folder (lihat saja)
            </Button>
            <Button variant="secondary" disabled={nameMissing} onClick={() => onStart(who, "sample")}>
              <FlaskConical size={15} aria-hidden /> Coba data contoh
            </Button>
          </div>
          <input
            ref={fileInput}
            type="file"
            className="hidden"
            {...({ webkitdirectory: "", directory: "" } as object)}
            multiple
            onChange={(e) => e.target.files && e.target.files.length > 0 && onStart(who, "readonly", e.target.files)}
          />
          {nameMissing && <p className="text-xs text-slate-500 dark:text-slate-400">Isi nama dulu.</p>}
          {error && (
            <p className="rounded-xl bg-red-50 px-3 py-2 text-xs text-red-700 dark:bg-red-500/10 dark:text-red-300">{error}</p>
          )}
        </div>
      </div>
    </div>
  );
}

// ---------------------------------------------------------------------------
// The app shell (app/(app)/layout.tsx)
// ---------------------------------------------------------------------------

const ROUTES: { pattern: string; render: (p: Record<string, string>) => ReactNode }[] = [
  { pattern: "/dashboard", render: () => <DashboardPage /> },
  { pattern: "/demand", render: () => <DemandPageClient /> },
  { pattern: "/supply", render: () => <SupplyPageClient /> },
  { pattern: "/history", render: () => <HistoryPageClient /> },
  { pattern: "/handover", render: () => <HandoverClient /> },
  { pattern: "/projects", render: () => <ProjectsPageClient /> },
  { pattern: "/projects/:id", render: (p) => <ProjectDetailPageClient id={p.id} /> },
  { pattern: "/takt", render: () => <TaktPageClient /> },
  { pattern: "/takt/:id", render: (p) => <TaktDownDetailPageClient id={p.id} /> },
  { pattern: "/upload", render: () => <UploadCenterClient /> },
  { pattern: "/errors", render: () => <ErrorLogClient /> },
  { pattern: "/data", render: () => <DataFolderPage /> },
];

/** Same gate as each page.tsx: guests see the Dashboard only; Upload,
 * Handover and Log Error are admin's. */
function allowed(role: Role, path: string): boolean {
  if (path === "/data") return true;
  if (path.startsWith("/handover")) return role === "admin";
  return canAccessModule(role, path);
}

const ShellContext = createContext<{ report: LoadReport | null; backend: Backend | null; reload: () => Promise<void> }>({
  report: null,
  backend: null,
  reload: async () => undefined,
});

function Shell({
  identity,
  backend,
  report,
  onReload,
}: {
  identity: Identity;
  backend: Backend;
  report: LoadReport | null;
  onReload: () => Promise<void>;
}) {
  const path = usePath();

  useEffect(() => {
    if (!allowed(identity.role, path) || !ROUTES.some((r) => matchRoute(r.pattern, path))) navigate("/dashboard", true);
  }, [identity.role, path]);

  // Pick up other people's changes while the page is open.
  useEffect(() => {
    if (backend.kind !== "rw") return;
    const t = setInterval(async () => {
      if (document.visibilityState !== "visible") return;
      if (await folderChanged().catch(() => false)) {
        await onReload();
        pushToast("Ada perubahan dari pengguna lain — data diperbarui.", "success");
      }
    }, 30_000);
    return () => clearInterval(t);
  }, [backend, onReload]);

  let page: ReactNode = null;
  for (const r of ROUTES) {
    const params = matchRoute(r.pattern, path);
    if (params) {
      setRouteParams(params);
      page = r.render(params);
      break;
    }
  }

  return (
    <ShellContext.Provider value={{ report, backend, reload: onReload }}>
      <RoleProvider role={identity.role}>
        <MpProfileProvider>
          <ToastHost />
          <NavTracker />
          <Sidebar role={identity.role} email={identity.name} />
          <div className="flex min-h-screen flex-col md:pl-64">
            <MobileNav role={identity.role} />
            <main className="flex-1 p-4 md:p-8">
              <LiteBar backend={backend} onReload={onReload} />
              <PageBoundary key={path}>{allowed(identity.role, path) ? page : null}</PageBoundary>
            </main>
          </div>
        </MpProfileProvider>
      </RoleProvider>
    </ShellContext.Provider>
  );
}

function useSaveState(): SaveState {
  const [s, setS] = useState<SaveState>({ status: "idle" });
  useEffect(() => onSaveState(setS), []);
  return s;
}

function LiteBar({ backend, onReload }: { backend: Backend; onReload: () => Promise<void> }) {
  const save = useSaveState();
  const [busy, setBusy] = useState(false);
  const time = (iso?: string) => (iso ? new Date(iso).toLocaleTimeString("id-ID", { hour: "2-digit", minute: "2-digit" }) : "");
  const status =
    backend.kind === "ro"
      ? { tone: "text-amber-700 dark:text-amber-300", icon: Eye, text: "Mode lihat saja — perubahan tidak disimpan" }
      : save.status === "saving"
        ? { tone: "text-slate-500", icon: Loader2, text: "Menyimpan…" }
        : save.status === "error"
          ? { tone: "text-red-700 dark:text-red-300", icon: AlertTriangle, text: `Gagal menyimpan: ${save.message}` }
          : save.status === "saved"
            ? {
                tone: "text-emerald-700 dark:text-emerald-300",
                icon: CheckCircle2,
                text: `Tersimpan ${time(save.at)}`,
              }
            : backend.kind === "memory"
              ? {
                  tone: "text-violet-700 dark:text-violet-300",
                  icon: FlaskConical,
                  text: "Data contoh — hilang saat halaman ditutup",
                }
              : { tone: "text-slate-500", icon: CheckCircle2, text: "Semua perubahan tersimpan" };
  const Icon = status.icon;
  return (
    <div className="mb-4 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-200/80 bg-white/70 px-3 py-1.5 text-xs dark:border-slate-800 dark:bg-slate-900/60">
      <a
        href="#/data"
        className="flex min-w-0 items-center gap-1.5 font-medium text-slate-600 hover:text-blue-700 dark:text-slate-300"
      >
        <HardDrive size={13} aria-hidden className="shrink-0" />
        <span className="truncate">{backend.label}</span>
      </a>
      <div className="flex items-center gap-3">
        <span className={`flex items-center gap-1 ${status.tone}`}>
          <Icon size={13} aria-hidden className={save.status === "saving" ? "animate-spin" : ""} /> {status.text}
        </span>
        {backend.kind !== "memory" && (
          <button
            type="button"
            disabled={busy}
            onClick={async () => {
              setBusy(true);
              try {
                await onReload();
                pushToast("Data dimuat ulang dari folder.", "success");
              } finally {
                setBusy(false);
              }
            }}
            className="flex items-center gap-1 rounded-lg px-2 py-1 font-medium text-blue-700 hover:bg-blue-50 disabled:opacity-50 dark:text-blue-300 dark:hover:bg-blue-500/10"
          >
            <RefreshCw size={12} aria-hidden className={busy ? "animate-spin" : ""} /> Muat ulang
          </button>
        )}
      </div>
    </div>
  );
}

class PageBoundary extends Component<{ children: ReactNode }, { error: Error | null }> {
  state = { error: null as Error | null };
  static getDerivedStateFromError(error: Error) {
    return { error };
  }
  render() {
    if (this.state.error) {
      return (
        <div className="rounded-2xl border border-red-200 bg-red-50 p-5 text-sm text-red-800 dark:border-red-500/30 dark:bg-red-500/10 dark:text-red-200">
          <b>Halaman ini gagal ditampilkan.</b>
          <pre className="mt-2 whitespace-pre-wrap text-xs">{this.state.error.message}</pre>
        </div>
      );
    }
    return this.props.children;
  }
}

// ---------------------------------------------------------------------------
// Data folder page
// ---------------------------------------------------------------------------

const ROLE_LABEL: Record<string, string> = { admin: "Admin", hr: "HR", shop: "Shop", guest: "Guest" };

function describeOps(ops: { op: string; table: string; count?: number }[]): string {
  const names: Record<string, string> = {
    demands: "demand",
    pkwt_reviews: "review PKWT",
    util_pool: "Supply Pool",
    projects: "project",
    takt_cases: "takt",
    kaizen_plans: "Kaizen",
    zpar_snapshots: "ZPAR",
    vokasi_records: "Vokasi",
    candidate_rejections: "penolakan kandidat",
    handover_forms: "handover",
    value_mappings: "mapping",
    column_decisions: "keputusan kolom",
  };
  const parts = new Map<string, number>();
  for (const o of ops) {
    const label = `${o.op === "insert" || o.op === "blob" ? "+" : o.op === "delete" ? "−" : "✎"} ${names[o.table] ?? o.table}`;
    parts.set(label, (parts.get(label) ?? 0) + (o.op === "blob" ? (o.count ?? 1) : 1));
  }
  return [...parts].map(([k, n]) => (n > 1 ? `${k} ×${n}` : k)).join(", ");
}

function DataFolderPage() {
  const save = useSaveState();
  const [, force] = useState(0);
  const { report, backend, reload } = useContext(ShellContext);
  const events = eventLog().slice(0, 60);
  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-xl font-bold text-slate-800 dark:text-slate-100">Data Folder</h1>
        <p className="text-sm text-slate-600 dark:text-slate-400">
          Semua data CAMP Lite ada di folder <b>{backend?.label}</b>. Setiap orang menulis ke file miliknya sendiri; saat dibuka,
          semua file digabung.
        </p>
      </div>
      <div className="grid gap-6 lg:grid-cols-2">
        <Card title="Pengguna yang tercatat" subtitle={`File di ${DATA_DIR}/events`}>
          {report && report.people.length > 0 ? (
            <ul className="divide-y divide-slate-100 text-sm dark:divide-slate-800">
              {report.people.map((p) => (
                <li key={`${p.user}-${p.role}`} className="flex items-center justify-between gap-3 py-2">
                  <span className="font-medium text-slate-700 dark:text-slate-200">
                    {p.user} <span className="text-xs text-slate-500">· {ROLE_LABEL[p.role] ?? p.role}</span>
                  </span>
                  <span className="text-xs text-slate-500">
                    {p.events} perubahan · {p.updated ? new Date(p.updated).toLocaleString("id-ID") : "-"}
                  </span>
                </li>
              ))}
            </ul>
          ) : (
            <p className="text-sm text-slate-500">Belum ada input di folder ini.</p>
          )}
          {report && report.unreadable.length > 0 && (
            <p className="mt-3 text-xs text-amber-700">Tidak terbaca (mungkin masih sync): {report.unreadable.join(", ")}</p>
          )}
          <p className="mt-4 text-xs text-slate-500">
            File Anda: <code>{myEventsFile()}</code> · {save.status === "error" ? `gagal: ${save.message}` : save.status}
          </p>
          <div className="mt-3">
            <Button
              size="sm"
              variant="secondary"
              onClick={async () => {
                await reload();
                force((n) => n + 1);
              }}
            >
              <RefreshCw size={13} aria-hidden /> Muat ulang dari folder
            </Button>
          </div>
        </Card>
        <Card title="Struktur folder">
          <pre className="overflow-x-auto rounded-xl bg-slate-50 p-3 text-xs leading-relaxed text-slate-700 dark:bg-slate-800/60 dark:text-slate-200">
            {`${backend?.label ?? "CAMP Data"}/
├─ CAMP-Lite.html
└─ ${DATA_DIR}/
   ├─ events/   input tiap orang (<nama>-<peran>.json)
   ├─ zpar/     karyawan per snapshot ZPAR (dari Upload Center)
   └─ blobs/    data besar: Vokasi, review PKWT`}
          </pre>
          <p className="mt-3 text-xs text-slate-500">
            Jangan mengedit atau menghapus file di dalam <code>{DATA_DIR}</code> secara manual. Perubahan orang lain muncul
            setelah OneDrive selesai sync (dicek otomatis tiap 30 detik).
          </p>
        </Card>
      </div>
      <Card title="Aktivitas terakhir" subtitle="60 perubahan terbaru dari semua pengguna">
        {events.length === 0 ? (
          <p className="text-sm text-slate-500">Belum ada.</p>
        ) : (
          <ul className="divide-y divide-slate-100 text-sm dark:divide-slate-800">
            {events.map((e) => (
              <li key={e.id} className="flex flex-wrap items-baseline justify-between gap-2 py-1.5">
                <span className="text-slate-700 dark:text-slate-200">
                  <b className="font-semibold">{e.by}</b>{" "}
                  <span className="text-xs text-slate-500">({ROLE_LABEL[e.role] ?? e.role})</span> {describeOps(e.ops)}
                </span>
                <span className="text-xs tabular-nums text-slate-500">{new Date(e.ts.slice(0, 24)).toLocaleString("id-ID")}</span>
              </li>
            ))}
          </ul>
        )}
      </Card>
    </div>
  );
}

export { allStores };
