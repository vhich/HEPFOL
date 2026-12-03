begin;

do $$
declare
  invalid_rows text;
begin
  select string_agg(
    format('%s (platform=%s, destination_type=%L)', id, platform, destination_type),
    ', '
  )
  into invalid_rows
  from (
    select id, platform, destination_type
    from public.placements
    where destination_type is null
       or destination_type not in ('page', 'personal', 'organization', 'placement')
    order by platform, destination_type
    limit 25
  ) as invalid;

  if invalid_rows is not null then
    raise exception
      'Cannot add placements_destination_type_check; normalize these rows first: %',
      invalid_rows;
  end if;
end;
$$;

alter table public.placements
  drop constraint if exists placements_destination_type_check;

alter table public.placements
  add constraint placements_destination_type_check
  check (
    destination_type is not null
    and destination_type in ('page', 'personal', 'organization', 'placement')
  );

commit;
