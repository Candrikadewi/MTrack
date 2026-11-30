-- migration_23: tandai activity Kaizen selesai (Admin dan Shop)
--
-- Kaizen Monitoring tracks each activity (a row of a Kaizen plan) against
-- its target date. When the activity is done, its actual finish date is
-- recorded on the row, and the MP it frees are released into the Supply
-- Pool on that date — until then they stay potential supply.
--
-- kaizen_plans is written by admin only, so Shop marks an activity done
-- through this function:
--
--   set_kaizen_row_done(plan, row, date) — sets (or, with null, clears)
--   the row's actual_date, and moves the release date of the row's MP
--   still Open in the Supply Pool to it (back to the target date when
--   cleared).
--
-- Run after migration_22. Safe to run more than once.

create or replace function set_kaizen_row_done(
  p_plan_id uuid,
  p_row_id text,
  p_actual_date date
)
returns void
language plpgsql security definer
set search_path = public
as $$
declare
  v_role text := my_role();
  v_plan kaizen_plans%rowtype;
  v_row jsonb;
  v_release date;
begin
  if v_role is null or v_role not in ('admin', 'shop') then
    raise exception 'Not permitted: role % cannot mark a Kaizen activity done', coalesce(v_role, 'none');
  end if;

  select * into v_plan from kaizen_plans where id = p_plan_id for update;
  if not found then
    raise exception 'Kaizen plan not found';
  end if;

  select r into v_row from jsonb_array_elements(v_plan.plan_rows) r where r->>'id' = p_row_id;
  if v_row is null then
    raise exception 'Kaizen activity not found';
  end if;

  update kaizen_plans
  set plan_rows = (
    select coalesce(jsonb_agg(
      case
        when r->>'id' <> p_row_id then r
        when p_actual_date is null then r - 'actual_date'
        else r || jsonb_build_object('actual_date', to_char(p_actual_date, 'YYYY-MM-DD'))
      end
      order by ord
    ), '[]'::jsonb)
    from jsonb_array_elements(v_plan.plan_rows) with ordinality as t(r, ord)
  )
  where id = p_plan_id;

  v_release := coalesce(p_actual_date, nullif(v_row->>'release_date', '')::date);
  if v_release is null then
    return;
  end if;

  update util_pool u
  set entered_pool_date = v_release
  where u.status = 'Open'
    and u.id::text in (select jsonb_array_elements_text(v_plan.released_pool_ids))
    and u.noreg in (
      select p->>'noreg'
      from jsonb_array_elements(v_plan.released_persons) p
      where p->>'plan_row_id' = p_row_id
         or (
           coalesce(p->>'plan_row_id', '') = ''
           and p->>'div' = v_row->>'division'
           and p->>'dept' = v_row->>'dept'
           and p->>'type' = v_row->>'status_mp'
         )
    );
end;
$$;

grant execute on function set_kaizen_row_done(uuid, text, date) to authenticated;

insert into app_migrations (name) values ('migration_23') on conflict (name) do nothing;
