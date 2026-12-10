-- Validate alias ownership and uniqueness using synthetic accounts that roll back.
do $test$
declare
  project uuid;
  first_user uuid := gen_random_uuid();
  second_user uuid := gen_random_uuid();
  first_email text := first_user::text || '@example.invalid';
  first_alias text := 'cuenta.' || substr(replace(first_user::text,'-',''),1,12);
  second_alias text := 'cuenta.' || substr(replace(second_user::text,'-',''),1,12);
begin
 begin
  if has_function_privilege('anon','public.hh_my_login_alias(text)','execute')
    or has_function_privilege('authenticated','public.hh_resolve_staff_login_alias(text)','execute')
    or has_table_privilege('authenticated','humanhub.staff_login_aliases','select') then
    raise exception 'Login alias data exposed';
  end if;
  select id into strict project from humanhub.projects where code='EDUCO-SANDBOX' and active;
  insert into auth.users(id,email) values(first_user,first_email),(second_user,second_user::text||'@example.invalid');
  insert into humanhub.memberships(project_id,user_id,role)
    values(project,first_user,'field'),(project,second_user,'coordinator');
  perform set_config('request.jwt.claim.sub',first_user::text,true);
  execute 'set local role authenticated';
  if public.hh_my_login_alias(upper(first_alias)) is distinct from first_alias
    or public.hh_my_login_alias(null) is distinct from first_alias then
    raise exception 'The user cannot save and read their alias';
  end if;
  begin
    perform public.hh_my_login_alias('HH-0123456789AB');
    raise exception 'Existing access code format was accepted as an alias';
  exception when invalid_parameter_value then null;
  end;
  perform set_config('request.jwt.claim.sub',second_user::text,true);
  if public.hh_my_login_alias(null) is not null then raise exception 'Another user can see the first alias'; end if;
  begin
    perform public.hh_my_login_alias(first_alias);
    raise exception 'Duplicate alias was accepted';
  exception when unique_violation then null;
  end;
  perform set_config('request.jwt.claim.sub',first_user::text,true);
  if public.hh_my_login_alias(second_alias) is distinct from second_alias then raise exception 'Unable to change alias'; end if;
  execute 'reset role';
  execute 'set local role service_role';
  if public.hh_resolve_staff_login_alias(first_alias) is not null
    or public.hh_resolve_staff_login_alias(second_alias) is distinct from first_email then
    raise exception 'Alias login does not resolve the current account';
  end if;
  execute 'reset role';
  update humanhub.memberships set active=false where project_id=project and user_id=first_user;
  execute 'set local role service_role';
  if public.hh_resolve_staff_login_alias(second_alias) is not null then raise exception 'Inactive account can sign in by alias'; end if;
  execute 'reset role';
  raise exception 'Alias fixture completed' using errcode='P7761';
 exception when sqlstate 'P7761' then null;
 end;
end $test$;
select 'PASS' as staff_login_alias;
