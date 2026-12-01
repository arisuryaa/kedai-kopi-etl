-- =====================================================================
-- DATA WAREHOUSE KEDAI KOPI NUSANTARA (dwh_kedai_kopi)
-- Galaxy / Fact-Constellation Schema (2 tabel fakta berbagi dimensi)
--   9 dimensi : dim_waktu, dim_jam, dim_produk (SCD2), dim_outlet,
--               dim_customer (SCD2), dim_karyawan, dim_promo,
--               dim_metode_bayar, dim_tipe_order
--   2 fakta   : fact_penjualan (grain: 1 item produk per struk)
--               fact_transaksi (grain: 1 struk)
--   1 agregat : agg_penjualan_harian_outlet (pengganti materialized view)
--   3 kontrol : etl_control (watermark), etl_log, etl_reject
-- Butuh MySQL 8.0+ atau MariaDB 10.5+ (memakai CTE dan window function).
-- =====================================================================
DROP DATABASE IF EXISTS dwh_kedai_kopi;
CREATE DATABASE dwh_kedai_kopi CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
USE dwh_kedai_kopi;

-- ---------------------------------------------------------------------
-- DIMENSI
-- ---------------------------------------------------------------------
CREATE TABLE dim_waktu (
    time_id        INT PRIMARY KEY,                -- format YYYYMMDD
    tanggal        DATE NOT NULL,
    hari           VARCHAR(15) NOT NULL,
    hari_ke        TINYINT NOT NULL,               -- 1=Senin ... 7=Minggu
    tanggal_ke     TINYINT NOT NULL,
    minggu_ke      TINYINT NOT NULL,
    bulan_no       TINYINT NOT NULL,
    bulan          VARCHAR(15) NOT NULL,
    tahun_bulan    CHAR(7) NOT NULL,               -- 2026-03
    kuartal        CHAR(2) NOT NULL,
    semester       CHAR(2) NOT NULL,
    tahun          SMALLINT NOT NULL,
    is_weekend     TINYINT(1) NOT NULL,
    is_holiday     TINYINT(1) NOT NULL,
    nama_libur     VARCHAR(100) NULL,
    UNIQUE KEY uq_waktu_tanggal (tanggal),
    KEY idx_waktu_tahun_bulan (tahun, bulan_no)
) ENGINE=InnoDB;

CREATE TABLE dim_jam (
    jam_id         TINYINT PRIMARY KEY,            -- 0..23
    label_jam      VARCHAR(15) NOT NULL,
    periode        VARCHAR(15) NOT NULL,           -- Pagi / Siang / Sore / Malam
    is_peak_hour   TINYINT(1) NOT NULL
) ENGINE=InnoDB;

CREATE TABLE dim_produk (                           -- SCD TYPE 2
    produk_sk      INT AUTO_INCREMENT PRIMARY KEY,
    produk_id      INT NOT NULL,                   -- natural key (OLTP)
    nama_produk    VARCHAR(100) NOT NULL,
    kategori       VARCHAR(50) NOT NULL,
    ukuran         VARCHAR(10) NOT NULL,
    harga_jual     DECIMAL(12,2) NOT NULL,
    hpp            DECIMAL(12,2) NOT NULL,
    margin_persen  DECIMAL(5,2) NOT NULL,
    valid_from     DATE NOT NULL,
    valid_to       DATE NOT NULL,                  -- 9999-12-31 = masih berlaku
    is_current     TINYINT(1) NOT NULL,
    UNIQUE KEY uq_produk_versi (produk_id, valid_from),
    KEY idx_produk_kategori (kategori)
) ENGINE=InnoDB;

CREATE TABLE dim_outlet (                           -- SCD TYPE 1
    outlet_sk      INT AUTO_INCREMENT PRIMARY KEY,
    outlet_id      INT NOT NULL,
    nama_outlet    VARCHAR(100) NOT NULL,
    alamat         VARCHAR(200) NULL,
    kota           VARCHAR(50) NULL,
    region         VARCHAR(50) NULL,
    tipe_outlet    VARCHAR(20) NULL,
    tgl_buka       DATE NULL,
    UNIQUE KEY uq_outlet_nk (outlet_id)
) ENGINE=InnoDB;

