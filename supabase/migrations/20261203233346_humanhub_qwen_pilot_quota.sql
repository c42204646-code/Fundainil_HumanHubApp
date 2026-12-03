-- Qwen pilot: only manager, no image or extracted data stored.
create table humanhub.ai_pilot_attempts(
 id uuid primary key default gen_random_uuid(),
 project_id uuid not null references humanhub.projects(id),
 actor_id uuid not null references auth.users(id),
 created_at timestamptz not null default clock_timestamp()
);
alter table humanhub.ai_pilot_attempts enable row level security;
revoke all on humanhub.ai_pilot_attempts from public,anon,authenticated,service_role;
create index ai_pilot_attempts_created_idx on humanhub.ai_pilot_attempts(created_at);
create function humanhub.ai_pilot_quota(p_actor uuid,p_reserve boolean) returns jsonb language plpgsql security definer set search_path='' as $$
declare p uuid; used integer; recent integer; now_at timestamptz;
begin
 select pr.id into p from humanhub.projects pr join humanhub.memberships m on m.project_id=pr.id where pr.code='EDUCO-SANDBOX' and pr.active and m.user_id=p_actor and m.active and m.role='manager';
 if p is null or p_reserve is null then return jsonb_build_object('allowed',false,'reason','forbidden');end if;
 perform pg_advisory_xact_lock(482901237::bigint);
 now_at:=clock_timestamp();
 select count(*),count(*) filter(where created_at>now_at-interval '1 minute') into used,recent from humanhub.ai_pilot_attempts where created_at>now_at-interval '24 hours';
 if p_reserve then
  if used>=50 or recent>=20 then return jsonb_build_object('allowed',false,'reason','quota','remaining',greatest(0,50-used));end if;
  insert into humanhub.ai_pilot_attempts(project_id,actor_id,created_at) values(p,p_actor,now_at);
  used:=used+1;
 end if;
 return jsonb_build_object('allowed',true,'remaining',greatest(0,50-used));
end $$;
create function public.hh_ai_pilot_quota(p_actor uuid,p_reserve boolean) returns jsonb language sql security invoker set search_path='' as $$select humanhub.ai_pilot_quota(p_actor,p_reserve)$$;
revoke all on function humanhub.ai_pilot_quota(uuid,boolean),public.hh_ai_pilot_quota(uuid,boolean) from public,anon,authenticated,service_role;
grant execute on function humanhub.ai_pilot_quota(uuid,boolean),public.hh_ai_pilot_quota(uuid,boolean) to service_role;
