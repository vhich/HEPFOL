begin;

alter table public.connected_accounts
  add column if not exists avatar_url text;

commit;
