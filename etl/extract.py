"""
EXTRACT - membaca data dari database operasional (OLTP).
  * Tabel master  : dibaca penuh setiap run (ukurannya kecil).
  * Transaksi     : dibaca INKREMENTAL memakai watermark transaksi_id
                    (hanya transaksi baru sejak run sukses terakhir).
"""

import logging

import pandas as pd
from sqlalchemy import text

log = logging.getLogger("etl.extract")


def baca_tabel_master(oltp) -> dict:
    q = lambda sql: pd.read_sql(text(sql), oltp)
    master = {
        "kategori": q("SELECT * FROM tb_kategori_produk"),
        "produk": q("SELECT * FROM tb_produk"),
        "riwayat_harga": q("SELECT * FROM tb_riwayat_harga ORDER BY produk_id, tgl_berlaku"),
        "outlet": q("SELECT * FROM tb_outlet"),
        "karyawan": q("SELECT * FROM tb_karyawan"),
        "customer": q("SELECT * FROM tb_customer"),
        "metode": q("SELECT * FROM tb_metode_bayar"),
        "promo": q("SELECT * FROM tb_promo"),
        "tipe_order": q("SELECT DISTINCT tipe_order FROM tb_transaksi"),
    }
    log.info("Tabel master dibaca: " + ", ".join(f"{k}={len(v)}" for k, v in master.items()))
    return master


def baca_batas_atas(oltp) -> int:
    """Snapshot batas atas transaksi_id agar transaksi yang masuk saat ETL berjalan tidak setengah terbaca."""
    return int(pd.read_sql(text("SELECT COALESCE(MAX(transaksi_id), 0) AS m FROM tb_transaksi"), oltp)["m"].iloc[0])


def baca_transaksi_baru(oltp, watermark_awal: int, batas_atas: int) -> pd.DataFrame:
    """Satu baris hasil = satu baris tb_transaksi_detail (sesuai GRAIN fact_penjualan)."""
    sql = text("""
        SELECT d.detail_id, d.transaksi_id, t.no_struk, t.tgl_transaksi, HOUR(t.jam) AS jam_id,
               t.outlet_id, t.karyawan_id, t.customer_id, t.metode_id, t.tipe_order,
               d.produk_id, d.promo_id, d.qty, d.harga_satuan, d.diskon, d.subtotal
        FROM tb_transaksi_detail d
        JOIN tb_transaksi t ON t.transaksi_id = d.transaksi_id
        WHERE t.transaksi_id > :awal AND t.transaksi_id <= :akhir
        ORDER BY d.detail_id
    """)
    df = pd.read_sql(sql, oltp, params={"awal": watermark_awal, "akhir": batas_atas})
    log.info(f"Transaksi baru: {len(df):,} baris detail (transaksi_id {watermark_awal + 1} s.d. {batas_atas})")
    return df
