# ETL Engine Kedai Kopi Nusantara
**OLTP MySQL → Data Warehouse MySQL** (Python + pandas + SQLAlchemy)

Pengembangan dari studi kasus UTS Pangkalan Data: skema OLTP diperluas dari 8 menjadi 10 tabel, DWH
berkembang dari 1 fakta + 6 dimensi menjadi **2 fakta + 1 tabel agregat + 9 dimensi**, dan dilengkapi
ETL engine yang benar-benar berjalan (incremental load, SCD Type 2, data quality, logging, rollback).

---

## 1. Struktur Project

```
kedai_kopi_etl/
├── config.py                  # koneksi database (ubah password di sini)
├── requirements.txt
├── sql/
│   ├── 01_oltp_schema.sql     # database operasional kedai_oltp (10 tabel, 3NF)
│   ├── 02_dwh_schema.sql      # data warehouse dwh_kedai_kopi (tabel + 11 view analisis)
│   └── 03_analysis_queries.sql# query OLAP untuk verifikasi & demo
├── scripts/
│   ├── setup_db.py            # membuat kedua database dari file SQL
│   ├── generate_dummy_data.py # mengisi OLTP dengan data dummy (sengaja ada data kotor)
│   └── simulate_changes.py    # simulasi perubahan harga/level member/transaksi baru
├── etl/
│   ├── extract.py             # E : baca OLTP (master penuh, transaksi inkremental)
│   ├── transform.py           # T : bersihkan, standarkan, hitung pre-kalkulasi, lookup SK
│   ├── load.py                # L : upsert SCD1, SCD2, bulk insert fakta, agregat, log
│   └── main.py                # orkestrasi: python -m etl.main
├── api/                       # backend dasbor (FastAPI): menjalankan view/query dan proses ETL
├── web/                       # frontend dasbor (React + shadcn/ui)
└── run_ui.py                  # menjalankan dasbor (API + frontend) dengan satu perintah
```

## 2. Prasyarat & Instalasi

- Python 3.10+
- MySQL 8.0+ (atau MariaDB 10.5+). **Wajib 8.0+** karena view memakai CTE dan window function.
- Library: `pip install -r requirements.txt`

Buka `config.py`, isi `DB_PASSWORD` (dan `DB_USER` bila bukan `root`). Alternatif: set environment variable
`DB_USER`, `DB_PASSWORD`, `DB_HOST`, `DB_PORT`.

## 3. Cara Menjalankan (Progress Pertama)

Jalankan dari folder root project, berurutan:

```bash
python -m scripts.setup_db            # 1. buat database kedai_oltp & dwh_kedai_kopi
python -m scripts.generate_dummy_data # 2. isi OLTP (+/- 167 ribu transaksi, 1,5-2 menit)
python -m etl.main --full             # 3. ETL: OLTP -> DWH (+/- 1 menit)
```

Lalu buka `sql/03_analysis_queries.sql` di MySQL Workbench untuk membuktikan DWH sudah terisi.
Untuk uji cepat gunakan data kecil: `python -m scripts.generate_dummy_data --end 2024-06-30 --base 10`.

> `setup_db` menjalankan `DROP DATABASE` pada kedua database tersebut. Jangan pakai nama database penting milikmu.

### Demo incremental load & SCD Type 2

```bash
python -m scripts.simulate_changes          # ubah harga, naikkan level member, tambah transaksi 7 hari
python -m etl.main --as-of 2026-10-01       # hanya transaksi baru yang diproses
```

Cek hasilnya (query no. 11 dan 12 di `03_analysis_queries.sql`): harga produk punya versi baru, pelanggan
yang naik level punya dua baris (lama `is_current=0`, baru `is_current=1`), transaksi lama tetap terhubung
ke harga lama.

Opsi ETL: `--full` (kosongkan DWH lalu muat ulang), `--as-of YYYY-MM-DD` (tanggal efektif perubahan SCD2,
default hari ini).

### Dasbor (web UI)

Dasbor di browser untuk presentasi tanpa perlu membuka MySQL. Semua analisis dari `sql/02_dwh_schema.sql` /
`sql/03_analysis_queries.sql` ditampilkan sebagai grafik dan tabel (masing-masing beserta SQL-nya), tombol untuk
menjalankan `simulate_changes` dan ETL dengan output konsol langsung, serta histori SCD Type 2 dan hasil
pembersihan data.

Prasyarat tambahan: **Node.js 20+** (untuk frontend). Lalu dari folder root project:

```powershell
.venv\Scripts\python -m pip install -r requirements.txt   # sekali saja (menambah FastAPI + uvicorn)
.venv\Scripts\python run_ui.py                            # menjalankan semuanya, membuka http://localhost:5173
```