CREATE TABLE dim_customer (                         -- SCD TYPE 2 (atribut: segmen_customer)
    customer_sk      INT AUTO_INCREMENT PRIMARY KEY,
    customer_id      INT NOT NULL,                 -- natural key (0 = Walk-in)
    nama_customer    VARCHAR(100) NOT NULL,
    jenis_kelamin    VARCHAR(15) NULL,
    kelompok_usia    VARCHAR(15) NULL,
    no_hp            VARCHAR(20) NULL,
    email            VARCHAR(100) NULL,
    kota             VARCHAR(50) NULL,
    tipe_pelanggan   VARCHAR(10) NOT NULL,         -- Member / Walk-in
    segmen_customer  VARCHAR(20) NOT NULL,         -- Regular / Gold / Platinum / Walk-in
    tgl_daftar       DATE NULL,
    valid_from       DATE NOT NULL,
    valid_to         DATE NOT NULL,
    is_current       TINYINT(1) NOT NULL,
    UNIQUE KEY uq_customer_versi (customer_id, valid_from),
    KEY idx_customer_segmen (segmen_customer)
) ENGINE=InnoDB;

CREATE TABLE dim_karyawan (                         -- SCD TYPE 1
    karyawan_sk          INT AUTO_INCREMENT PRIMARY KEY,
    karyawan_id          INT NOT NULL,
    nama_karyawan        VARCHAR(100) NOT NULL,
    jabatan              VARCHAR(50) NOT NULL,
    outlet_penempatan    VARCHAR(100) NULL,
    tgl_masuk            DATE NULL,
    masa_kerja_kategori  VARCHAR(25) NULL,
    status_karyawan      VARCHAR(10) NULL,
    UNIQUE KEY uq_karyawan_nk (karyawan_id)
) ENGINE=InnoDB;

CREATE TABLE dim_promo (                            -- SCD TYPE 1
    promo_sk       INT AUTO_INCREMENT PRIMARY KEY,
    promo_id       INT NOT NULL,                   -- 0 = Tanpa Promo
    nama_promo     VARCHAR(100) NOT NULL,
    jenis_diskon   VARCHAR(20) NOT NULL,
    nilai_diskon   DECIMAL(10,2) NOT NULL,
    tgl_mulai      DATE NULL,
    tgl_selesai    DATE NULL,
    UNIQUE KEY uq_promo_nk (promo_id)
) ENGINE=InnoDB;

CREATE TABLE dim_metode_bayar (                     -- SCD TYPE 1
    metode_sk      INT AUTO_INCREMENT PRIMARY KEY,
    metode_id      INT NOT NULL,
    nama_metode    VARCHAR(30) NOT NULL,
    tipe_metode    VARCHAR(20) NOT NULL,
    UNIQUE KEY uq_metode_nk (metode_id)
) ENGINE=InnoDB;

CREATE TABLE dim_tipe_order (                       -- SCD TYPE 0/1
    tipe_order_sk    INT AUTO_INCREMENT PRIMARY KEY,
    nama_tipe_order  VARCHAR(20) NOT NULL,
    is_digital       TINYINT(1) NOT NULL,
    UNIQUE KEY uq_tipe_order_nk (nama_tipe_order)
) ENGINE=InnoDB;

-- Baris default (unknown member) agar FK di fakta tidak pernah NULL
INSERT INTO dim_customer (customer_sk, customer_id, nama_customer, jenis_kelamin, kelompok_usia,
                          tipe_pelanggan, segmen_customer, valid_from, valid_to, is_current)
VALUES (-1, 0, 'Walk-in (Non-Member)', 'Tidak Diketahui', 'Tidak Diketahui',
        'Walk-in', 'Walk-in', '1900-01-01', '9999-12-31', 1);
