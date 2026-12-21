CREATE VIEW public.sql_don_dong_hang_lich_su_loc WITH (security_invoker = true) AS
SELECT d.*,
  ARRAY(SELECT g.id_trang_thai FROM public.giao_hang g WHERE g.ma_hd=d.ma_hd) AS lich_su_ids,
  EXISTS (SELECT 1 FROM public.sql_don_chua_dong u WHERE u.id=d.id) AS chua_dong,
  EXISTS (SELECT 1 FROM public.sql_don_da_dong p WHERE p.id=d.id) AS da_dong
FROM public.sql_kiem_tra_don_hang d
WHERE d.don_dong_hang IS TRUE;
REVOKE ALL ON public.sql_don_dong_hang_lich_su_loc FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.sql_don_dong_hang_lich_su_loc TO anon, authenticated, service_role;
NOTIFY pgrst, 'reload schema';
