-- Provision the one-time Free Trial balance when a new Supabase Auth user is
-- created. Existing billing profiles are left untouched unless another signup
-- trigger created a default Free profile for the same auth user.
create or replace function public.handle_new_hepfol_user()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.users as current_user_profile (
    id,
    email,
    subscription_tier,
    credits_balance
  )
  values (
    new.id,
    new.email,
    'free_trial',
    3
  )
  on conflict (id) do update
    set email = coalesce(current_user_profile.email, excluded.email),
        subscription_tier = case
          when coalesce(current_user_profile.subscription_tier, 'free') in ('free', 'free_trial')
            then 'free_trial'
          else current_user_profile.subscription_tier
        end,
        credits_balance = case
          when coalesce(current_user_profile.subscription_tier, 'free') in ('free', 'free_trial')
            and coalesce(current_user_profile.credits_balance, 0) = 0
            then 3
          else current_user_profile.credits_balance
        end;

  return new;
end;
$$;

drop trigger if exists zz_on_auth_user_created_hepfol on auth.users;

create trigger zz_on_auth_user_created_hepfol
  after insert on auth.users
  for each row execute function public.handle_new_hepfol_user();
