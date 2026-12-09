begin;

create table humanhub.staff_login_aliases (
  user_id uuid primary key references auth.users(id) on delete cascade,
  alias text not null unique check (
    alias collate "C" ~ '^[a-z0-9][a-z0-9._-]{2,30}[a-z0-9]$'
    and alias not like 'hh-%'
  )
);
alter table humanhub.staff_login_aliases enable row level security;
revoke all on humanhub.staff_login_aliases from public, anon, authenticated, service_role;

create function humanhub.manage_staff_login_alias(p_alias text) returns text
language plpgsql security definer set search_path = '' as $$
declare
  actor uuid := auth.uid();
  candidate text;
begin
  if actor is null or not exists (
    select from humanhub.memberships m join humanhub.projects p on p.id=m.project_id
    where m.user_id=actor and m.active and p.active and p.code='EDUCO-SANDBOX'
  ) then raise exception 'Active project membership required' using errcode='42501'; end if;

  if p_alias is null then
    return (select a.alias from humanhub.staff_login_aliases a where a.user_id=actor);
  end if;
  candidate := lower(btrim(p_alias));
  if candidate collate "C" !~ '^[a-z0-9][a-z0-9._-]{2,30}[a-z0-9]$' or candidate like 'hh-%' then
    raise exception 'Invalid login alias' using errcode='22023';
  end if;
  insert into humanhub.staff_login_aliases (user_id, alias)
    values (actor, candidate)
    on conflict (user_id) do update set alias=excluded.alias;
  return candidate;
end;
$$;

create function public.hh_my_login_alias(p_alias text) returns text
language sql security invoker set search_path = '' as $$
  select humanhub.manage_staff_login_alias(p_alias);
$$;
revoke all on function humanhub.manage_staff_login_alias(text), public.hh_my_login_alias(text)
  from public, anon, authenticated, service_role;
grant execute on function humanhub.manage_staff_login_alias(text), public.hh_my_login_alias(text) to authenticated;

create function humanhub.resolve_staff_login_alias(p_alias text) returns text
language sql stable security definer set search_path = '' as $$
  select u.email
  from humanhub.staff_login_aliases a join auth.users u on u.id=a.user_id
  where a.alias=p_alias and exists (
    select from humanhub.memberships m join humanhub.projects p on p.id=m.project_id
    where m.user_id=a.user_id and m.active and p.active and p.code='EDUCO-SANDBOX'
  );
$$;

create function public.hh_resolve_staff_login_alias(p_alias text) returns text
language sql stable security invoker set search_path = '' as $$
  select humanhub.resolve_staff_login_alias(p_alias);
$$;
revoke all on function humanhub.resolve_staff_login_alias(text), public.hh_resolve_staff_login_alias(text)
  from public, anon, authenticated, service_role;
grant execute on function humanhub.resolve_staff_login_alias(text), public.hh_resolve_staff_login_alias(text) to service_role;

commit;