INSERT INTO dim_promo (promo_sk, promo_id, nama_promo, jenis_diskon, nilai_diskon)
VALUES (-1, 0, 'Tanpa Promo', 'Tidak Ada', 0);
INSERT INTO dim_karyawan (karyawan_sk, karyawan_id, nama_karyawan, jabatan)
VALUES (-1, 0, 'Tidak Diketahui', 'Tidak Diketahui');

-- ---------------------------------------------------------------------
-- FAKTA
-- ---------------------------------------------------------------------
CREATE TABLE fact_penjualan (                       -- grain: 1 item produk dalam 1 struk
    fact_penjualan_id  BIGINT AUTO_INCREMENT PRIMARY KEY,
    time_id            INT NOT NULL,
    jam_id             TINYINT NOT NULL,
    produk_sk          INT NOT NULL,
    outlet_sk          INT NOT NULL,
    customer_sk        INT NOT NULL,
    karyawan_sk        INT NOT NULL,
    promo_sk           INT NOT NULL,
    metode_sk          INT NOT NULL,
    tipe_order_sk      INT NOT NULL,
    no_struk           VARCHAR(25) NOT NULL,        -- degenerate dimension
    detail_id          INT NOT NULL,                -- kunci sumber (mencegah duplikat)
    qty_terjual        INT NOT NULL,
    harga_satuan       DECIMAL(12,2) NOT NULL,
    nilai_diskon       DECIMAL(12,2) NOT NULL,
    total_penjualan    DECIMAL(14,2) NOT NULL,      -- qty*harga - diskon
    total_hpp          DECIMAL(14,2) NOT NULL,      -- qty*hpp
    total_profit       DECIMAL(14,2) NOT NULL,      -- total_penjualan - total_hpp
    batch_id           INT NOT NULL,                -- run ETL yang memuat baris ini
    UNIQUE KEY uq_fp_detail (detail_id),
    KEY idx_fp_time (time_id),
    KEY idx_fp_produk (produk_sk),
    KEY idx_fp_outlet (outlet_sk),
    KEY idx_fp_customer (customer_sk),
    KEY idx_fp_karyawan (karyawan_sk),
    KEY idx_fp_promo (promo_sk),
    KEY idx_fp_struk (no_struk),
    CONSTRAINT fk_fp_waktu    FOREIGN KEY (time_id)       REFERENCES dim_waktu(time_id),
    CONSTRAINT fk_fp_jam      FOREIGN KEY (jam_id)        REFERENCES dim_jam(jam_id),
    CONSTRAINT fk_fp_produk   FOREIGN KEY (produk_sk)     REFERENCES dim_produk(produk_sk),
    CONSTRAINT fk_fp_outlet   FOREIGN KEY (outlet_sk)     REFERENCES dim_outlet(outlet_sk),
    CONSTRAINT fk_fp_customer FOREIGN KEY (customer_sk)   REFERENCES dim_customer(customer_sk),
    CONSTRAINT fk_fp_karyawan FOREIGN KEY (karyawan_sk)   REFERENCES dim_karyawan(karyawan_sk),
    CONSTRAINT fk_fp_promo    FOREIGN KEY (promo_sk)      REFERENCES dim_promo(promo_sk),
    CONSTRAINT fk_fp_metode   FOREIGN KEY (metode_sk)     REFERENCES dim_metode_bayar(metode_sk),
    CONSTRAINT fk_fp_tipe     FOREIGN KEY (tipe_order_sk) REFERENCES dim_tipe_order(tipe_order_sk)
) ENGINE=InnoDB;

