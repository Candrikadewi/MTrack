-- migration_18: rencana Kaizen (jumlah dulu, nama menyusul)
--
-- A Kaizen can now be saved with its plan only — how many MP per shop,
-- status MP, activity and release date — and the names added later, the
-- same way Takt Down already works. Until a slot has a name it counts as
-- potential supply ("need name") and is never offered for a demand.
--
--   * kaizen_plans — one Kaizen: its labor group (A/F or B/C), plan rows,
--     the people named so far and the Supply Pool entries they produced.
--     Everyone signed in reads; admin writes (same as takt_cases).
--   * apply_changes learns the new table.
--
-- Kaizen entered before this keep working as they are.
-- Run after migration_17. Safe to run more than once.

create table if not exists kaizen_plans (
  id uuid primary key default gen_random_uuid(),
  labor_group text not null check (labor_group in ('A/F', 'B/C')),
  plan_rows jsonb not null default '[]',
  released_persons jsonb not null default '[]',
  released_pool_ids jsonb not null default '[]',
  created_at timestamptz not null default now()
);

alter table kaizen_plans enable row level security;

drop policy if exists "kaizen_plans: read all authenticated" on kaizen_plans;
create policy "kaizen_plans: read all authenticated" on kaizen_plans for select using (auth.uid() is not null);
drop policy if exists "kaizen_plans: admin writes" on kaizen_plans;
create policy "kaizen_plans: admin writes" on kaizen_plans for insert with check (my_role() = 'admin');
drop policy if exists "kaizen_plans: admin updates" on kaizen_plans;
create policy "kaizen_plans: admin updates" on kaizen_plans for update using (my_role() = 'admin') with check (my_role() = 'admin');
drop policy if exists "kaizen_plans: admin deletes" on kaizen_plans;
create policy "kaizen_plans: admin deletes" on kaizen_plans for delete using (my_role() = 'admin');

do $$
begin
  if not exists (
    select 1 from pg_publication_tables where pubname = 'supabase_realtime' and tablename = 'kaizen_plans'
  ) and exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    alter publication supabase_realtime add table kaizen_plans;
  end if;
end $$;

create or replace function apply_changes(ops jsonb)
returns void
language plpgsql
security invoker
set search_path = public
as $$
declare
  allowed constant text[] := array[
    'zpar_snapshots', 'vokasi_records', 'pkwt_reviews', 'demands', 'projects',
    'takt_cases', 'util_pool', 'handover_forms', 'column_decisions', 'value_mappings',
    'kaizen_plans'
  ];
  op jsonb;
  tbl text;
  kind text;
  data jsonb;
  bad_cols text;
  cols text;
  sets text;
  affected int;
begin
  if jsonb_typeof(ops) <> 'array' then
    raise exception 'apply_changes: ops must be an array';
  end if;

  for op in select value from jsonb_array_elements(ops) loop
    tbl := op->>'table';
    kind := op->>'op';
    if not (tbl = any(allowed)) then
      raise exception 'apply_changes: unknown table %', tbl;
    end if;

    if kind = 'delete' then
      execute format('delete from %I where id = ($1)::uuid', tbl) using op->>'id';
      continue;
    end if;

    data := case when kind = 'update' then op->'patch' else op->'row' end;
    if jsonb_typeof(data) <> 'object' then
      raise exception 'apply_changes: % on % needs an object', kind, tbl;
    end if;

    -- A field the table doesn't have is an error, the same as a direct
    -- write — usually a migration that hasn't been run yet.
    select string_agg(k, ', ') into bad_cols
    from jsonb_object_keys(data) k
    where not exists (
      select 1 from information_schema.columns c
      where c.table_schema = 'public' and c.table_name = tbl and c.column_name = k
    );
    if bad_cols is not null then
      raise exception 'apply_changes: % has no column %', tbl, bad_cols;
    end if;

    select string_agg(quote_ident(k), ', ') into cols from jsonb_object_keys(data) k;

    if kind in ('insert', 'upsert') then
      execute format(
        'insert into %1$I (%2$s) select %2$s from jsonb_populate_record(null::%1$I, $1)%3$s',
        tbl,
        cols,
        case
          when kind = 'upsert' then
            ' on conflict (id) do update set ('
            || cols || ') = row(' || (select string_agg('excluded.' || quote_ident(k), ', ') from jsonb_object_keys(data) k) || ')'
          else ''
        end
      ) using data;
    elsif kind = 'update' then
      if cols is null then
        continue;
      end if;
      execute format(
        'update %1$I set (%2$s) = (select %2$s from jsonb_populate_record(null::%1$I, $1)) where id = ($2)::uuid',
        tbl,
        cols
      ) using data, op->>'id';
      get diagnostics affected = row_count;
      if affected = 0 then
        raise exception 'apply_changes: % % not found or not permitted', tbl, op->>'id';
      end if;
    else
      raise exception 'apply_changes: unknown op %', kind;
    end if;
  end loop;
end;
$$;

grant execute on function apply_changes(jsonb) to authenticated;

insert into app_migrations (name) values ('migration_18') on conflict (name) do nothing;
