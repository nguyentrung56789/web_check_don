-- Additive migration. Existing check-in history and counters are not rewritten.
-- Activate the new website path only after n8n skips its database nodes for
-- webhook requests with body.supabase_saved === true.
alter table public.nv_checkin add column if not exists checkin_request_id text;
create unique index if not exists nv_checkin_request_id_uidx
  on public.nv_checkin (checkin_request_id) where checkin_request_id is not null;

create or replace function public.save_salon_checkin_direct(
  p_ma_kh text, p_ma_nv text, p_lat double precision, p_lng double precision, p_request_id text
) returns jsonb
language plpgsql
security invoker
set search_path = ''
as $fn$
declare
  v_customer public.nv_checkin_khach_hang%rowtype;
  v_existing public.nv_checkin%rowtype;
  v_ten_nv text;
  v_now timestamp without time zone;
  v_ngay text;
  v_inserted text;
begin
  if nullif(btrim(p_ma_kh),'') is null or nullif(btrim(p_ma_nv),'') is null
     or nullif(btrim(p_request_id),'') is null or length(p_request_id)>200 then
    raise exception 'Thiếu mã khách hàng, nhân viên hoặc lượt check-in';
  end if;
  if p_lat is null or p_lng is null or not (p_lat between -90 and 90)
     or not (p_lng between -180 and 180) then
    raise exception 'Tọa độ check-in không hợp lệ';
  end if;
  select ten_nv into v_ten_nv from public.kv_nhan_vien
    where ma_nv=p_ma_nv and hoat_dong is distinct from false limit 1;
  if not found then raise exception 'Nhân viên không hợp lệ hoặc đã ngừng hoạt động'; end if;

  -- Lock the customer while saving history and incrementing counters.
  select * into v_customer from public.nv_checkin_khach_hang
    where ma_kh=p_ma_kh for update;
  if not found then raise exception 'Không tìm thấy khách hàng'; end if;
  select * into v_existing from public.nv_checkin where checkin_request_id=p_request_id;
  if found then
    if v_existing.ma_kh is distinct from p_ma_kh or v_existing.ma_nv is distinct from p_ma_nv then
      raise exception 'Mã lượt check-in đã được sử dụng';
    end if;
    return jsonb_build_object('saved',true,'already_saved',true,'ngay',v_existing.ngay,
      'checkin_thang',v_customer.checkin_thang,'checkin_all',v_customer.checkin_all);
  end if;

  v_now := clock_timestamp() at time zone 'Asia/Ho_Chi_Minh';
  -- All current historical records use DD/MM/YYYY HH24:MI followed by LF.
  v_ngay := to_char(v_now,'DD/MM/YYYY HH24:MI') || chr(10);
  insert into public.nv_checkin
    (ngay,ma_nv,ten_nv,lng,lat,ma_kh,dia_chi,ten_kh,checkin_request_id)
    values (v_ngay,p_ma_nv,v_ten_nv,p_lng::text,p_lat::text,p_ma_kh,
            v_customer.dia_chi,v_customer.ten_kh,p_request_id)
    on conflict do nothing
    returning ngay into v_inserted;
  if not found then
    raise exception 'Khách hàng đã có lượt check-in trong phút này hoặc mã lượt đã được sử dụng';
  end if;

  update public.nv_checkin_khach_hang
    set ma_nv=p_ma_nv,ten_nv=v_ten_nv,lng=p_lng::text,lat=p_lat::text,
        ngay_cuoi_cung_checkin=v_now,
        checkin_thang=coalesce(checkin_thang,0)+1,
        checkin_all=coalesce(checkin_all,0)+1
    where ma_kh=p_ma_kh
    returning * into v_customer;
  if not found then raise exception 'Không thể cập nhật khách hàng'; end if;
  return jsonb_build_object('saved',true,'already_saved',false,'ngay',v_ngay,
      'checkin_thang',v_customer.checkin_thang,'checkin_all',v_customer.checkin_all);
end;
$fn$;
revoke all on function public.save_salon_checkin_direct(text,text,double precision,double precision,text) from public;
grant execute on function public.save_salon_checkin_direct(text,text,double precision,double precision,text) to anon, authenticated;