CREATE TABLE fact_transaksi (                       -- grain: 1 struk
    fact_transaksi_id  BIGINT AUTO_INCREMENT PRIMARY KEY,
    time_id            INT NOT NULL,
    jam_id             TINYINT NOT NULL,
    outlet_sk          INT NOT NULL,
    customer_sk        INT NOT NULL,
    karyawan_sk        INT NOT NULL,
    metode_sk          INT NOT NULL,
    tipe_order_sk      INT NOT NULL,
    no_struk           VARCHAR(25) NOT NULL,
    jumlah_baris       INT NOT NULL,                -- jumlah jenis produk di struk
    jumlah_item        INT NOT NULL,                -- total qty di struk
    total_diskon       DECIMAL(14,2) NOT NULL,
    total_penjualan    DECIMAL(14,2) NOT NULL,
    total_hpp          DECIMAL(14,2) NOT NULL,
    total_profit       DECIMAL(14,2) NOT NULL,
    has_promo          TINYINT(1) NOT NULL,
    batch_id           INT NOT NULL,
    UNIQUE KEY uq_ft_struk (no_struk),
    KEY idx_ft_time (time_id),
    KEY idx_ft_outlet (outlet_sk),
    KEY idx_ft_customer (customer_sk),
    KEY idx_ft_karyawan (karyawan_sk),
    CONSTRAINT fk_ft_waktu    FOREIGN KEY (time_id)       REFERENCES dim_waktu(time_id),
    CONSTRAINT fk_ft_jam      FOREIGN KEY (jam_id)        REFERENCES dim_jam(jam_id),
    CONSTRAINT fk_ft_outlet   FOREIGN KEY (outlet_sk)     REFERENCES dim_outlet(outlet_sk),
    CONSTRAINT fk_ft_customer FOREIGN KEY (customer_sk)   REFERENCES dim_customer(customer_sk),
    CONSTRAINT fk_ft_karyawan FOREIGN KEY (karyawan_sk)   REFERENCES dim_karyawan(karyawan_sk),
    CONSTRAINT fk_ft_metode   FOREIGN KEY (metode_sk)     REFERENCES dim_metode_bayar(metode_sk),
    CONSTRAINT fk_ft_tipe     FOREIGN KEY (tipe_order_sk) REFERENCES dim_tipe_order(tipe_order_sk)
) ENGINE=InnoDB;

-- Tabel agregat (periodic snapshot) - pengganti materialized view
CREATE TABLE agg_penjualan_harian_outlet (
    time_id            INT NOT NULL,
    outlet_sk          INT NOT NULL,
    jumlah_transaksi   INT NOT NULL,
    jumlah_item        INT NOT NULL,
    total_diskon       DECIMAL(14,2) NOT NULL,
    total_penjualan    DECIMAL(14,2) NOT NULL,
    total_profit       DECIMAL(14,2) NOT NULL,
    PRIMARY KEY (time_id, outlet_sk),
    CONSTRAINT fk_agg_waktu  FOREIGN KEY (time_id)   REFERENCES dim_waktu(time_id),
    CONSTRAINT fk_agg_outlet FOREIGN KEY (outlet_sk) REFERENCES dim_outlet(outlet_sk)
) ENGINE=InnoDB;

-- ---------------------------------------------------------------------
-- KONTROL ETL
-- ---------------------------------------------------------------------
CREATE TABLE etl_control (
    nama           VARCHAR(50) PRIMARY KEY,
    nilai          BIGINT NOT NULL,
    updated_at     TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
) ENGINE=InnoDB;
INSERT INTO etl_control (nama, nilai) VALUES ('last_transaksi_id', 0);

CREATE TABLE etl_log (
    run_id               INT AUTO_INCREMENT PRIMARY KEY,
    mode_run             VARCHAR(15) NOT NULL,      -- FULL / INCREMENTAL
    as_of_date           DATE NOT NULL,
    start_time           DATETIME NOT NULL,
    end_time             DATETIME NULL,
    status               VARCHAR(10) NOT NULL,      -- RUNNING / SUCCESS / FAILED
    rows_extracted       INT NOT NULL DEFAULT 0,
    rows_rejected        INT NOT NULL DEFAULT 0,
    rows_corrected       INT NOT NULL DEFAULT 0,
    rows_fact_penjualan  INT NOT NULL DEFAULT 0,
    rows_fact_transaksi  INT NOT NULL DEFAULT 0,
    scd2_produk_baru     INT NOT NULL DEFAULT 0,
    scd2_customer_baru   INT NOT NULL DEFAULT 0,
    watermark_akhir      BIGINT NULL,
    pesan                TEXT NULL
) ENGINE=InnoDB;

