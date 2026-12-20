-- Apply before deploying the session API. No employee rows are deleted.
create table if not exists public.kv_nv_session_login_limit_data (
  attempt_key text primary key check (attempt_key ~ '^[a-f0-9]{64}$'),
  window_start timestamptz not null default now(),
  attempts integer not null default 1 check (attempts > 0)
);
alter table public.kv_nv_session_login_limit_data enable row level security;
revoke all on public.kv_nv_session_login_limit_data from public, anon, authenticated, service_role;

create or replace function public.kv_nv_session_login_limit(p_key text) returns boolean
language plpgsql security definer set search_path = '' as $$
declare v_attempts integer;
begin
  if p_key is null or p_key !~ '^[a-f0-9]{64}$' then return false; end if;
  insert into public.kv_nv_session_login_limit_data as d (attempt_key, window_start, attempts)
    values (p_key, now(), 1)
  on conflict (attempt_key) do update set
    attempts = case when d.window_start <= now() - interval '15 minutes' then 1 else least(d.attempts + 1, 1000000) end,
    window_start = case when d.window_start <= now() - interval '15 minutes' then now() else d.window_start end
  returning attempts into v_attempts;
  return v_attempts <= 8;
end; $$;
revoke all on function public.kv_nv_session_login_limit(text) from public, anon, authenticated;
grant execute on function public.kv_nv_session_login_limit(text) to service_role;

-- Invalidate all existing sessions when credentials, role or activation change.
create or replace function public.kv_nv_bump_session_version() returns trigger
language plpgsql set search_path = '' as $$
begin
  if old.mat_khau is distinct from new.mat_khau
     or old.hoat_dong is distinct from new.hoat_dong
     or old.vai_tro_id is distinct from new.vai_tro_id then
    new.session_version := greatest(coalesce(old.session_version, 1) + 1, coalesce(new.session_version, 1));
  end if;
  return new;
end; $$;
drop trigger if exists kv_nv_bump_session_version on public.kv_nhan_vien;
create trigger kv_nv_bump_session_version before update of mat_khau, hoat_dong, vai_tro_id on public.kv_nhan_vien
for each row execute function public.kv_nv_bump_session_version();
