create table public.salon_phan_cong (
 ma_kh text primary key, ma_nv text not null, nguoi_chuyen bigint not null, cap_nhat timestamptz not null default now()
);
alter table public.salon_phan_cong enable row level security;
revoke all on public.salon_phan_cong from public,anon,authenticated;
grant select,insert,update on public.salon_phan_cong to service_role;
create function public.salon_chuyen_phu_trach(p_kh text,p_nv text,p_old text,p_actor bigint)
returns jsonb language plpgsql security invoker set search_path='' as $$
declare v_old text; v_name text; v_exists boolean;
begin
 if not exists(select 1 from public.kv_nhan_vien n join public.kv_vai_tro v on n.vai_tro_id=v.id where n.id=p_actor and n.hoat_dong and lower(trim(v.ten_vai_tro)) in ('admin','quản trị')) then raise exception 'Forbidden'; end if;
 select ten_nv into strict v_name from public.kv_nhan_vien where ma_nv=p_nv and hoat_dong is true for share;
 perform pg_advisory_xact_lock(hashtextextended(p_kh,0));
 select ma_nv into v_old from public.nv_checkin_khach_hang where ma_kh=p_kh for update;
 v_exists:=found;
 if not v_exists and not exists(select 1 from public.nv_checkin where ma_kh=p_kh) then raise exception 'Missing salon'; end if;
 v_old:=coalesce((select ma_nv from public.salon_phan_cong where ma_kh=p_kh),v_old,'');
 if v_old is distinct from p_old then return jsonb_build_object('conflict',true,'owner',v_old); end if;
 insert into public.salon_phan_cong(ma_kh,ma_nv,nguoi_chuyen) values(p_kh,p_nv,p_actor)
 on conflict(ma_kh) do update set ma_nv=excluded.ma_nv,nguoi_chuyen=excluded.nguoi_chuyen,cap_nhat=now();
 if v_exists then update public.nv_checkin_khach_hang set ma_nv=p_nv,ten_nv=v_name where ma_kh=p_kh; end if;
 return jsonb_build_object('owner',p_nv,'ok',true);
end $$;
revoke all on function public.salon_chuyen_phu_trach(text,text,text,bigint) from public,anon,authenticated;
grant execute on function public.salon_chuyen_phu_trach(text,text,text,bigint) to service_role;
create function public.salon_giu_phan_cong() returns trigger language plpgsql security definer set search_path='' as $$
declare nv record;
begin
 select n.ma_nv,n.ten_nv into nv from public.salon_phan_cong a join public.kv_nhan_vien n on n.ma_nv=a.ma_nv where a.ma_kh=new.ma_kh and n.hoat_dong;
 if found then new.ma_nv:=nv.ma_nv; new.ten_nv:=nv.ten_nv; end if;
 return new;
end $$;
revoke all on function public.salon_giu_phan_cong() from public,anon,authenticated;
create trigger salon_giu_phan_cong_checkin before update of ngay_cuoi_cung_checkin on public.nv_checkin_khach_hang for each row execute function public.salon_giu_phan_cong();