CREATE TABLE etl_reject (
    reject_id      BIGINT AUTO_INCREMENT PRIMARY KEY,
    run_id         INT NOT NULL,
    sumber         VARCHAR(40) NOT NULL,
    kunci_sumber   VARCHAR(40) NULL,
    alasan         VARCHAR(200) NOT NULL,
    data_mentah    TEXT NULL,
    created_at     TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    KEY idx_reject_run (run_id)
) ENGINE=InnoDB;

-- ---------------------------------------------------------------------
-- VIEW ANALISIS (sesuai skenario Bab 4 laporan UTS)
-- ---------------------------------------------------------------------
-- 4.1.1 Roll-up omset & profit per tahun
CREATE VIEW vw_omset_tahunan AS
SELECT w.tahun,
       SUM(f.total_penjualan) AS total_omset,
       SUM(f.total_profit)    AS total_profit,
       ROUND(100 * SUM(f.total_profit) / SUM(f.total_penjualan), 1) AS margin_persen
FROM fact_penjualan f
JOIN dim_waktu w ON w.time_id = f.time_id
GROUP BY w.tahun;

-- 4.1.1 Drill-down per bulan
CREATE VIEW vw_omset_bulanan AS
SELECT w.tahun, w.bulan_no, w.bulan, w.tahun_bulan,
       SUM(f.total_penjualan) AS total_omset,
       SUM(f.total_profit)    AS total_profit,
       ROUND(100 * SUM(f.total_profit) / SUM(f.total_penjualan), 1) AS margin_persen
FROM fact_penjualan f
JOIN dim_waktu w ON w.time_id = f.time_id
GROUP BY w.tahun, w.bulan_no, w.bulan, w.tahun_bulan;

-- 4.1.2 Weekday vs Weekend (dari tabel agregat)
CREATE VIEW vw_weekday_weekend AS
SELECT CASE WHEN w.is_weekend = 1 THEN 'Weekend (Sab-Min)' ELSE 'Weekday (Sen-Jum)' END AS tipe_hari,
       COUNT(DISTINCT a.time_id) AS jumlah_hari,
       ROUND(SUM(a.total_penjualan) / COUNT(DISTINCT a.time_id)) AS rata_omset_per_hari,
       ROUND(SUM(a.jumlah_transaksi) / COUNT(DISTINCT a.time_id)) AS rata_transaksi_per_hari
FROM agg_penjualan_harian_outlet a
JOIN dim_waktu w ON w.time_id = a.time_id
GROUP BY CASE WHEN w.is_weekend = 1 THEN 'Weekend (Sab-Min)' ELSE 'Weekday (Sen-Jum)' END;

-- 4.1.3 Roll-up region / drill-down outlet
CREATE VIEW vw_performa_outlet AS
SELECT o.region, o.nama_outlet,
       COUNT(*)               AS jumlah_transaksi,
       SUM(t.total_penjualan) AS total_omset,
       SUM(t.total_profit)    AS total_profit,
       ROUND(100 * SUM(t.total_profit) / SUM(t.total_penjualan), 1) AS margin_persen
FROM fact_transaksi t
JOIN dim_outlet o ON o.outlet_sk = t.outlet_sk
GROUP BY o.region, o.nama_outlet;

-- 4.1.4 Produktivitas staf
CREATE VIEW vw_produktivitas_karyawan AS
SELECT k.nama_karyawan, k.jabatan, o.nama_outlet,
       COUNT(*) AS jumlah_transaksi,
       ROUND(AVG(t.total_penjualan)) AS rata_omset_per_transaksi
