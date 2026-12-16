-- CRM: connected LinkedIn / Instagram accounts (via Unipile).
-- One row per account connected through Unipile's hosted login.
-- No credentials are stored here: only Unipile's account id, provider and status.

create table if not exists public.crm_channel_account (
  id uuid primary key default gen_random_uuid(),
  provider text not null check (provider in ('linkedin', 'instagram')),
  unipile_account_id text not null unique,
  display_name text,
  status text not null default 'unknown',   -- Unipile status, e.g. running / disconnected
  connected_at timestamptz not null default now(),
  last_synced_at timestamptz,
  meta jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

alter table public.crm_channel_account enable row level security;

-- Allowed users can see the accounts; only the server (service role) writes them.
drop policy if exists crm_channel_read on public.crm_channel_account;
create policy crm_channel_read on public.crm_channel_account
  for select to authenticated using (public.is_allowed_user());

drop policy if exists crm_channel_service on public.crm_channel_account;
create policy crm_channel_service on public.crm_channel_account
  for all to service_role using (true) with check (true);

grant select on public.crm_channel_account to authenticated;
