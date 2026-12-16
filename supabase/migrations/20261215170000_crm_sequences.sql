-- CRM sequences: multi-step, multi-channel outreach.
-- Sending is OFF by default (crm_send_settings.sending_enabled = false).

create table if not exists public.crm_sequence (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  status text not null default 'draft' check (status in ('draft','active','paused','archived')),
  settings jsonb not null default '{"days":[1,2,3,4,5],"start_hour":9,"end_hour":17,"timezone":"Europe/London","stop_on_reply":true}',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.crm_sequence_step (
  id uuid primary key default gen_random_uuid(),
  sequence_id uuid not null references public.crm_sequence(id) on delete cascade,
  position integer not null,
  kind text not null check (kind in ('email','linkedin_visit','linkedin_invite','linkedin_message','instagram_dm','task')),
  delay_days numeric not null default 0,       -- wait before this step (from the previous step)
  subject text,                                 -- email subject
  body text,                                    -- message / invite note / task title
  created_at timestamptz not null default now(),
  unique (sequence_id, position) deferrable initially deferred
);

create table if not exists public.crm_enrollment (
  id uuid primary key default gen_random_uuid(),
  sequence_id uuid not null references public.crm_sequence(id) on delete cascade,
  contact_id uuid not null references public.contact(id) on delete cascade,
  status text not null default 'active' check (status in ('active','paused','replied','finished','failed','stopped')),
  current_position integer not null default 1,  -- next step to run
  next_run_at timestamptz not null default now(),
  attempts integer not null default 0,          -- retries of the current step
  linkedin_user_id text,
  linkedin_chat_id text,
  instagram_user_id text,
  instagram_chat_id text,
  last_error text,
  enrolled_at timestamptz not null default now(),
  finished_at timestamptz,
  unique (sequence_id, contact_id)
);
create index if not exists crm_enrollment_due_idx on public.crm_enrollment(next_run_at) where status = 'active';

create table if not exists public.crm_step_run (
  id uuid primary key default gen_random_uuid(),
  enrollment_id uuid not null references public.crm_enrollment(id) on delete cascade,
  step_id uuid references public.crm_sequence_step(id) on delete set null,
  kind text not null,
  channel text,                                 -- linkedin | instagram | email | task
  status text not null check (status in ('sent','skipped','failed','retry','waiting')),
  detail text,
  external_id text,
  ran_at timestamptz not null default now()
);
create index if not exists crm_step_run_day_idx on public.crm_step_run(channel, kind, ran_at) where status = 'sent';

-- One row of global sending settings. Sending starts disabled.
create table if not exists public.crm_send_settings (
  id integer primary key default 1 check (id = 1),
  sending_enabled boolean not null default false,
  paused_reason text,
  limits jsonb not null default '{"linkedin_invite":15,"linkedin_message":40,"linkedin_visit":60,"instagram_dm":10,"actions_per_run":3,"min_gap_seconds":20,"max_gap_seconds":60}',
  updated_at timestamptz not null default now()
);
insert into public.crm_send_settings (id) values (1) on conflict (id) do nothing;

-- Activity timeline gains an Instagram kind.
alter table public.crm_activity drop constraint if exists crm_activity_kind_check;
alter table public.crm_activity add constraint crm_activity_kind_check
  check (kind in ('note','email_out','email_in','call','meeting','linkedin','instagram','stage_change','task_done'));

-- Access: allowed signed-in users read/write sequences, steps and enrollments;
-- step runs are written by the server only; settings readable + updatable by allowed users.
do $$
declare t text;
begin
  foreach t in array array['crm_sequence','crm_sequence_step','crm_enrollment','crm_step_run','crm_send_settings'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('revoke all on public.%I from anon, authenticated', t);
    execute format('drop policy if exists crm_service_all on public.%I', t);
    execute format('create policy crm_service_all on public.%I for all to service_role using (true) with check (true)', t);
    execute format('drop policy if exists crm_owner_read on public.%I', t);
    execute format('create policy crm_owner_read on public.%I for select to authenticated using (public.is_allowed_user())', t);
  end loop;
  foreach t in array array['crm_sequence','crm_sequence_step','crm_enrollment'] loop
    execute format('drop policy if exists crm_owner_write on public.%I', t);
    execute format('create policy crm_owner_write on public.%I for all to authenticated using (public.is_allowed_user()) with check (public.is_allowed_user())', t);
    execute format('grant select, insert, update, delete on public.%I to authenticated', t);
  end loop;
end $$;

grant select on public.crm_step_run to authenticated;
grant select, update on public.crm_send_settings to authenticated;
drop policy if exists crm_owner_update on public.crm_send_settings;
create policy crm_owner_update on public.crm_send_settings for update to authenticated
  using (public.is_allowed_user()) with check (public.is_allowed_user());
