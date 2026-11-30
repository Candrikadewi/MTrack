-- migration_17: catatan penolakan kandidat (Profil MP)
--
-- When a shop or PAD (admin) turns down the candidate proposed for a
-- demand, the refusal is recorded against the person: which department
-- refused them, when, who, for which demand, and why. The MP profile shows
-- it, and the Demand page warns when the same person is proposed to that
-- department again. It is a warning only — they can still be proposed, with
-- a note saying why (demands.candidate_note).
--
--   * candidate_rejections — one row per refusal. Read by admin, HR and
--     shop (not guest); written only through reject_demand_candidate.
--     Admin can delete a row entered by mistake.
--   * reject_demand_candidate(...) — records the refusal and takes the
--     candidate off the demand in one go; a Supply Pool candidate goes back
--     to Open.
--   * set_candidate_note(...) — why a previously refused candidate is being
--     proposed again. Kept with the candidate's noreg, so it no longer shows
--     once the candidate changes.
--
-- Run after migration_16. Safe to run more than once.

create table if not exists candidate_rejections (
  id uuid primary key default gen_random_uuid(),
  noreg text not null,
  nama text not null default '',
  div text not null default '',
  dept text not null,
  demand_id uuid,
  demand_origin text not null default '', -- demands.origin_type at the time
  reason text not null,
  note text not null default '',
  rejected_by uuid,
  rejected_by_name text not null default '',
  rejected_by_role text not null default '',
  created_at timestamptz not null default now()
);

create index if not exists candidate_rejections_noreg on candidate_rejections (noreg);

alter table candidate_rejections enable row level security;

drop policy if exists "candidate_rejections: staff reads" on candidate_rejections;
create policy "candidate_rejections: staff reads"
  on candidate_rejections for select
  using (my_role() in ('admin', 'hr', 'shop'));

drop policy if exists "candidate_rejections: admin deletes" on candidate_rejections;
create policy "candidate_rejections: admin deletes"
  on candidate_rejections for delete
  using (my_role() = 'admin');

do $$
begin
  if not exists (
    select 1 from pg_publication_tables where pubname = 'supabase_realtime' and tablename = 'candidate_rejections'
  ) and exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    alter publication supabase_realtime add table candidate_rejections;
  end if;
end $$;

alter table demands add column if not exists candidate_note text not null default '';
alter table demands add column if not exists candidate_note_noreg text not null default '';

-- ---------------------------------------------------------------------------

create or replace function reject_demand_candidate(
  p_demand_id uuid,
  p_reason text,
  p_note text
)
returns void
language plpgsql security definer
set search_path = public
as $$
declare
  v_role text := my_role();
  v_demand demands%rowtype;
  v_name text;
begin
  if v_role is null or v_role not in ('admin', 'shop') then
    raise exception 'Not permitted: role % cannot reject a candidate', coalesce(v_role, 'none');
  end if;
  if coalesce(trim(p_reason), '') = '' then
    raise exception 'Alasan penolakan wajib diisi';
  end if;

  select * into v_demand from demands where id = p_demand_id for update;
  if not found then
    raise exception 'Demand not found';
  end if;
  if v_demand.replacement_noreg = '' then
    raise exception 'Demand ini belum punya kandidat';
  end if;
  if v_demand.shop_confirmed_date is not null then
    raise exception 'Kandidat sudah diterima shop — batalkan konfirmasi shop dulu';
  end if;

  select coalesce(nullif(display_name, ''), email, '') into v_name from profiles where id = auth.uid();

  insert into candidate_rejections (
    noreg, nama, div, dept, demand_id, demand_origin, reason, note,
    rejected_by, rejected_by_name, rejected_by_role
  ) values (
    v_demand.replacement_noreg,
    v_demand.replacement_nama,
    v_demand.div,
    v_demand.dept,
    v_demand.id,
    v_demand.origin_type,
    trim(p_reason),
    coalesce(trim(p_note), ''),
    auth.uid(),
    coalesce(v_name, ''),
    v_role
  );

  -- A Supply Pool candidate goes back to Open.
  update util_pool
  set status = 'Open', action_note = ''
  where noreg = v_demand.replacement_noreg and status = 'Assigned';

  update demands
  set replacement_noreg = '',
      replacement_nama = '',
      replacement_dept = '',
      replacement_batch = '',
      replacement_tgl_masuk = null,
      replacement_employment_status = '',
      fs_status = '',
      fulfillment_confirmed_date = null,
      candidate_note = '',
      candidate_note_noreg = '',
      status = 'Open'
  where id = p_demand_id;
end;
$$;

grant execute on function reject_demand_candidate(uuid, text, text) to authenticated;

-- ---------------------------------------------------------------------------

create or replace function set_candidate_note(
  p_demand_id uuid,
  p_noreg text,
  p_note text
)
returns void
language plpgsql security definer
set search_path = public
as $$
declare
  v_role text := my_role();
begin
  if v_role is null or v_role not in ('admin', 'shop') then
    raise exception 'Not permitted: role % cannot change a candidate note', coalesce(v_role, 'none');
  end if;
  update demands
  set candidate_note = coalesce(trim(p_note), ''),
      candidate_note_noreg = case when coalesce(trim(p_note), '') = '' then '' else coalesce(p_noreg, '') end
  where id = p_demand_id;
  if not found then
    raise exception 'Demand not found';
  end if;
end;
$$;

grant execute on function set_candidate_note(uuid, text, text) to authenticated;

insert into app_migrations (name) values ('migration_17') on conflict (name) do nothing;
