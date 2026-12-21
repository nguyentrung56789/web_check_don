-- Orders may be cancelled before their first delivery history entry.
CREATE OR REPLACE VIEW public.sql_don_chua_dong WITH (security_invoker = true) AS
SELECT d.*
FROM public.sql_kiem_tra_don_hang d
WHERE d.don_dong_hang IS TRUE
  AND (d.id_trang_thai IS NULL OR d.id_trang_thai NOT IN ('6', '21'))
  AND NOT EXISTS (
    SELECT 1 FROM public.giao_hang g
    WHERE g.ma_hd = d.ma_hd AND g.id_trang_thai IN ('6', '21')
  );
