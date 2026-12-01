-- Shared, expiring team invitation: no per-person approval and no email delivery.
create table humanhub.staff_invites(
 id uuid primary key default gen_random_uuid(), project_id uuid not null references humanhub.projects(id),
 issuer uuid not null references auth.users(id), token_hash bytea not null unique,
 expires_at timestamptz not null, remaining integer not null check(remaining between 0 and 20),
 created_at timestamptz not null default now(), revoked boolean not null default false
);
alter table humanhub.staff_invites enable row level security;
revoke all on humanhub.staff_invites from public,anon,authenticated,service_role;
create function humanhub.issue_staff_invite(p_project uuid) returns text
language plpgsql security definer set search_path='' as $$
declare u uuid:=auth.uid(); token text;
begin
 if u is null or not exists(select 1 from humanhub.memberships m join humanhub.projects p on p.id=m.project_id where m.user_id=u and m.project_id=p_project and m.active and m.role='manager' and p.active and p.code='EDUCO-SANDBOX') then raise exception 'not authorized'; end if;
 perform pg_advisory_xact_lock(hashtextextended(p_project::text, 317));
 update humanhub.staff_invites set revoked=true where project_id=p_project and not revoked;
 token:=encode(extensions.gen_random_bytes(32),'hex');
 insert into humanhub.staff_invites(project_id,issuer,token_hash,expires_at,remaining) values(p_project,u,extensions.digest(token,'sha256'),now()+interval '14 days',20);
 insert into humanhub.audit(project_id,actor_id,event) values(p_project,u,'staff_invite_issued');
 return token;
end $$;
create function public.hh_issue_staff_invite(p_project uuid) returns text language sql security invoker set search_path='' as $$select humanhub.issue_staff_invite(p_project)$$;
revoke all on function humanhub.issue_staff_invite(uuid),public.hh_issue_staff_invite(uuid) from public,anon,authenticated,service_role;
grant execute on function humanhub.issue_staff_invite(uuid),public.hh_issue_staff_invite(uuid) to authenticated;
-- Called only by the server-side registration function. Each attempt consumes one use.
create function humanhub.consume_staff_invite(p_token text) returns boolean
language plpgsql security definer set search_path='' as $$
declare changed integer;
begin
 if p_token is null or p_token !~ '^[a-f0-9]{64}$' then return false; end if;
 update humanhub.staff_invites i set remaining=i.remaining-1
 where i.token_hash=extensions.digest(p_token,'sha256') and not i.revoked and i.remaining>0 and i.expires_at>now()
 and exists(select 1 from humanhub.memberships m join humanhub.projects p on p.id=m.project_id where m.project_id=i.project_id and m.user_id=i.issuer and m.active and m.role='manager' and p.active and p.code='EDUCO-SANDBOX');
 get diagnostics changed=row_count;return changed=1;
end $$;
create function public.hh_consume_staff_invite(p_token text) returns boolean language sql security invoker set search_path='' as $$select humanhub.consume_staff_invite(p_token)$$;
revoke all on function humanhub.consume_staff_invite(text),public.hh_consume_staff_invite(text) from public,anon,authenticated,service_role;
grant usage on schema humanhub to service_role;
grant execute on function humanhub.consume_staff_invite(text),public.hh_consume_staff_invite(text) to service_role;
