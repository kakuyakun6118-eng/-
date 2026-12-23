-- 素の PostgreSQL で schema.sql のアクセス制御を確かめるテスト。
-- Supabase の auth.uid() とロールを最小限だけ再現する。Supabase 本番では実行しない。
\set ON_ERROR_STOP on
create role anon; create role authenticated;
create schema auth;
create table auth.users (id uuid primary key);
create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('test.uid', true), '')::uuid $$;
grant usage on schema auth to anon, authenticated;
insert into auth.users values ('00000000-0000-0000-0000-00000000000a'), ('00000000-0000-0000-0000-00000000000b');
\i supabase/schema.sql
\i supabase/schema.sql

set role authenticated;
set test.uid = '00000000-0000-0000-0000-00000000000a';
insert into public.life_command_state (user_id, data) values ('00000000-0000-0000-0000-00000000000a', '{"v":1}');
do $$ begin
  assert (select count(*) from public.life_command_state) = 1, '本人は読める';
  begin insert into public.life_command_state (user_id, data) values ('00000000-0000-0000-0000-00000000000b', '{}'); raise exception 'NG: 他人の行を作れた';
  exception when insufficient_privilege then null; end;
  begin update public.life_command_state set user_id = '00000000-0000-0000-0000-00000000000b'; raise exception 'NG: 他人名義に変えられた';
  exception when insufficient_privilege then null; end;
end $$;

set test.uid = '00000000-0000-0000-0000-00000000000b';
do $$ declare n int; begin
  assert (select count(*) from public.life_command_state) = 0, '他人は読めない';
  update public.life_command_state set data = '{"hacked":true}'; get diagnostics n = row_count; assert n = 0, '他人は書けない';
  delete from public.life_command_state; get diagnostics n = row_count; assert n = 0, '他人は消せない';
end $$;

set test.uid = '';
do $$ begin assert (select count(*) from public.life_command_state) = 0, '本人不明なら読めない'; end $$;
set role anon;
do $$ begin perform 1 from public.life_command_state; raise exception 'NG: 未ログインで読めた'; exception when insufficient_privilege then null; end $$;
reset role;
do $$ begin assert (select data->>'v' from public.life_command_state) = '1', '元のデータは無事'; end $$;
\echo RLS OK