FROM fact_transaksi t
JOIN dim_karyawan k ON k.karyawan_sk = t.karyawan_sk
JOIN dim_outlet  o ON o.outlet_sk   = t.outlet_sk
GROUP BY k.karyawan_sk, k.nama_karyawan, k.jabatan, o.nama_outlet;

-- 4.2.1 Performa kategori per tahun + kontribusi
CREATE VIEW vw_kategori_tahunan AS
SELECT w.tahun, p.kategori,
       SUM(f.qty_terjual)     AS qty_terjual,
       SUM(f.total_penjualan) AS omset,
       SUM(f.total_profit)    AS profit,
       ROUND(100 * SUM(f.total_penjualan) / SUM(SUM(f.total_penjualan)) OVER (PARTITION BY w.tahun), 1) AS kontribusi_omset_persen
FROM fact_penjualan f
JOIN dim_waktu  w ON w.time_id   = f.time_id
JOIN dim_produk p ON p.produk_sk = f.produk_sk
GROUP BY w.tahun, p.kategori;

-- 4.2.2 Slice-and-dice kategori x segmen pelanggan
CREATE VIEW vw_kategori_segmen AS
SELECT w.tahun, p.kategori, c.tipe_pelanggan, c.segmen_customer,
       SUM(f.qty_terjual)     AS qty_terjual,
       SUM(f.total_penjualan) AS omset,
       COUNT(DISTINCT f.no_struk) AS jumlah_struk
FROM fact_penjualan f
JOIN dim_waktu    w ON w.time_id     = f.time_id
JOIN dim_produk   p ON p.produk_sk   = f.produk_sk
JOIN dim_customer c ON c.customer_sk = f.customer_sk
GROUP BY w.tahun, p.kategori, c.tipe_pelanggan, c.segmen_customer;

-- 4.2.4 Produk terlaris (gabungan semua versi harga & ukuran per nama produk)
CREATE VIEW vw_best_seller AS
SELECT RANK() OVER (ORDER BY SUM(f.qty_terjual) DESC) AS peringkat,
       p.nama_produk, p.kategori,
       SUM(f.qty_terjual)     AS total_qty,
       SUM(f.total_penjualan) AS total_omset,
       ROUND(100 * SUM(f.qty_terjual) / SUM(SUM(f.qty_terjual)) OVER (), 1) AS kontribusi_qty_persen
FROM fact_penjualan f
JOIN dim_produk p ON p.produk_sk = f.produk_sk
GROUP BY p.nama_produk, p.kategori;

-- 4.3.1 Total diskon per promo
CREATE VIEW vw_total_diskon_promo AS
SELECT pr.nama_promo,
       COUNT(*)               AS baris_terpakai,
       COUNT(DISTINCT f.no_struk) AS struk_terpakai,
       SUM(f.nilai_diskon)    AS total_diskon,
       SUM(f.total_penjualan) AS omset_transaksi_berpromo
FROM fact_penjualan f
JOIN dim_promo pr ON pr.promo_sk = f.promo_sk
WHERE pr.promo_id <> 0
GROUP BY pr.promo_sk, pr.nama_promo;

-- 4.3.2 Efektivitas promo: struk ber-promo vs non-promo
CREATE VIEW vw_promo_vs_nonpromo AS
SELECT CASE WHEN has_promo = 1 THEN 'Ber-Promo' ELSE 'Non-Promo' END AS jenis_transaksi,
       COUNT(*) AS jumlah_transaksi,
       ROUND(AVG(total_penjualan)) AS rata_total_penjualan,
       ROUND(AVG(jumlah_item), 2)  AS rata_item_per_struk
FROM fact_transaksi
GROUP BY has_promo;

