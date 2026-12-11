// CAMP Lite: the real CAMP pages in one HTML file, reading and writing a
// shared folder instead of Supabase (see localdb.ts).
import { Component, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from "react";
import {
  AlertTriangle,
  CheckCircle2,
  Eye,
  FlaskConical,
  FolderOpen,
  HardDrive,
  Loader2,
  LogIn,
  RefreshCw,
  ShieldCheck,
  UserRound,
  Users,
} from "lucide-react";
import { RoleProvider } from "@/lib/RoleContext";
import { MpProfileProvider } from "@/components/mp-profile/MpProfileContext";
import { ToastHost } from "@/components/ui/ToastHost";
import { NavTracker } from "@/components/NavTracker";
import { Sidebar } from "@/components/Sidebar";
import { MobileNav } from "@/components/MobileNav";
import { BrandMark } from "@/components/ui/BrandMark";
import { Button } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import { Field, Input } from "@/components/ui/Form";
import { canAccessModule } from "@/lib/roles";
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
import {
  account,
  createRegistry,
  login,
  normNoreg,
  passwordProblem,
  readRegistry,
  rememberedSession,
  rememberSession,
  sessionValid,
  SAMPLE_ACCOUNTS,
  SAMPLE_PASSWORD,
  USERS_FILE,
  type NewAccount,
  type RegistryState,
  type Session,
} from "./accounts";
import { MyAccountPage, ROLE_LABEL, UsersPage } from "./AccountPages";
import type { Identity } from "./identity";
import {
  eventLog,
  flush,
  folderChanged,
  loadAll,
  myEventsFile,
  onSaveState,
  selfCredOf,
  type LoadReport,
  type SaveState,
} from "./localdb";
import { allStores, loadStores, refetchStores, runDailyChecks } from "./maintenance";
import { matchRoute, navigate, setRouteParams, usePath } from "./router";
import { seedSampleData } from "./sample";
import { ShellContext } from "./shell";

type Phase =
  | { name: "loading"; text: string }
  | { name: "folder" }
  | { name: "login"; backend: Backend; state: RegistryState; code: string }
  | { name: "ready"; backend: Backend; session: Session };

function identityOf(s: Session): Identity | null {
  const a = account(s.noreg);
  return a ? { noreg: a.noreg, name: a.name, role: a.role, superadmin: a.superadmin } : null;
}

export function App() {
  const [phase, setPhase] = useState<Phase>({ name: "loading", text: "Membuka CAMP Lite…" });
  const [report, setReport] = useState<LoadReport | null>(null);
  const [error, setError] = useState("");
  const [, setRegVersion] = useState(0);

  const fail = useCallback((err: unknown, back: Phase = { name: "folder" }) => {
    if ((err as DOMException)?.name === "AbortError") return;
    setError(err instanceof Error ? err.message : String(err));
    setPhase(back);
  }, []);

  const enter = useCallback(async (b: Backend, s: Session) => {
    const who = identityOf(s);
    if (!who) throw new Error("Akun tidak ditemukan.");
    setPhase({ name: "loading", text: `Memuat data sebagai ${who.name}…` });
    const r = await loadAll(b, who, s.signKey);
    await loadStores();
    setReport(r);
    setPhase({ name: "ready", backend: b, session: s });
    if (b.kind !== "ro" && (who.role === "admin" || who.role === "hr")) void runDailyChecks();
  }, []);

  /** A folder is open: what does its users.json say? */
  const toLogin = useCallback(
    async (b: Backend, remembered?: Session | null) => {
      setError("");
      setPhase({ name: "loading", text: `Membaca folder ${b.label}…` });
      try {
        const state = await readRegistry(b, b.kind !== "memory");
        if (state.kind === "ok" && sessionValid(remembered ?? null)) {
          await enter(b, remembered!);
          return;
        }
        setPhase({ name: "login", backend: b, state, code: state.kind === "ok" ? state.code : "" });
      } catch (err) {
        fail(err);
      }
    },
    [enter, fail]
  );

  // Reopen the folder used last time when the browser still allows it, and
  // the session when it is still valid.
  useEffect(() => {
    (async () => {
      const handle = hasDirectoryPicker() ? await rememberedHandle() : null;
      if (handle && (await ensurePermission(handle, false))) {
        await toLogin(handleBackend(handle), await rememberedSession());
      } else setPhase({ name: "folder" });
    })();
  }, [toLogin]);

  if (phase.name === "loading") return <Splash text={phase.text} />;

  if (phase.name === "folder") {
    return (
      <FolderStep
        error={error}
        onOpen={async (how, files) => {
          setError("");
          try {
            if (how === "folder" || how === "pick-other") {
              const remembered = how === "folder" ? await rememberedHandle() : null;
              const handle =
                remembered && (await ensurePermission(remembered, true).catch(() => false)) ? remembered : await pickDirectory();
              if (!(await ensurePermission(handle, true))) throw new Error("Izin edit folder tidak diberikan.");
              await rememberHandle(handle);
              await toLogin(handleBackend(handle), await rememberedSession());
            } else if (how === "readonly" && files) {
              await toLogin(fileListBackend(files));
            } else if (how === "sample") {
              setPhase({ name: "loading", text: "Menyiapkan data contoh…" });
              const b = memoryBackend();
              await seedSampleData(b);
              await toLogin(b);
            }
          } catch (err) {
            fail(err);
          }
        }}
      />
    );
  }

  if (phase.name === "login") {
    const { backend: b, state } = phase;
    return (
      <LoginStep
        backend={b}
        state={state}
        code={phase.code}
        error={error}
        onBack={() => {
          setError("");
          setPhase({ name: "folder" });
        }}
        onLogin={async (noreg, password) => {
          setError("");
          try {
            const s = await login(noreg, password, (n) => selfCredOf(b, n));
            if (b.kind !== "memory") await rememberSession(s);
            await enter(b, s);
          } catch (err) {
            setError(err instanceof Error ? err.message : String(err));
          }
        }}
        onCreate={async (first) => {
          setError("");
          try {
            await createRegistry(b, first);
            const s = await login(first.noreg, first.password, async () => null);
            await rememberSession(s);
            await enter(b, s);
          } catch (err) {
            setError(err instanceof Error ? err.message : String(err));
          }
        }}
      />
    );
  }

  const { backend, session } = phase;
  const identity = identityOf(session);
  if (!identity) return <Splash text="Akun tidak ditemukan." />;
  return (
    <Shell
      identity={identity}
      session={session}
      backend={backend}
      report={report}
      onReload={async () => {
        await flush();
        const state = await readRegistry(backend, backend.kind !== "memory");
        if (state.kind !== "ok") {
          pushToast(state.kind === "bad" ? state.message : "users.json tidak ditemukan.", "error");
          return;
        }
        if (!sessionValid(session)) {
          pushToast("Akun Anda diubah superadmin (dinonaktifkan atau password di-reset). Silakan login lagi.", "error");
          await rememberSession(null);
          setPhase({ name: "login", backend, state, code: state.code });
          return;
        }
        const who = identityOf(session)!;
        const r = await loadAll(backend, who, session.signKey);
        setReport(r);
        setRegVersion((n) => n + 1);
        refetchStores();
      }}
    />
  );
}

// ---------------------------------------------------------------------------
// Start screens: choose the folder, then log in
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

function StartCard({ children }: { children: ReactNode }) {
  return (
    <div className="relative flex min-h-screen items-center justify-center overflow-hidden bg-slate-50 px-4 py-10 dark:bg-slate-950">
      <div className="pointer-events-none absolute -left-24 -top-24 h-72 w-72 rounded-full bg-blue-400/20 blur-3xl" />
      <div className="pointer-events-none absolute -bottom-24 -right-24 h-72 w-72 rounded-full bg-amber-400/20 blur-3xl" />
      <div className="relative w-full max-w-md rounded-2xl border border-slate-200/80 bg-white/90 p-7 shadow-xl shadow-slate-200/60 backdrop-blur-sm dark:border-slate-800 dark:bg-slate-900/90 dark:shadow-none">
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
        {children}
      </div>
    </div>
  );
}

function ErrorBox({ text }: { text: string }) {
  if (!text) return null;
  return <p className="rounded-xl bg-red-50 px-3 py-2 text-xs text-red-700 dark:bg-red-500/10 dark:text-red-300">{text}</p>;
}

type OpenHow = "folder" | "pick-other" | "readonly" | "sample";

function FolderStep({ error, onOpen }: { error: string; onOpen: (how: OpenHow, files?: FileList) => void }) {
  const [hasRemembered, setHasRemembered] = useState(false);
  const fileInput = useRef<HTMLInputElement>(null);
  const canWrite = hasDirectoryPicker();

  useEffect(() => {
    if (canWrite) void rememberedHandle().then((h) => setHasRemembered(Boolean(h)));
  }, [canWrite]);

  return (
    <StartCard>
      <div className="space-y-4">
        {canWrite ? (
          <div className="space-y-2">
            <Button variant="primary" className="w-full" onClick={() => onOpen("folder")}>
              <FolderOpen size={16} aria-hidden /> {hasRemembered ? "Buka folder data" : "Pilih folder data"}
            </Button>
            {hasRemembered && (
              <button
                type="button"
                onClick={() => onOpen("pick-other")}
                className="w-full text-center text-xs font-medium text-blue-700 hover:underline dark:text-blue-300"
              >
                Pilih folder lain
              </button>
            )}
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Pilih folder <b>CAMP Data</b> di OneDrive (yang muncul di File Explorer), lalu izinkan <b>lihat dan edit</b>.
              Setelah itu login dengan Noreg dan password dari superadmin.
            </p>
          </div>
        ) : (
          <div className="rounded-xl border border-amber-200 bg-amber-50 p-3 text-xs text-amber-800 dark:border-amber-500/30 dark:bg-amber-500/10 dark:text-amber-200">
            Browser ini tidak bisa menyimpan ke folder (butuh Edge/Chrome di laptop, dan file dibuka langsung, bukan di dalam
            halaman lain). Data tetap bisa dilihat.
          </div>
        )}
        <div className="grid gap-2 sm:grid-cols-2">
          <Button variant="secondary" onClick={() => fileInput.current?.click()}>
            <Eye size={15} aria-hidden /> Buka folder (lihat saja)
          </Button>
          <Button variant="secondary" onClick={() => onOpen("sample")}>
            <FlaskConical size={15} aria-hidden /> Coba data contoh
          </Button>
        </div>
        <input
          ref={fileInput}
          type="file"
          className="hidden"
          {...({ webkitdirectory: "", directory: "" } as object)}
          multiple
          onChange={(e) => e.target.files && e.target.files.length > 0 && onOpen("readonly", e.target.files)}
        />
        <ErrorBox text={error} />
      </div>
    </StartCard>
  );
}

function LoginStep({
  backend,
  state,
  code,
  error,
  onBack,
  onLogin,
  onCreate,
}: {
  backend: Backend;
  state: RegistryState;
  code: string;
  error: string;
  onBack: () => void;
  onLogin: (noreg: string, password: string) => Promise<void>;
  onCreate: (first: NewAccount) => Promise<void>;
}) {
  const [noreg, setNoreg] = useState("");
  const [name, setName] = useState("");
  const [password, setPassword] = useState("");
  const [again, setAgain] = useState("");
  const [busy, setBusy] = useState(false);
  const [localError, setLocalError] = useState("");

  const folderLine = (
    <div className="mb-4 flex items-center justify-between gap-2 rounded-xl bg-slate-50 px-3 py-2 text-xs text-slate-600 dark:bg-slate-800/60 dark:text-slate-300">
      <span className="flex min-w-0 items-center gap-1.5">
        <HardDrive size={13} aria-hidden className="shrink-0" />
        <span className="truncate font-medium">{backend.label}</span>
        {code && <span className="shrink-0 text-slate-500">· kode {code}</span>}
      </span>
      <button type="button" onClick={onBack} className="shrink-0 font-medium text-blue-700 hover:underline dark:text-blue-300">
        Ganti folder
      </button>
    </div>
  );

  async function run(fn: () => Promise<void>) {
    setBusy(true);
    try {
      await fn();
    } finally {
      setBusy(false);
    }
  }

  if (state.kind === "bad") {
    return (
      <StartCard>
        {folderLine}
        <ErrorBox text={state.message} />
      </StartCard>
    );
  }

  if (state.kind === "missing") {
    if (backend.kind !== "rw" || state.signed) {
      return (
        <StartCard>
          {folderLine}
          <ErrorBox
            text={
              state.signed
                ? "Daftar pengguna (users.json) di folder ini hilang. Pulihkan lewat Version history / Recycle bin di OneDrive atau SharePoint."
                : "Folder ini belum disiapkan. Superadmin perlu membukanya dulu dengan Edge/Chrome (Pilih folder data)."
            }
          />
        </StartCard>
      );
    }
    return (
      <StartCard>
        {folderLine}
        <form
          className="space-y-3"
          onSubmit={(e) => {
            e.preventDefault();
            setLocalError("");
            if (!normNoreg(noreg) || !name.trim()) return setLocalError("Isi Noreg dan nama.");
            const p = passwordProblem(password);
            if (p) return setLocalError(p);
            if (password !== again) return setLocalError("Ulangi password dengan sama persis.");
            void run(() => onCreate({ noreg, name, password, role: "admin", superadmin: true }));
          }}
        >
          <div>
            <h1 className="flex items-center gap-1.5 text-base font-semibold text-slate-800 dark:text-slate-100">
              <ShieldCheck size={17} aria-hidden className="text-violet-600" /> Siapkan folder: akun superadmin
            </h1>
            <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
              Folder ini belum punya daftar pengguna. Akun pertama menjadi <b>superadmin</b>: hanya superadmin yang bisa membuat
              akun lain dan menentukan perannya.
              {state.legacy > 0 && ` ${state.legacy} file input lama (tanpa login) tidak akan dipakai.`}
            </p>
          </div>
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label="Noreg">
              <Input value={noreg} onChange={(e) => setNoreg(e.target.value)} autoFocus autoComplete="username" />
            </Field>
            <Field label="Nama">
              <Input value={name} onChange={(e) => setName(e.target.value)} />
            </Field>
          </div>
          <Field label="Password">
            <Input type="password" value={password} onChange={(e) => setPassword(e.target.value)} autoComplete="new-password" />
          </Field>
          <Field label="Ulangi password">
            <Input type="password" value={again} onChange={(e) => setAgain(e.target.value)} autoComplete="new-password" />
          </Field>
          <p className="text-xs text-slate-500">Minimal 8 karakter, berisi huruf dan angka. Simpan baik-baik.</p>
          <ErrorBox text={localError || error} />
          <Button type="submit" variant="primary" className="w-full" disabled={busy}>
            {busy ? "Menyiapkan…" : "Buat akun superadmin & masuk"}
          </Button>
        </form>
      </StartCard>
    );
  }

  return (
    <StartCard>
      {folderLine}
      <form
        className="space-y-3"
        onSubmit={(e) => {
          e.preventDefault();
          if (!noreg.trim() || !password) return;
          void run(() => onLogin(noreg, password));
        }}
      >
        <Field label="Noreg">
          <Input value={noreg} onChange={(e) => setNoreg(e.target.value)} autoFocus autoComplete="username" />
        </Field>
        <Field label="Password">
          <Input type="password" value={password} onChange={(e) => setPassword(e.target.value)} autoComplete="current-password" />
        </Field>
        <ErrorBox text={error} />
        <Button type="submit" variant="primary" className="w-full" disabled={busy || !noreg.trim() || !password}>
          <LogIn size={16} aria-hidden /> {busy ? "Memeriksa…" : "Masuk"}
        </Button>
        {backend.kind === "ro" && (
          <p className="text-xs text-amber-700 dark:text-amber-300">
            Mode lihat saja: data bisa dilihat, perubahan tidak disimpan.
          </p>
        )}
        {backend.kind === "memory" ? (
          <div className="rounded-xl border border-violet-200 bg-violet-50 p-3 text-xs text-violet-800 dark:border-violet-500/30 dark:bg-violet-500/10 dark:text-violet-200">
            <b>Akun contoh</b> (password <code>{SAMPLE_PASSWORD}</code>):
            <div className="mt-1.5 flex flex-wrap gap-1.5">
              {SAMPLE_ACCOUNTS.map((a) => (
                <button
                  key={a.noreg}
                  type="button"
                  onClick={() => {
                    setNoreg(a.noreg);
                    setPassword(SAMPLE_PASSWORD);
                  }}
                  className="rounded-lg bg-white px-2 py-1 font-medium text-violet-800 shadow-sm hover:bg-violet-100 dark:bg-slate-900 dark:text-violet-200"
                >
                  {a.noreg} · {a.superadmin ? "Superadmin" : ROLE_LABEL[a.role]}
                </button>
              ))}
            </div>
          </div>
        ) : (
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Belum punya akun atau lupa password? Hubungi superadmin CAMP.
          </p>
        )}
      </form>
    </StartCard>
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
  { pattern: "/users", render: () => <UsersPage /> },
  { pattern: "/akun", render: () => <MyAccountPage /> },
];

/** Same gate as each page.tsx: guests see the Dashboard only; Upload,
 * Handover and Log Error are admin's. Pengguna is the superadmin's. */
function allowed(who: Identity, path: string): boolean {
  if (path === "/data" || path === "/akun") return true;
  if (path === "/users") return who.superadmin;
  if (path.startsWith("/handover")) return who.role === "admin";
  return canAccessModule(who.role, path);
}

function Shell({
  identity,
  session,
  backend,
  report,
  onReload,
}: {
  identity: Identity;
  session: Session;
  backend: Backend;
  report: LoadReport | null;
  onReload: () => Promise<void>;
}) {
  const path = usePath();
  const lastUsersStamp = useRef<number | undefined>(undefined);

  useEffect(() => {
    if (!allowed(identity, path) || !ROUTES.some((r) => matchRoute(r.pattern, path))) navigate("/dashboard", true);
  }, [identity, path]);

  // Pick up other people's changes while the page is open.
  useEffect(() => {
    if (backend.kind !== "rw") return;
    const t = setInterval(async () => {
      if (document.visibilityState !== "visible") return;
      const usersStamp = (await backend.list(DATA_DIR).catch(() => [])).find((f) => f.path === USERS_FILE)?.lastModified;
      const usersChanged = usersStamp !== undefined && usersStamp !== lastUsersStamp.current;
      lastUsersStamp.current = usersStamp;
      if (usersChanged || (await folderChanged().catch(() => false))) {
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
    <ShellContext.Provider value={{ report, backend, identity, session, reload: onReload }}>
      <RoleProvider role={identity.role}>
        <MpProfileProvider>
          <ToastHost />
          <NavTracker />
          <Sidebar role={identity.role} email={`${identity.name} · ${identity.noreg}`} />
          <div className="flex min-h-screen flex-col md:pl-64">
            <MobileNav role={identity.role} />
            <main className="flex-1 p-4 md:p-8">
              <LiteBar backend={backend} identity={identity} onReload={onReload} />
              <PageBoundary key={path}>{allowed(identity, path) ? page : null}</PageBoundary>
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

function LiteBar({ backend, identity, onReload }: { backend: Backend; identity: Identity; onReload: () => Promise<void> }) {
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
      <div className="flex flex-wrap items-center gap-3">
        {identity.superadmin && (
          <a href="#/users" className="flex items-center gap-1 font-medium text-violet-700 hover:underline dark:text-violet-300">
            <Users size={13} aria-hidden /> Pengguna
          </a>
        )}
        <a href="#/akun" className="flex items-center gap-1 font-medium text-slate-600 hover:text-blue-700 dark:text-slate-300">
          <UserRound size={13} aria-hidden /> Akun saya
        </a>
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
                <li key={p.noreg} className="flex items-center justify-between gap-3 py-2">
                  <span className="font-medium text-slate-700 dark:text-slate-200">
                    {p.user}{" "}
                    <span className="text-xs text-slate-500">
                      · {p.noreg} · {ROLE_LABEL[p.role] ?? p.role}
                    </span>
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
          {report && report.rejected.length > 0 && (
            <p className="mt-3 text-xs text-red-700">
              Ditolak (tanda tangan/peran/isi tidak cocok, kemungkinan diedit manual): {report.rejected.join("; ")}
            </p>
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
   ├─ users.json  daftar pengguna (diatur superadmin)
   ├─ events/   input tiap orang (<noreg>.json, bertanda tangan)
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
