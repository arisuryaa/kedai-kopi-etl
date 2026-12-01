"""
ETL ENGINE - Kedai Kopi Nusantara  (OLTP MySQL  ->  Data Warehouse MySQL)

Pemakaian (jalankan dari folder root project):
    python -m etl.main                  # incremental load (hanya transaksi baru)
    python -m etl.main --full           # kosongkan DWH lalu muat ulang semuanya
    python -m etl.main --as-of 2026-10-01   # tanggal efektif untuk perubahan SCD Type 2 (default: hari ini)
"""
import argparse
import logging
import time
import traceback
from datetime import date

import pandas as pd

from config import get_dwh_engine, get_oltp_engine
from etl import extract, load, transform

logging.basicConfig(level=logging.INFO, format="%(asctime)s | %(levelname)-7s | %(name)-13s | %(message)s",
                    datefmt="%H:%M:%S")
log = logging.getLogger("etl.main")


def jalankan(full: bool, as_of: date):
    oltp, dwh = get_oltp_engine(), get_dwh_engine()
    mode = "FULL" if full else "INCREMENTAL"
    run_id = load.mulai_log(dwh, mode, as_of)
    t0 = time.time()
    log.info(f"=== ETL run #{run_id} dimulai | mode={mode} | as_of={as_of} ===")
    stat = {}
    try:
        # ------------------------------------------------------------ EXTRACT
        log.info("--- [1/3] EXTRACT")
        master = extract.baca_tabel_master(oltp)
        wm_awal = 0 if full else load.baca_watermark(dwh)
        batas = extract.baca_batas_atas(oltp)
        raw = extract.baca_transaksi_baru(oltp, wm_awal, batas)
        stat["diekstrak"] = len(raw)

        # ---------------------------------------------------------- TRANSFORM
        log.info("--- [2/3] TRANSFORM (dimensi)")
        d_cust = transform.transform_customer(master["customer"], as_of)
        d_prod = transform.transform_produk_versi(master["produk"], master["kategori"], master["riwayat_harga"])
        d_outlet = transform.transform_outlet(master["outlet"])
        d_kary = transform.transform_karyawan(master["karyawan"], master["outlet"], as_of)
        d_promo = transform.transform_promo(master["promo"])
        d_metode = transform.transform_metode(master["metode"])
        d_tipe = transform.transform_tipe_order(master["tipe_order"])
        d_jam = transform.bangun_dim_jam()
        tgl = pd.to_datetime(raw["tgl_transaksi"]) if len(raw) else pd.Series([pd.Timestamp(as_of)])
        d_waktu = transform.bangun_dim_waktu(min(tgl.min().year, as_of.year), max(tgl.max().year, as_of.year))

        # --------------------------------------------------------------- LOAD
        log.info("--- [3/3] LOAD (satu transaksi database: all-or-nothing)")
        with dwh.begin() as conn:
            if full:
                load.reset_dwh(conn)
            load.upsert_scd1(conn, "dim_waktu", d_waktu, ["time_id"])
            load.upsert_scd1(conn, "dim_jam", d_jam, ["jam_id"])
            load.upsert_scd1(conn, "dim_metode_bayar", d_metode, ["metode_id"])
            load.upsert_scd1(conn, "dim_tipe_order", d_tipe, ["nama_tipe_order"])
            load.upsert_scd1(conn, "dim_outlet", d_outlet, ["outlet_id"])
            load.upsert_scd1(conn, "dim_karyawan", d_kary, ["karyawan_id"])
            load.upsert_scd1(conn, "dim_promo", d_promo, ["promo_id"])
            stat["scd2_produk"] = load.load_dim_produk_scd2(conn, d_prod)
            hasil_c = load.load_dim_customer_scd2(conn, d_cust, as_of)
            stat["scd2_customer"] = hasil_c["baru"] + hasil_c["versi_baru"]

            if len(raw):
                dims = load.baca_dimensi_untuk_lookup(conn)
                fact, rej, s = transform.bangun_fact_penjualan(raw, dims, run_id)
                stat.update(s)
                fact_trx = transform.bangun_fact_transaksi(fact, run_id)
                stat["fakta_trx"] = len(fact_trx)
                load.load_fakta(conn, fact, fact_trx, rej)
                load.refresh_agregat(conn, fact["time_id"].min(), fact["time_id"].max())
            else:
                log.info("Tidak ada transaksi baru. Hanya dimensi yang diperbarui.")
            load.simpan_watermark(conn, batas)
            stat["watermark"] = batas

        load.selesai_log(dwh, run_id, "SUCCESS", stat)
        log.info(f"=== ETL run #{run_id} SUKSES dalam {time.time() - t0:.1f} detik | {stat} ===")
    except Exception:
        load.selesai_log(dwh, run_id, "FAILED", stat, traceback.format_exc())
        log.error(f"=== ETL run #{run_id} GAGAL (perubahan di-rollback) ===")
        raise


def main():
    ap = argparse.ArgumentParser(description="ETL Engine Kedai Kopi Nusantara")
    ap.add_argument("--full", action="store_true", help="full load: kosongkan DWH lalu muat ulang")
    ap.add_argument("--as-of", default=date.today().isoformat(), help="tanggal efektif SCD2 (YYYY-MM-DD)")
    a = ap.parse_args()
    jalankan(a.full, date.fromisoformat(a.as_of))


if __name__ == "__main__":
    main()
