-- Private, administrator-issued, single-use manager password recovery.
create table humanhub.manager_recovery(
 token_hash bytea primary key check(octet_length(token_hash)=32),
 user_id uuid not null references auth.users(id),
 expires_at timestamptz not null, used_at timestamptz,
 created_at timestamptz not null default now()
);
alter table humanhub.manager_recovery enable row level security;
revoke all on humanhub.manager_recovery from public,anon,authenticated,service_role;
create function humanhub.consume_manager_recovery(p_token text) returns uuid
language plpgsql security definer set search_path='' as $$
declare u uuid;
begin
 if p_token is null or p_token !~ '^[a-f0-9]{64}$' then return null; end if;
 update humanhub.manager_recovery r set used_at=clock_timestamp()
 where r.token_hash=extensions.digest(p_token,'sha256') and r.used_at is null and r.expires_at>clock_timestamp()
 and exists(select 1 from auth.users a join humanhub.memberships m on m.user_id=a.id join humanhub.projects p on p.id=m.project_id where a.id=r.user_id and a.email_confirmed_at is not null and m.active and m.role='manager' and p.active and p.code='EDUCO-SANDBOX')
 returning r.user_id into u;
 return u;
end $$;
create function public.hh_consume_manager_recovery(p_token text) returns uuid language sql security invoker set search_path='' as $$select humanhub.consume_manager_recovery(p_token)$$;
revoke all on function humanhub.consume_manager_recovery(text),public.hh_consume_manager_recovery(text) from public,anon,authenticated,service_role;
grant execute on function humanhub.consume_manager_recovery(text),public.hh_consume_manager_recovery(text) to service_role;