-- 4.3.3 Sensitivitas harga (memanfaatkan SCD Type 2 dim_produk)
-- Qty mentah per bulan ikut naik karena bisnis tumbuh / outlet bertambah, sehingga elastisitas
-- dihitung dari PANGSA qty produk terhadap total item semua produk pada periode yang sama.
CREATE VIEW vw_sensitivitas_harga AS
WITH rentang AS (
    SELECT MIN(w.tanggal) AS tgl_awal, MAX(w.tanggal) AS tgl_akhir
    FROM dim_waktu w
    WHERE w.time_id BETWEEN (SELECT MIN(time_id) FROM fact_penjualan)
                        AND (SELECT MAX(time_id) FROM fact_penjualan)
),
versi AS (
    SELECT p.produk_sk, p.produk_id, p.nama_produk, p.ukuran, p.harga_jual,
           p.valid_from, p.valid_to, p.is_current,
           COALESCE(SUM(f.qty_terjual), 0)     AS total_qty,
           COALESCE(SUM(f.total_penjualan), 0) AS total_omset,
           DATEDIFF(LEAST(p.valid_to, r.tgl_akhir), GREATEST(p.valid_from, r.tgl_awal)) + 1 AS durasi_hari,
           (SELECT SUM(a.jumlah_item)
              FROM agg_penjualan_harian_outlet a
              JOIN dim_waktu w2 ON w2.time_id = a.time_id
             WHERE w2.tanggal BETWEEN GREATEST(p.valid_from, r.tgl_awal)
                                  AND LEAST(p.valid_to, r.tgl_akhir)) AS item_semua_produk
    FROM dim_produk p
    CROSS JOIN rentang r
    LEFT JOIN fact_penjualan f ON f.produk_sk = p.produk_sk
    GROUP BY p.produk_sk, p.produk_id, p.nama_produk, p.ukuran, p.harga_jual,
             p.valid_from, p.valid_to, p.is_current, r.tgl_awal, r.tgl_akhir
),
bulanan AS (
    SELECT v.*,
           v.total_qty   / (v.durasi_hari / 30.4375) AS qty_per_bulan,
           v.total_omset / (v.durasi_hari / 30.4375) AS omset_per_bulan,
           100 * v.total_qty / v.item_semua_produk   AS pangsa_qty
    FROM versi v
    WHERE v.durasi_hari > 0 AND v.item_semua_produk > 0
),
banding AS (
    SELECT b.*,
           LAG(b.harga_jual)      OVER (PARTITION BY b.produk_id ORDER BY b.valid_from) AS harga_sebelumnya,
           LAG(b.qty_per_bulan)   OVER (PARTITION BY b.produk_id ORDER BY b.valid_from) AS qty_bln_sebelumnya,
           LAG(b.omset_per_bulan) OVER (PARTITION BY b.produk_id ORDER BY b.valid_from) AS omset_bln_sebelumnya,
           LAG(b.pangsa_qty)      OVER (PARTITION BY b.produk_id ORDER BY b.valid_from) AS pangsa_sebelumnya
    FROM bulanan b
)
SELECT produk_id, nama_produk, ukuran, valid_from, valid_to, is_current,
       harga_jual, harga_sebelumnya,
       total_qty,
       ROUND(qty_per_bulan, 1)   AS qty_per_bulan,
       ROUND(omset_per_bulan)    AS omset_per_bulan,
       ROUND(pangsa_qty, 2)      AS pangsa_qty_persen,
       ROUND(100 * (harga_jual - harga_sebelumnya) / harga_sebelumnya, 1)               AS perubahan_harga_persen,
       ROUND(100 * (qty_per_bulan - qty_bln_sebelumnya) / qty_bln_sebelumnya, 1)        AS perubahan_qty_mentah_persen,
       ROUND(100 * (pangsa_qty - pangsa_sebelumnya) / pangsa_sebelumnya, 1)             AS perubahan_pangsa_persen,
       ROUND(((pangsa_qty - pangsa_sebelumnya) / pangsa_sebelumnya)
             / NULLIF((harga_jual - harga_sebelumnya) / harga_sebelumnya, 0), 2)        AS elastisitas
FROM banding;
