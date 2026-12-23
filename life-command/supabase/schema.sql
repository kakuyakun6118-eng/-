-- LIFE COMMAND 2027: Supabase の SQL Editor で1回だけ実行する。
-- 1人1行。行レベルセキュリティで、ログインした本人の行だけ読み書きできる。
create table if not exists public.life_command_state (
  user_id uuid primary key references auth.users (id) on delete cascade,
  rev integer not null default 1,
  data jsonb not null,
  updated_at timestamptz not null default now()
);

alter table public.life_command_state enable row level security;
alter table public.life_command_state force row level security;

revoke all on public.life_command_state from anon, public;
grant select, insert, update, delete on public.life_command_state to authenticated;

drop policy if exists "own row: select" on public.life_command_state;
drop policy if exists "own row: insert" on public.life_command_state;
drop policy if exists "own row: update" on public.life_command_state;
drop policy if exists "own row: delete" on public.life_command_state;
create policy "own row: select" on public.life_command_state for select to authenticated using ((select auth.uid()) = user_id);
create policy "own row: insert" on public.life_command_state for insert to authenticated with check ((select auth.uid()) = user_id);
create policy "own row: update" on public.life_command_state for update to authenticated using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);
create policy "own row: delete" on public.life_command_state for delete to authenticated using ((select auth.uid()) = user_id);
