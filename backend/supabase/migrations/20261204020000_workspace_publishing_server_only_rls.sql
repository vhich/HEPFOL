begin;

create policy workspace_members_server_only
  on public.workspace_members
  for all to anon, authenticated
  using (false)
  with check (false);

create policy publishing_posts_server_only
  on public.publishing_posts
  for all to anon, authenticated
  using (false)
  with check (false);

create policy publishing_post_targets_server_only
  on public.publishing_post_targets
  for all to anon, authenticated
  using (false)
  with check (false);

create policy comments_server_only
  on public.comments
  for all to anon, authenticated
  using (false)
  with check (false);

create policy webhook_events_server_only
  on public.webhook_events
  for all to anon, authenticated
  using (false)
  with check (false);

create policy webhook_endpoints_server_only
  on public.webhook_endpoints
  for all to anon, authenticated
  using (false)
  with check (false);

commit;
