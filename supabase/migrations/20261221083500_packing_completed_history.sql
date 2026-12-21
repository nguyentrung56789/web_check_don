CREATE VIEW public.sql_don_da_dong WITH (security_invoker = true) AS
SELECT d.*
FROM public.sql_kiem_tra_don_hang d
WHERE d.don_dong_hang IS TRUE
  AND (d.id_trang_thai = '21' OR EXISTS (
    SELECT 1 FROM public.giao_hang g
    WHERE g.ma_hd = d.ma_hd AND g.id_trang_thai = '21'
  ));
REVOKE ALL ON public.sql_don_da_dong FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.sql_don_da_dong TO anon, authenticated, service_role;
NOTIFY pgrst, 'reload schema';
