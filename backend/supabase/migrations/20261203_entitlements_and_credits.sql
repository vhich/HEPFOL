-- Optional additive migration to support separate non-expiring add-on credit
-- packs and subscription billing statuses alongside existing `users` columns.
-- Note: The Fastify backend works with the existing `users` columns right now
-- (`credits_balance`, `subscription_tier`) and automatically upgrades to
-- dual-bucket credit accounting once this migration is applied.

alter table public.users
  add column if not exists subscription_status text not null default 'active',
  add column if not exists addon_credits_balance integer not null default 0,
  add column if not exists credits_reset_at timestamptz;

alter table public.users
  drop constraint if exists users_credits_balance_nonnegative,
  add constraint users_credits_balance_nonnegative check (credits_balance >= 0),
  drop constraint if exists users_addon_credits_balance_nonnegative,
  add constraint users_addon_credits_balance_nonnegative check (addon_credits_balance >= 0);
