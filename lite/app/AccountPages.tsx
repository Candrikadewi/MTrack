// Account screens of CAMP Lite: the superadmin's user list (/users) and
// each person's own account (/akun).
import { useContext, useMemo, useState, type FormEvent } from "react";
import { KeyRound, Plus, ShieldCheck, UserCog, Wand2 } from "lucide-react";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import { Field, Input, Select } from "@/components/ui/Form";
import { Modal } from "@/components/ui/Modal";
import { TableWrap, Td, Th } from "@/components/ui/Table";
import type { Role } from "@/lib/roles";
import { pushToast } from "@/lib/toast";
import {
  addAccount,
  changeAccount,
  changeOwnPassword,
  needsMyPassword,
  normNoreg,
  passwordProblem,
  registry,
  type Account,
} from "./accounts";
import { ROLE_OPTIONS } from "./identity";
import { saveOwnAuth, selfCredOf } from "./localdb";
import { ShellContext } from "./shell";

export const ROLE_LABEL: Record<string, string> = { admin: "Admin / PAD", hr: "HR", shop: "Shop", guest: "Guest" };

function message(err: unknown): string {
  return err instanceof Error ? err.message : String(err);
}

/** A readable random password: 3 letters-digits groups. */
function suggestPassword(): string {
  const chars = "abcdefghjkmnpqrstuvwxyzABCDEFGHJKMNPQRSTUVWXYZ23456789";
  const pick = (n: number) => Array.from(crypto.getRandomValues(new Uint8Array(n)), (b) => chars[b % chars.length]).join("");
  let pw = "";
  do pw = `${pick(4)}-${pick(4)}-${pick(4)}`;
  while (passwordProblem(pw));
  return pw;
}

function ErrorText({ text }: { text: string }) {
  if (!text) return null;
  return <p className="rounded-xl bg-red-50 px-3 py-2 text-xs text-red-700 dark:bg-red-500/10 dark:text-red-300">{text}</p>;
}

// ---------------------------------------------------------------------------
// /users — superadmin only
// ---------------------------------------------------------------------------

type Editing = { mode: "add" } | { mode: "edit"; account: Account };

export function UsersPage() {
  const { backend, session, identity, reload } = useContext(ShellContext);
  const [editing, setEditing] = useState<Editing | null>(null);
  const [query, setQuery] = useState("");
  const reg = registry();
  const accounts = useMemo(
    () =>
      (reg?.accounts ?? [])
        .filter((a) => a.active || a.noreg !== "SEED")
        .filter((a) => {
          const q = query.trim().toLowerCase();
          return !q || a.noreg.toLowerCase().includes(q) || a.name.toLowerCase().includes(q);
        })
        .sort((a, b) => Number(b.active) - Number(a.active) || a.noreg.localeCompare(b.noreg)),
    [reg, query]
  );
  const readOnly = backend?.kind === "ro";

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold text-slate-800 dark:text-slate-100">Pengguna</h1>
          <p className="text-sm text-slate-600 dark:text-slate-400">
            Hanya akun di sini yang bisa masuk ke CAMP Lite. Login memakai Noreg dan password; peran menentukan menu yang bisa
            dibuka.
          </p>
        </div>
        <Button variant="primary" disabled={readOnly} onClick={() => setEditing({ mode: "add" })}>
          <Plus size={16} aria-hidden /> Tambah pengguna
        </Button>
      </div>

      <Card
        title={`${reg?.accounts.filter((a) => a.active).length ?? 0} akun aktif`}
        subtitle={reg ? `Terakhir diubah ${new Date(reg.updated).toLocaleString("id-ID")} oleh ${reg.updatedBy}` : undefined}
        action={
          <div className="w-56">
            <Input placeholder="Cari Noreg / nama" value={query} onChange={(e) => setQuery(e.target.value)} />
          </div>
        }
      >
        <TableWrap>
          <thead>
            <tr>
              <Th>Noreg</Th>
              <Th>Nama</Th>
              <Th>Peran</Th>
              <Th>Status</Th>
              <Th>Dibuat</Th>
              <Th className="text-right">Aksi</Th>
            </tr>
          </thead>
          <tbody>
            {accounts.map((a) => (
              <tr key={a.noreg}>
                <Td className="font-medium">{a.noreg}</Td>
                <Td>
                  {a.name}
                  {a.noreg === identity?.noreg && <span className="ml-1.5 text-xs text-slate-500">(Anda)</span>}
                </Td>
                <Td>
                  <span className="flex items-center gap-1.5">
                    {ROLE_LABEL[a.role]}
                    {a.superadmin && <Badge tone="violet">Superadmin</Badge>}
                  </span>
                </Td>
                <Td>{a.active ? <Badge tone="green">Aktif</Badge> : <Badge tone="slate">Nonaktif</Badge>}</Td>
                <Td className="text-xs text-slate-500">
                  {new Date(a.created).toLocaleDateString("id-ID")} · {a.createdBy}
                </Td>
                <Td className="text-right">
                  <Button
                    size="sm"
                    variant="secondary"
                    disabled={readOnly}
                    onClick={() => setEditing({ mode: "edit", account: a })}
                  >
                    <UserCog size={13} aria-hidden /> Ubah
                  </Button>
                </Td>
              </tr>
            ))}
          </tbody>
        </TableWrap>
        <p className="mt-4 text-xs text-slate-500 dark:text-slate-400">
          Berikan password awal ke orangnya langsung (bukan lewat folder). Mereka bisa menggantinya sendiri di menu{" "}
          <b>Akun saya</b>. Password yang lupa cukup di-reset di sini.
        </p>
      </Card>

      {editing && backend && session && (
        <AccountForm
          key={editing.mode === "edit" ? editing.account.noreg : "add"}
          editing={editing}
          onClose={() => setEditing(null)}
          onSave={async (values) => {
            const self = await selfCredOf(backend, session.noreg);
            if (editing.mode === "add") {
              await addAccount(backend, session, values.account, values.myPassword, self);
              pushToast(`Akun ${normNoreg(values.account.noreg)} dibuat.`, "success");
            } else {
              await changeAccount(backend, session, editing.account.noreg, values.change, values.myPassword, self);
              pushToast(`Akun ${editing.account.noreg} diperbarui.`, "success");
            }
            setEditing(null);
            await reload();
          }}
        />
      )}
    </div>
  );
}

