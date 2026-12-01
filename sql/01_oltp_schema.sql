-- =====================================================================
-- DATABASE OPERASIONAL (OLTP) - KEDAI KOPI NUSANTARA
-- Struktur 3NF, 10 tabel. Dikembangkan dari 8 tabel di laporan UTS.
-- Tabel TAMBAHAN : tb_riwayat_harga, tb_metode_bayar
-- Kolom TAMBAHAN: no_struk, tipe_order, diskon, level_member, dll.
-- =====================================================================
DROP DATABASE IF EXISTS kedai_oltp;
CREATE DATABASE kedai_oltp CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
USE kedai_oltp;

CREATE TABLE tb_kategori_produk (
    kategori_id    INT AUTO_INCREMENT PRIMARY KEY,
    nama_kategori  VARCHAR(50) NOT NULL
) ENGINE=InnoDB;

CREATE TABLE tb_produk (
    produk_id      INT AUTO_INCREMENT PRIMARY KEY,
    nama_produk    VARCHAR(100) NOT NULL,
    kategori_id    INT NOT NULL,
    harga_jual     DECIMAL(10,2) NOT NULL,      -- harga TERKINI
    hpp            DECIMAL(10,2) NOT NULL,      -- HPP TERKINI
    ukuran         VARCHAR(10) NULL,            -- S / M / L (NULL untuk makanan)
    is_active      TINYINT(1) NOT NULL DEFAULT 1,
    CONSTRAINT fk_produk_kategori FOREIGN KEY (kategori_id) REFERENCES tb_kategori_produk(kategori_id)
) ENGINE=InnoDB;

-- Log perubahan harga (sumber histori untuk SCD Type 2 di dim_produk)
CREATE TABLE tb_riwayat_harga (
    riwayat_id     INT AUTO_INCREMENT PRIMARY KEY,
    produk_id      INT NOT NULL,
    harga_jual     DECIMAL(10,2) NOT NULL,
    hpp            DECIMAL(10,2) NOT NULL,
    tgl_berlaku    DATE NOT NULL,
    alasan         VARCHAR(100) NULL,
    UNIQUE KEY uq_riwayat (produk_id, tgl_berlaku),
    CONSTRAINT fk_riwayat_produk FOREIGN KEY (produk_id) REFERENCES tb_produk(produk_id)
) ENGINE=InnoDB;

CREATE TABLE tb_outlet (
    outlet_id      INT AUTO_INCREMENT PRIMARY KEY,
    nama_outlet    VARCHAR(100) NOT NULL,
    alamat         VARCHAR(200) NULL,
    kota           VARCHAR(50) NULL,
    region         VARCHAR(50) NULL,
    tipe_outlet    VARCHAR(20) NULL,            -- Mall / Ruko / Standalone
    tgl_buka       DATE NOT NULL
) ENGINE=InnoDB;

CREATE TABLE tb_karyawan (
    karyawan_id    INT AUTO_INCREMENT PRIMARY KEY,
    nama           VARCHAR(100) NOT NULL,
    jabatan        VARCHAR(50) NOT NULL,        -- Manager / Supervisor / Kasir / Barista
    outlet_id      INT NOT NULL,
    tgl_masuk      DATE NOT NULL,
    is_aktif       TINYINT(1) NOT NULL DEFAULT 1,
    CONSTRAINT fk_karyawan_outlet FOREIGN KEY (outlet_id) REFERENCES tb_outlet(outlet_id)
) ENGINE=InnoDB;

CREATE TABLE tb_customer (
    customer_id    INT AUTO_INCREMENT PRIMARY KEY,
    nama           VARCHAR(100) NOT NULL,
    jenis_kelamin  CHAR(1) NULL,                -- L / P
    tgl_lahir      DATE NULL,
    no_hp          VARCHAR(20) NULL,
    email          VARCHAR(100) NULL,
    kota           VARCHAR(50) NULL,
    tgl_daftar     DATE NOT NULL,
    level_member   VARCHAR(20) NOT NULL DEFAULT 'Regular'   -- Regular / Gold / Platinum
) ENGINE=InnoDB;

CREATE TABLE tb_metode_bayar (
    metode_id      INT AUTO_INCREMENT PRIMARY KEY,
    nama_metode    VARCHAR(30) NOT NULL,
    tipe_metode    VARCHAR(20) NOT NULL         -- Tunai / Non-Tunai / Digital
) ENGINE=InnoDB;

CREATE TABLE tb_promo (
    promo_id       INT AUTO_INCREMENT PRIMARY KEY,
    nama_promo     VARCHAR(100) NOT NULL,
    jenis_diskon   VARCHAR(20) NOT NULL,        -- Persentase / Nominal
    nilai_diskon   DECIMAL(10,2) NOT NULL,      -- persen (mis. 10) atau rupiah (mis. 5000)
    tgl_mulai      DATE NOT NULL,
    tgl_selesai    DATE NOT NULL,
    keterangan     VARCHAR(200) NULL
) ENGINE=InnoDB;

CREATE TABLE tb_transaksi (
    transaksi_id   INT AUTO_INCREMENT PRIMARY KEY,
    no_struk       VARCHAR(25) NOT NULL,
    tgl_transaksi  DATE NOT NULL,
    jam            TIME NOT NULL,
    outlet_id      INT NOT NULL,
    karyawan_id    INT NOT NULL,
    customer_id    INT NULL,                    -- NULL = walk-in (bukan member)
    metode_id      INT NOT NULL,
    tipe_order     VARCHAR(20) NOT NULL,        -- Dine-in / Takeaway / Online
    UNIQUE KEY uq_no_struk (no_struk),
    KEY idx_trx_tgl (tgl_transaksi),
    KEY idx_trx_outlet (outlet_id),
    CONSTRAINT fk_trx_outlet   FOREIGN KEY (outlet_id)   REFERENCES tb_outlet(outlet_id),
    CONSTRAINT fk_trx_karyawan FOREIGN KEY (karyawan_id) REFERENCES tb_karyawan(karyawan_id),
    CONSTRAINT fk_trx_customer FOREIGN KEY (customer_id) REFERENCES tb_customer(customer_id),
    CONSTRAINT fk_trx_metode   FOREIGN KEY (metode_id)   REFERENCES tb_metode_bayar(metode_id)
) ENGINE=InnoDB;

CREATE TABLE tb_transaksi_detail (
    detail_id      INT AUTO_INCREMENT PRIMARY KEY,
    transaksi_id   INT NOT NULL,
    produk_id      INT NOT NULL,
    promo_id       INT NULL,
    qty            INT NOT NULL,
    harga_satuan   DECIMAL(10,2) NOT NULL,
    diskon         DECIMAL(10,2) NOT NULL DEFAULT 0,   -- nominal potongan pada baris ini
    subtotal       DECIMAL(12,2) NOT NULL,             -- seharusnya qty*harga_satuan - diskon
    KEY idx_det_trx (transaksi_id),
    CONSTRAINT fk_det_trx    FOREIGN KEY (transaksi_id) REFERENCES tb_transaksi(transaksi_id),
    CONSTRAINT fk_det_produk FOREIGN KEY (produk_id)    REFERENCES tb_produk(produk_id),
    CONSTRAINT fk_det_promo  FOREIGN KEY (promo_id)     REFERENCES tb_promo(promo_id)
) ENGINE=InnoDB;