Saat pertama kali dijalankan, `npm install` dijalankan otomatis di `web/`. Kedua database harus sudah dibuat dan
terisi (langkah 1–3 di atas). Tekan `Ctrl+C` untuk berhenti. API menghitung semua halaman di awal (sekitar
1 menit) dan setiap kali ETL selesai, sehingga halaman langsung terbuka saat demo.

## 4. Desain Database

### 4.1 OLTP (`kedai_oltp`) – 10 tabel

| Tabel | Keterangan | Perubahan dari UTS |
|---|---|---|
| tb_kategori_produk, tb_produk | master produk, harga & HPP terkini | + `is_active` |
| **tb_riwayat_harga** | log perubahan harga/HPP per tanggal berlaku | **baru** – sumber SCD2 |
| tb_outlet | 5 outlet (3 Bali, 2 Jawa) | + `tipe_outlet`, `tgl_buka` |
| tb_karyawan | staf per outlet | + `is_aktif` |
| tb_customer | member | + `jenis_kelamin`, `tgl_lahir`, `level_member` |
| **tb_metode_bayar** | Tunai, QRIS, Debit, E-Wallet, Kartu Kredit | **baru** |
| tb_promo | 5 promo (persentase & nominal) | `persen_diskon` → `nilai_diskon` + `jenis_diskon` |
| tb_transaksi | header struk | + `no_struk` (VARCHAR), `tipe_order`, `metode_id` |
| tb_transaksi_detail | item per struk | + `diskon` (nominal) |

`tb_transaksi.customer_id` NULL berarti pelanggan walk-in.

### 4.2 Data Warehouse (`dwh_kedai_kopi`) – Galaxy Schema

```mermaid
erDiagram
    dim_waktu ||--o{ fact_penjualan : time_id
    dim_jam ||--o{ fact_penjualan : jam_id
    dim_produk ||--o{ fact_penjualan : produk_sk
    dim_outlet ||--o{ fact_penjualan : outlet_sk
    dim_customer ||--o{ fact_penjualan : customer_sk
    dim_karyawan ||--o{ fact_penjualan : karyawan_sk
    dim_promo ||--o{ fact_penjualan : promo_sk
    dim_metode_bayar ||--o{ fact_penjualan : metode_sk
    dim_tipe_order ||--o{ fact_penjualan : tipe_order_sk
    dim_waktu ||--o{ fact_transaksi : time_id
    dim_jam ||--o{ fact_transaksi : jam_id
    dim_outlet ||--o{ fact_transaksi : outlet_sk
    dim_customer ||--o{ fact_transaksi : customer_sk
    dim_karyawan ||--o{ fact_transaksi : karyawan_sk
    dim_metode_bayar ||--o{ fact_transaksi : metode_sk
    dim_tipe_order ||--o{ fact_transaksi : tipe_order_sk
    fact_transaksi ||--o{ agg_penjualan_harian_outlet : "diringkas per hari+outlet"
```

| Tabel | Grain / Tipe SCD | Isi utama |
|---|---|---|
| **fact_penjualan** | 1 item produk dalam 1 struk | qty_terjual, harga_satuan, nilai_diskon, total_penjualan, total_hpp, total_profit, `no_struk` (degenerate dim) |
| **fact_transaksi** | 1 struk | jumlah_baris, jumlah_item, total_diskon/penjualan/hpp/profit, has_promo |
| agg_penjualan_harian_outlet | 1 outlet per hari (periodic snapshot) | pengganti *materialized view* (MySQL tidak punya) |
| dim_waktu | SCD 0 | tanggal, hari, minggu, bulan, kuartal, semester, tahun, is_weekend, **is_holiday + nama_libur** |
| dim_jam | SCD 0 | 24 jam, periode (Pagi/Siang/Sore/Malam), is_peak_hour |
| **dim_produk** | **SCD 2** | harga_jual, hpp, margin, valid_from, valid_to, is_current |
| **dim_customer** | **SCD 2** (atribut `segmen_customer`) | kelompok_usia, kota, tipe_pelanggan, segmen |
| dim_outlet, dim_karyawan, dim_promo, dim_metode_bayar | SCD 1 | |
| dim_tipe_order | SCD 0/1 | Dine-in / Takeaway / Online |
| etl_control, etl_log, etl_reject | kontrol | watermark, riwayat run, baris ditolak |

Baris default dengan surrogate key `-1`: **Walk-in** (dim_customer), **Tanpa Promo** (dim_promo),
**Tidak Diketahui** (dim_karyawan), agar FK di tabel fakta tidak pernah NULL.
`valid_to = 9999-12-31` menandai versi yang masih berlaku.

## 5. Cara Kerja ETL

