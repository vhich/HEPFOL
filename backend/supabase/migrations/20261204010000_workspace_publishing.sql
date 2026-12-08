begin;

create table public.workspace_members (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  user_id uuid,
  email text not null,
  role text not null check (role in ('admin', 'editor', 'publisher')),
  status text not null default 'invited' check (status in ('invited', 'active')),
  invited_by uuid not null,
  accepted_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create unique index workspace_members_workspace_user_unique
  on public.workspace_members (workspace_id, user_id)
  where user_id is not null;

create unique index workspace_members_workspace_email_unique
  on public.workspace_members (workspace_id, lower(email));

create index workspace_members_user_status_idx
  on public.workspace_members (user_id, status);

create table public.publishing_posts (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  created_by uuid not null,
  body text not null default '',
  media jsonb not null default '[]'::jsonb,
  scheduled_at timestamptz,
  status text not null default 'draft',
  source text not null default 'hepfol',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index publishing_posts_workspace_status_schedule_idx
  on public.publishing_posts (workspace_id, status, scheduled_at);

create index publishing_posts_workspace_created_at_idx
  on public.publishing_posts (workspace_id, created_at desc);

create table public.publishing_post_targets (
  id uuid primary key default gen_random_uuid(),
  post_id uuid not null references public.publishing_posts(id) on delete cascade,
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  connected_account_id uuid references public.connected_accounts(id) on delete set null,
  placement_id uuid references public.placements(id) on delete set null,
  platform text not null,
  account_name text not null,
  postproxy_profile_id text not null,
  postproxy_placement_id text,
  placement_external_id text,
  caption_override text,
  media_override jsonb,
  scheduled_at timestamptz,
  platform_overrides jsonb not null default '{}'::jsonb,
  postproxy_post_id text unique,
  postproxy_platform_post_id text,
  status text not null default 'draft',
  platform_status text,
  error text,
  permalink text,
  response_payload jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index publishing_post_targets_post_idx
  on public.publishing_post_targets (post_id);
create index publishing_post_targets_workspace_status_idx
  on public.publishing_post_targets (workspace_id, status);
create index publishing_post_targets_profile_idx
  on public.publishing_post_targets (postproxy_profile_id);
create index publishing_post_targets_provider_post_idx
  on public.publishing_post_targets (postproxy_post_id);

create table public.comments (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  post_id uuid references public.publishing_posts(id) on delete set null,
  post_target_id uuid references public.publishing_post_targets(id) on delete set null,
  connected_account_id uuid references public.connected_accounts(id) on delete set null,
  postproxy_comment_id text not null,
  postproxy_post_id text,
  postproxy_profile_id text not null,
  placement_external_id text,
  comment_type text not null default 'post',
  status text not null,
  body text,
  payload jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (workspace_id, postproxy_comment_id)
);

create index comments_workspace_created_idx
  on public.comments (workspace_id, created_at desc);
create index comments_post_target_idx
  on public.comments (post_target_id, created_at);

create table public.webhook_events (
  delivery_id text primary key,
  event_type text not null,
  event_created_at timestamptz,
  status text not null default 'received'
    check (status in ('received', 'processing', 'processed', 'failed')),
  payload jsonb not null,
  attempts integer not null default 1,
  error text,
  received_at timestamptz not null default now(),
  processed_at timestamptz
);

create index webhook_events_received_idx
  on public.webhook_events (received_at desc);

create table public.webhook_endpoints (
  id uuid primary key default gen_random_uuid(),
  provider_webhook_id text not null unique,
  endpoint_url text not null unique,
  secret_ciphertext text not null,
  secret_iv text not null,
  secret_auth_tag text not null,
  enabled boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

alter table public.webhook_endpoints enable row level security;

alter table public.workspace_members enable row level security;
alter table public.publishing_posts enable row level security;
alter table public.publishing_post_targets enable row level security;
alter table public.comments enable row level security;
alter table public.webhook_events enable row level security;

commit;
