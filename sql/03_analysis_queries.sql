-- =====================================================================
-- QUERY ANALISIS (OLAP) - dijalankan di database dwh_kedai_kopi
-- Dipakai untuk membuktikan DWH berfungsi (verifikasi progress pertama)
-- =====================================================================
USE dwh_kedai_kopi;

-- 0. Ringkasan isi DWH
SELECT 'dim_waktu' tabel, COUNT(*) baris FROM dim_waktu
UNION ALL SELECT 'dim_jam', COUNT(*) FROM dim_jam
UNION ALL SELECT 'dim_produk', COUNT(*) FROM dim_produk
UNION ALL SELECT 'dim_outlet', COUNT(*) FROM dim_outlet
UNION ALL SELECT 'dim_customer', COUNT(*) FROM dim_customer
UNION ALL SELECT 'dim_karyawan', COUNT(*) FROM dim_karyawan
UNION ALL SELECT 'dim_promo', COUNT(*) FROM dim_promo
UNION ALL SELECT 'dim_metode_bayar', COUNT(*) FROM dim_metode_bayar
UNION ALL SELECT 'dim_tipe_order', COUNT(*) FROM dim_tipe_order
UNION ALL SELECT 'fact_penjualan', COUNT(*) FROM fact_penjualan
UNION ALL SELECT 'fact_transaksi', COUNT(*) FROM fact_transaksi
UNION ALL SELECT 'agg_penjualan_harian_outlet', COUNT(*) FROM agg_penjualan_harian_outlet;

-- 1. ROLL-UP waktu: tahun -> bulan (drill-down)
SELECT * FROM vw_omset_tahunan ORDER BY tahun;
SELECT * FROM vw_omset_bulanan WHERE tahun = 2026 ORDER BY bulan_no;

-- 2. ROLL-UP region -> DRILL-DOWN outlet
SELECT o.region, SUM(t.total_penjualan) AS omset, SUM(t.total_profit) AS profit
FROM fact_transaksi t JOIN dim_outlet o ON o.outlet_sk = t.outlet_sk
GROUP BY o.region;
SELECT * FROM vw_performa_outlet ORDER BY region, total_omset DESC;

-- 3. Weekday vs weekend, dan jam sibuk
SELECT * FROM vw_weekday_weekend;
SELECT j.periode, j.label_jam, COUNT(*) AS jumlah_struk, ROUND(AVG(t.total_penjualan)) AS rata_struk
FROM fact_transaksi t JOIN dim_jam j ON j.jam_id = t.jam_id
GROUP BY j.periode, j.jam_id, j.label_jam ORDER BY j.jam_id;

-- 4. Hari libur nasional vs hari biasa
SELECT w.is_holiday, COUNT(DISTINCT w.time_id) AS jumlah_hari,
       ROUND(SUM(a.total_penjualan) / COUNT(DISTINCT w.time_id)) AS rata_omset_per_hari
FROM agg_penjualan_harian_outlet a JOIN dim_waktu w ON w.time_id = a.time_id
GROUP BY w.is_holiday;

-- 5. SLICE-AND-DICE: kategori x segmen pelanggan (2026)
SELECT kategori, tipe_pelanggan, SUM(qty_terjual) qty, SUM(omset) omset
FROM vw_kategori_segmen WHERE tahun = 2026
GROUP BY kategori, tipe_pelanggan ORDER BY kategori, tipe_pelanggan;

-- 6. Performa kategori + kontribusi
SELECT * FROM vw_kategori_tahunan ORDER BY tahun, kategori;

-- 7. Produk terlaris
SELECT * FROM vw_best_seller ORDER BY peringkat LIMIT 10;

-- 8. Kombinasi produk dalam satu struk (cross-selling, memakai degenerate dimension no_struk)
SELECT combo, COUNT(*) AS jumlah_struk FROM (
    SELECT f.no_struk, GROUP_CONCAT(DISTINCT p.kategori ORDER BY p.kategori SEPARATOR ' + ') AS combo
    FROM fact_penjualan f JOIN dim_produk p ON p.produk_sk = f.produk_sk
    GROUP BY f.no_struk HAVING COUNT(DISTINCT p.kategori) > 1
) x GROUP BY combo ORDER BY jumlah_struk DESC;

-- 9. Efektivitas promo
SELECT * FROM vw_total_diskon_promo;
SELECT * FROM vw_promo_vs_nonpromo;

-- 10. Produktivitas karyawan
SELECT * FROM vw_produktivitas_karyawan ORDER BY jumlah_transaksi DESC LIMIT 10;

-- 11. SENSITIVITAS HARGA (bukti SCD Type 2 pada dim_produk)
-- riwayat versi satu produk
SELECT produk_sk, nama_produk, ukuran, harga_jual, hpp, valid_from, valid_to, is_current
FROM dim_produk WHERE nama_produk = 'Kopi Susu Signature' ORDER BY ukuran, valid_from;
-- dampak kenaikan harga
SELECT nama_produk, ukuran, valid_from, harga_jual, pangsa_qty_persen,
       perubahan_harga_persen, perubahan_qty_mentah_persen, perubahan_pangsa_persen, elastisitas
FROM vw_sensitivitas_harga WHERE perubahan_harga_persen IS NOT NULL ORDER BY nama_produk, ukuran, valid_from;

-- 12. Bukti SCD Type 2 pada dim_customer (pelanggan yang pernah naik level)
SELECT customer_id, nama_customer, segmen_customer, valid_from, valid_to, is_current
FROM dim_customer
WHERE customer_id IN (SELECT customer_id FROM (SELECT customer_id FROM dim_customer GROUP BY customer_id
                                               HAVING COUNT(*) > 1 ORDER BY customer_id LIMIT 3) t)
ORDER BY customer_id, valid_from;

-- 13. Monitoring ETL
SELECT run_id, mode_run, status, start_time, end_time, rows_extracted, rows_rejected, rows_corrected,
       rows_fact_penjualan, rows_fact_transaksi, scd2_produk_baru, scd2_customer_baru, watermark_akhir
FROM etl_log ORDER BY run_id DESC;
SELECT alasan, COUNT(*) AS jumlah FROM etl_reject GROUP BY alasan;