interface FormValues {
  account: { noreg: string; name: string; role: Role; superadmin: boolean; password: string };
  change: { name?: string; role?: Role; superadmin?: boolean; active?: boolean; password?: string };
  myPassword: string;
}

function AccountForm({
  editing,
  onClose,
  onSave,
}: {
  editing: Editing;
  onClose: () => void;
  onSave: (v: FormValues) => Promise<void>;
}) {
  const target = editing.mode === "edit" ? editing.account : null;
  const [noreg, setNoreg] = useState(target?.noreg ?? "");
  const [name, setName] = useState(target?.name ?? "");
  const [role, setRole] = useState<Role>(target?.role ?? "hr");
  const [superadmin, setSuperadmin] = useState(target?.superadmin ?? false);
  const [active, setActive] = useState(target?.active ?? true);
  const [reset, setReset] = useState(!target);
  const [password, setPassword] = useState(target ? "" : suggestPassword());
  const [myPassword, setMyPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const change = {
    name: name !== target?.name ? name : undefined,
    role: role !== target?.role ? role : undefined,
    superadmin: superadmin !== target?.superadmin ? superadmin : undefined,
    active: active !== target?.active ? active : undefined,
    password: reset ? password : undefined,
  };
  const askMine = needsMyPassword(target ? change : { superadmin, password }, target);
  const mustReset = Boolean(target && superadmin && !target.superadmin);

  async function submit(e: FormEvent) {
    e.preventDefault();
    setError("");
    if (!target && !normNoreg(noreg)) return setError("Noreg wajib diisi.");
    if (!name.trim()) return setError("Nama wajib diisi.");
    if (mustReset && !reset) return setError("Untuk menjadikan superadmin, set juga password baru untuk akun ini.");
    if (reset) {
      const p = passwordProblem(password);
      if (p) return setError(p);
    }
    if (askMine && !myPassword) return setError("Masukkan password Anda untuk konfirmasi.");
    setBusy(true);
    try {
      await onSave({ account: { noreg, name, role, superadmin, password }, change, myPassword });
    } catch (err) {
      setError(message(err));
    } finally {
      setBusy(false);
    }
  }

  return (
    <Modal open onClose={onClose} title={target ? `Ubah akun ${target.noreg}` : "Tambah pengguna"}>
      <form onSubmit={submit} className="space-y-4">
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="Noreg">
            <Input
              value={noreg}
              onChange={(e) => setNoreg(e.target.value)}
              disabled={Boolean(target)}
              placeholder="mis. 1234567"
              data-autofocus={!target || undefined}
            />
          </Field>
          <Field label="Nama">
            <Input value={name} onChange={(e) => setName(e.target.value)} placeholder="Nama lengkap" />
          </Field>
        </div>
        <Field label="Peran">
          <Select value={superadmin ? "admin" : role} disabled={superadmin} onChange={(e) => setRole(e.target.value as Role)}>
            {ROLE_OPTIONS.map((r) => (
              <option key={r.value} value={r.value}>
                {r.label} — {r.note}
              </option>
            ))}
          </Select>
        </Field>
        <label className="flex items-start gap-2 text-sm text-slate-700 dark:text-slate-200">
          <input type="checkbox" className="mt-0.5" checked={superadmin} onChange={(e) => setSuperadmin(e.target.checked)} />
          <span>
            <b>Superadmin</b>
            <span className="block text-xs text-slate-500">
              Admin / PAD yang juga bisa menambah pengguna, mengubah peran, dan me-reset password.
            </span>
          </span>
        </label>
        {target && (
          <label className="flex items-center gap-2 text-sm text-slate-700 dark:text-slate-200">
            <input type="checkbox" checked={active} onChange={(e) => setActive(e.target.checked)} />
            Akun aktif (bisa login)
          </label>
        )}
        {target && (
          <label className="flex items-center gap-2 text-sm text-slate-700 dark:text-slate-200">
            <input
              type="checkbox"
              checked={reset}
              onChange={(e) => {
                setReset(e.target.checked);
                if (e.target.checked && !password) setPassword(suggestPassword());
              }}
            />
            Reset password
          </label>
        )}
        {reset && (
          <Field label={target ? "Password baru" : "Password awal"}>
            <div className="flex gap-2">
              <Input value={password} onChange={(e) => setPassword(e.target.value)} className="font-mono" />
              <Button type="button" variant="secondary" onClick={() => setPassword(suggestPassword())} title="Buat password acak">
                <Wand2 size={15} aria-hidden />
              </Button>
            </div>
            <span className="mt-1 block text-xs text-slate-500">Minimal 8 karakter, berisi huruf dan angka.</span>
          </Field>
        )}
        {askMine && (
          <Field label="Password Anda (konfirmasi superadmin)">
            <Input
              type="password"
              value={myPassword}
              onChange={(e) => setMyPassword(e.target.value)}
              autoComplete="current-password"
            />
          </Field>
        )}
        <ErrorText text={error} />
        <div className="flex justify-end gap-2">
          <Button type="button" variant="secondary" onClick={onClose}>
            Batal
          </Button>
          <Button type="submit" variant="primary" disabled={busy}>
            {busy ? "Menyimpan…" : target ? "Simpan" : "Tambah"}
          </Button>
        </div>
      </form>
    </Modal>
  );
}

// ---------------------------------------------------------------------------
// /akun — everyone
// ---------------------------------------------------------------------------

export function MyAccountPage() {
  const { backend, session, identity } = useContext(ShellContext);
  const [oldPw, setOldPw] = useState("");
  const [newPw, setNewPw] = useState("");
  const [again, setAgain] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const readOnly = backend?.kind === "ro";

  async function submit(e: FormEvent) {
    e.preventDefault();
    setError("");
    const p = passwordProblem(newPw);
    if (p) return setError(p);
    if (newPw !== again) return setError("Ulangi password baru dengan sama persis.");
    if (!backend || !session) return;
    setBusy(true);
    try {
      const self = await selfCredOf(backend, session.noreg);
      const r = await changeOwnPassword(backend, session, oldPw, newPw, self);
      if (r.selfCred) await saveOwnAuth(r.selfCred);
      setOldPw("");
      setNewPw("");
      setAgain("");
      pushToast("Password diganti. Pakai password baru saat login berikutnya.", "success");
    } catch (err) {
      setError(message(err));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-xl font-bold text-slate-800 dark:text-slate-100">Akun saya</h1>
        <p className="text-sm text-slate-600 dark:text-slate-400">
          Data akun diatur superadmin; password bisa Anda ganti sendiri.
        </p>
      </div>
      <div className="grid gap-6 lg:grid-cols-2">
        <Card title="Profil">
          <dl className="grid grid-cols-[8rem_1fr] gap-y-2 text-sm">
            <dt className="text-slate-500">Noreg</dt>
            <dd className="font-medium text-slate-800 dark:text-slate-100">{identity?.noreg}</dd>
            <dt className="text-slate-500">Nama</dt>
            <dd className="text-slate-800 dark:text-slate-100">{identity?.name}</dd>
            <dt className="text-slate-500">Peran</dt>
            <dd className="flex items-center gap-1.5 text-slate-800 dark:text-slate-100">
              {ROLE_LABEL[identity?.role ?? "guest"]}
              {identity?.superadmin && (
                <Badge tone="violet">
                  <ShieldCheck size={11} aria-hidden className="mr-0.5 inline" /> Superadmin
                </Badge>
              )}
            </dd>
          </dl>
        </Card>
        <Card title="Ganti password">
          <form onSubmit={submit} className="space-y-3">
            <Field label="Password lama">
              <Input type="password" value={oldPw} onChange={(e) => setOldPw(e.target.value)} autoComplete="current-password" />
            </Field>
            <Field label="Password baru">
              <Input type="password" value={newPw} onChange={(e) => setNewPw(e.target.value)} autoComplete="new-password" />
            </Field>
            <Field label="Ulangi password baru">
              <Input type="password" value={again} onChange={(e) => setAgain(e.target.value)} autoComplete="new-password" />
            </Field>
            <ErrorText text={error} />
            {readOnly && <p className="text-xs text-amber-700">Mode lihat saja: password tidak bisa diganti.</p>}
            <Button type="submit" variant="primary" disabled={busy || readOnly}>
              <KeyRound size={15} aria-hidden /> {busy ? "Menyimpan…" : "Ganti password"}
            </Button>
          </form>
        </Card>
      </div>
    </div>
  );
}
