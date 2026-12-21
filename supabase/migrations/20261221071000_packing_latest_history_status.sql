-- id_trang_thai_giao_hang comes from the latest history entry in sql_giao_hang.
CREATE OR REPLACE VIEW public.sql_don_chua_dong WITH (security_invoker = true) AS
SELECT d.*
FROM public.sql_kiem_tra_don_hang d
WHERE d.don_dong_hang IS TRUE
  AND d.id_trang_thai_giao_hang IS DISTINCT FROM '21';
