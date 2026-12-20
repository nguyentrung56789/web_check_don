create or replace function public.kv_nv_revoke_all_sessions(
  p_nhan_vien_id bigint,
  p_admin_id bigint,
  p_admin_session_id uuid
) returns jsonb
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_changed integer := 0;
  v_target_exists boolean;
begin
  -- Serialize changes to the operator and target, including simultaneous revocations.
  perform n.id from public.kv_nhan_vien n
    where n.id in (p_admin_id,p_nhan_vien_id)
    order by n.id for update;

  if not exists (
    select 1
    from public.kv_nhan_vien_dang_nhap s
    join public.kv_nhan_vien n on n.id=s.nhan_vien_id
    join public.kv_vai_tro v on v.id=n.vai_tro_id
    where s.id=p_admin_session_id and n.id=p_admin_id
      and n.hoat_dong is true
      and lower(btrim(v.ten_vai_tro)) in ('quản trị','admin')
      and s.dang_xuat_luc is null and s.het_han_luc>now()
      and s.session_version=n.session_version
  ) then
    raise exception using errcode='42501',message='Không có quyền thu hồi phiên';
  end if;

  select exists(select 1 from public.kv_nhan_vien where id=p_nhan_vien_id) into v_target_exists;
  if not v_target_exists then return jsonb_build_object('found',false,'changed',0); end if;

  -- Version change also rejects a login that started just before revocation.
  update public.kv_nhan_vien
  set session_version=session_version+1
  where id=p_nhan_vien_id;

  update public.kv_nhan_vien_dang_nhap
  set dang_xuat_luc=now(),
      ly_do_dang_xuat='Quản trị viên đăng xuất tất cả thiết bị',
      dang_xuat_boi=p_admin_id
  where nhan_vien_id=p_nhan_vien_id
    and dang_xuat_luc is null and het_han_luc>now();

  get diagnostics v_changed = row_count;
  return jsonb_build_object('found',true,'changed',v_changed);
end;
$$;

revoke all on function public.kv_nv_revoke_all_sessions(bigint,bigint,uuid) from public,anon,authenticated;
grant execute on function public.kv_nv_revoke_all_sessions(bigint,bigint,uuid) to service_role;
