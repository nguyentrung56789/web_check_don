create or replace function public.kv_nv_bump_session_version()
returns trigger language plpgsql set search_path to '' as $$
begin
  if old.mat_khau is distinct from new.mat_khau
     or old.ma_nv is distinct from new.ma_nv
     or old.hoat_dong is distinct from new.hoat_dong
     or old.vai_tro_id is distinct from new.vai_tro_id then
    new.session_version := greatest(coalesce(old.session_version, 1) + 1, coalesce(new.session_version, 1));
  end if;
  return new;
end;
$$;
drop trigger if exists kv_nv_bump_session_version on public.kv_nhan_vien;
create trigger kv_nv_bump_session_version
before update of mat_khau, ma_nv, hoat_dong, vai_tro_id on public.kv_nhan_vien
for each row execute function public.kv_nv_bump_session_version();

create or replace function public.kv_nv_revoke_on_identity_change()
returns trigger language plpgsql security definer set search_path to '' as $$
declare
  reason text;
begin
  if old.mat_khau is distinct from new.mat_khau then
    reason := 'Đổi mật khẩu';
  elsif old.ma_nv is distinct from new.ma_nv then
    reason := 'Đổi tên đăng nhập';
  elsif old.hoat_dong is distinct from new.hoat_dong then
    reason := 'Thay đổi trạng thái hoạt động';
  elsif old.vai_tro_id is distinct from new.vai_tro_id then
    reason := 'Thay đổi vai trò';
  else
    return new;
  end if;
  update public.kv_nhan_vien_dang_nhap
     set dang_xuat_luc=pg_catalog.now(), ly_do_dang_xuat=reason, dang_xuat_boi=null
   where nhan_vien_id=new.id and dang_xuat_luc is null
     and het_han_luc>pg_catalog.now()
     and session_version is distinct from new.session_version;
  return new;
end;
$$;
revoke all on function public.kv_nv_revoke_on_identity_change() from public, anon, authenticated;
drop trigger if exists kv_nv_revoke_on_identity_change_trg on public.kv_nhan_vien;
create trigger kv_nv_revoke_on_identity_change_trg
after update of mat_khau, ma_nv, hoat_dong, vai_tro_id on public.kv_nhan_vien
for each row execute function public.kv_nv_revoke_on_identity_change();