```
EXTRACT                       TRANSFORM                          LOAD (1 transaksi DB, all-or-nothing)
tabel master (penuh)  ──►  bersihkan & standarkan dimensi ──►  dim_waktu/jam/metode/tipe/outlet/karyawan/promo (upsert)
tb_riwayat_harga      ──►  versi harga (valid_from/to)    ──►  dim_produk  (SCD2)
tb_customer           ──►  deteksi perubahan level        ──►  dim_customer (SCD2)
transaksi_id > watermark ► lookup SK + pra-kalkulasi,     ──►  fact_penjualan, fact_transaksi, etl_reject
                           validasi, reject                    refresh agg_penjualan_harian_outlet,
                                                               update watermark, tulis etl_log
```

**Aturan transformasi**

| Aspek | Aturan |
|---|---|
| Nomor HP | `+62812…`, `62812…`, `0812…` → `0812…`; tidak valid → "Tidak Diketahui" |
| Teks | trim, spasi ganda dirapikan, kota & nama di-Title Case (`DENPASAR `→`Denpasar`) |
| NULL | email/HP/kota/jenis kelamin kosong → "Tidak Diketahui"; ukuran makanan → `-` |
| Atribut turunan | kelompok_usia (dari tgl_lahir), masa_kerja_kategori, margin_persen, is_holiday |
| Pra-kalkulasi | `total_penjualan = qty × harga_satuan − diskon`, `total_hpp = qty × hpp` (HPP versi saat transaksi), `total_profit = total_penjualan − total_hpp` |
| Validasi | `qty ≤ 0` atau harga tidak valid → **ditolak** ke `etl_reject` (data mentah disimpan sebagai JSON) |
| Koreksi | `subtotal` OLTP ≠ hasil hitung ulang → dihitung ulang dan dicatat di `rows_corrected` |
| SCD2 produk | lookup dengan `merge_asof`: versi dengan `valid_from` terbesar ≤ tanggal transaksi |
| Incremental | watermark `last_transaksi_id` + batas atas snapshot; tidak ada duplikat (UNIQUE `detail_id`) |
| Atomik | seluruh LOAD di dalam satu transaksi; jika error → rollback, run tercatat `FAILED` di `etl_log` |

## 6. Hasil Verifikasi (data default: 2024-01-01 s.d. 2026-09-30)

> Angka di bagian ini diukur **sebelum** penambahan data kotor ekstra di `generate_dummy_data.py`
> (`kotori_customer`, `kotori_detail`). Setelah OLTP dibuat ulang, jumlah baris ditolak dan dikoreksi serta
> total omzet akan sedikit berbeda; ukur ulang dengan `etl_log` dan query no. 13.

- OLTP: 167.465 transaksi, 301.351 baris detail → DWH: 300.900 baris `fact_penjualan` + 451 ditolak (qty ≤ 0)
- Total omzet OLTP (baris valid) = total `fact_penjualan` = `fact_transaksi` = `agg_penjualan_harian_outlet` = **Rp 8.074.919.000**
- Harga di fakta cocok dengan versi `dim_produk` yang berlaku pada tanggal transaksi (0 selisih)
- Incremental tanpa data baru → 0 baris tambahan; setelah `simulate_changes` → hanya transaksi baru yang masuk, 3 versi produk dan 50 versi/baris pelanggan baru
- Hasil analisis dekat dengan asumsi Bab 4 UTS (weekday ±144 transaksi/hari, weekend ±224, kontribusi Kopi ±57%)

## 7. Catatan Penting

- **Sensitivitas harga:** qty mentah per bulan naik setelah kenaikan harga karena bisnis tumbuh dan outlet
  bertambah, bukan karena harga. Karena itu `vw_sensitivitas_harga` menghitung elastisitas dari **perubahan pangsa
  qty** produk terhadap total item semua produk pada periode yang sama (kolom `perubahan_qty_mentah_persen`
  tetap ditampilkan sebagai pembanding).
- `dim_customer` SCD2: histori level member hanya bisa dilacak sejak ETL mendeteksi perubahan (OLTP hanya
  menyimpan level terkini). Pelanggan lama mendapat versi pertama dengan `valid_from = tgl_daftar`.
- Data dummy bersifat acak (seed 42); angka akan sama setiap kali dijalankan dengan parameter yang sama.

## 8. Troubleshooting

| Masalah | Solusi |
|---|---|
| `Access denied for user` | isi `DB_PASSWORD` / `DB_USER` di `config.py` |
| `Can't connect to MySQL server` | pastikan MySQL berjalan (XAMPP/Workbench) dan port 3306 benar |
| `cryptography package is required` | `pip install cryptography` |
| Error pada pembuatan view (CTE/window) | versi MySQL < 8.0; upgrade ke 8.0+ |
| `Tabel OLTP sudah berisi data` | jalankan `generate_dummy_data` dengan `--reset`, atau ulangi `setup_db` |
| Ingin ETL ulang dari nol | `python -m etl.main --full` |
