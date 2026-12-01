"""
LOAD - memasukkan hasil transformasi ke data warehouse.
Semua fungsi menerima satu 'connection' yang berada di dalam SATU transaksi database,
sehingga bila ada error di tengah jalan seluruh perubahan di-rollback (all-or-nothing).
"""

import logging
from datetime import date, timedelta

import pandas as pd
from sqlalchemy import MetaData, Table, text
from sqlalchemy.dialects.mysql import insert as mysql_insert

from etl.transform import AKHIR

log = logging.getLogger("etl.load")


def siap_db(df: pd.DataFrame) -> pd.DataFrame:
    """Ubah NaN/NA/NaT menjadi None dan tipe numpy menjadi tipe Python agar aman dikirim ke MySQL."""
    out = df.astype(object)
    return out.where(out.notna(), None)


def _jumlah_baris(conn, tabel: str) -> int:
    return int(conn.execute(text(f"SELECT COUNT(*) FROM {tabel}")).scalar())


def _insert_df(conn, tabel: str, df: pd.DataFrame, chunk: int = 5000):
    """Bulk insert memakai executemany (jauh lebih cepat daripada to_sql method='multi')."""
    if df.empty:
        return
    tbl = Table(tabel, MetaData(), autoload_with=conn)
    records = siap_db(df).to_dict("records")
    for i in range(0, len(records), chunk):
        conn.execute(tbl.insert(), records[i : i + chunk])


# ---------------------------------------------------------------- reset (mode FULL)
def reset_dwh(conn):
    log.warning("MODE FULL: mengosongkan fakta, agregat, dan dimensi (baris default dipertahankan)")
    for t in ["agg_penjualan_harian_outlet", "fact_transaksi", "fact_penjualan"]:
        conn.execute(text(f"DELETE FROM {t}"))
    conn.execute(text("DELETE FROM dim_customer WHERE customer_sk <> -1"))
    conn.execute(text("DELETE FROM dim_promo WHERE promo_sk <> -1"))
    conn.execute(text("DELETE FROM dim_karyawan WHERE karyawan_sk <> -1"))
    for t in ["dim_produk", "dim_outlet", "dim_metode_bayar", "dim_tipe_order", "dim_jam", "dim_waktu"]:
        conn.execute(text(f"DELETE FROM {t}"))
    conn.execute(text("UPDATE etl_control SET nilai = 0 WHERE nama = 'last_transaksi_id'"))


# -------------------------------------------------------- SCD Type 0/1 (upsert)
def upsert_scd1(conn, tabel: str, df: pd.DataFrame, kunci: list) -> int:
    """INSERT ... ON DUPLICATE KEY UPDATE. Mengembalikan jumlah baris BARU."""
    if df.empty:
        return 0
    sebelum = _jumlah_baris(conn, tabel)
    tbl = Table(tabel, MetaData(), autoload_with=conn)
    stmt = mysql_insert(tbl)
    ubah = {c: stmt.inserted[c] for c in df.columns if c not in kunci}
    stmt = stmt.on_duplicate_key_update(**ubah) if ubah else stmt.prefix_with("IGNORE")
    records = siap_db(df).to_dict("records")
    for i in range(0, len(records), 2000):
        conn.execute(stmt, records[i : i + 2000])
    baru = _jumlah_baris(conn, tabel) - sebelum
    log.info(f"{tabel}: {len(df)} baris diproses, {baru} baru")
    return baru


# --------------------------------------------------- SCD Type 2 : dim_produk
def load_dim_produk_scd2(conn, versi: pd.DataFrame) -> int:
    """
    Sumber versi = tb_riwayat_harga. Versi yang belum ada di DWH di-INSERT (surrogate key baru);
    versi lama hanya disinkronkan valid_to / is_current-nya (riwayat harga tidak pernah ditimpa).
    """
    ada = pd.read_sql(text("SELECT produk_id, valid_from FROM dim_produk"), conn)
    kunci_ada = set(zip(ada["produk_id"].astype(int), pd.to_datetime(ada["valid_from"]).dt.date))
    v = versi.copy()
    v["_k"] = list(zip(v["produk_id"].astype(int), v["valid_from"]))
    baru = v[~v["_k"].isin(kunci_ada)].drop(columns="_k")
    lama = v[v["_k"].isin(kunci_ada)].drop(columns="_k")

    _insert_df(conn, "dim_produk", baru)
    if len(lama):
        conn.execute(
            text("""
            UPDATE dim_produk SET nama_produk = :nama_produk, kategori = :kategori, ukuran = :ukuran,
                   valid_to = :valid_to, is_current = :is_current
            WHERE produk_id = :produk_id AND valid_from = :valid_from"""),
            siap_db(
                lama[["produk_id", "nama_produk", "kategori", "ukuran", "valid_to", "is_current", "valid_from"]]
            ).to_dict("records"),
        )
    log.info(f"dim_produk (SCD2): {len(baru)} versi baru, {len(lama)} versi lama disinkronkan")
    return len(baru)


# -------------------------------------------------- SCD Type 2 : dim_customer
KOLOM_TIPE1_CUST = ["nama_customer", "jenis_kelamin", "kelompok_usia", "no_hp", "email", "kota"]
KOLOM_INSERT_CUST = [
    "customer_id",
    "nama_customer",
    "jenis_kelamin",
    "kelompok_usia",
    "no_hp",
    "email",
    "kota",
    "tipe_pelanggan",
    "segmen_customer",
    "tgl_daftar",
    "valid_from",
    "valid_to",
    "is_current",
]


def load_dim_customer_scd2(conn, src: pd.DataFrame, as_of: date) -> dict:
    """
    SCD Type 2 pada atribut `segmen_customer` (Regular -> Gold -> Platinum):
      - pelanggan baru          : INSERT versi pertama (valid_from = tgl_daftar)
      - segmen berubah          : tutup versi lama (is_current=0, valid_to=as_of-1) + INSERT versi baru
      - atribut lain berubah    : UPDATE (Type 1) pada semua versi pelanggan tsb.
    """
    cur = pd.read_sql(
        text("""
        SELECT customer_sk, customer_id, nama_customer, jenis_kelamin, kelompok_usia, no_hp, email, kota,
               segmen_customer, valid_from
        FROM dim_customer WHERE is_current = 1 AND customer_id <> 0"""),
        conn,
    )
    cur = cur.rename(columns={"valid_from": "valid_from_lama"})
    m = src.merge(cur, on="customer_id", how="left", suffixes=("", "_lama"), indicator=True)

    # 1) pelanggan baru
    baru = m[m["_merge"] == "left_only"].copy()
    baru["valid_from"] = baru["tgl_daftar"]
    baru["valid_to"] = AKHIR
    baru["is_current"] = 1
    _insert_df(conn, "dim_customer", baru[KOLOM_INSERT_CUST])

    ada = m[m["_merge"] == "both"].copy()

    # 2) segmen berubah -> versi baru
    ubah = ada[ada["segmen_customer"] != ada["segmen_customer_lama"]].copy()
    if len(ubah):
        vf_lama = pd.to_datetime(ubah["valid_from_lama"]).dt.date
        ubah["valid_from"] = [max(as_of, d + timedelta(days=1)) for d in vf_lama]
        ubah["valid_to"] = AKHIR
        ubah["is_current"] = 1
        tutup = [
            {"sk": int(sk), "vt": vf - timedelta(days=1)} for sk, vf in zip(ubah["customer_sk"], ubah["valid_from"])
        ]
        conn.execute(text("UPDATE dim_customer SET valid_to = :vt, is_current = 0 WHERE customer_sk = :sk"), tutup)
        _insert_df(conn, "dim_customer", ubah[KOLOM_INSERT_CUST])

    # 3) atribut Type 1 berubah -> UPDATE semua versi
    beda = pd.Series(False, index=ada.index)
    for k in KOLOM_TIPE1_CUST:
        beda |= ada[k].fillna("").astype(str) != ada[k + "_lama"].fillna("").astype(str)
    t1 = ada[beda]
    if len(t1):
        conn.execute(
            text("""
            UPDATE dim_customer SET nama_customer = :nama_customer, jenis_kelamin = :jenis_kelamin,
                   kelompok_usia = :kelompok_usia, no_hp = :no_hp, email = :email, kota = :kota
            WHERE customer_id = :customer_id"""),
            siap_db(t1[["customer_id"] + KOLOM_TIPE1_CUST]).to_dict("records"),
        )
    log.info(
        f"dim_customer (SCD2): {len(baru)} pelanggan baru, {len(ubah)} versi baru (segmen berubah), "
        f"{len(t1)} update Type 1"
    )
    return {"baru": len(baru), "versi_baru": len(ubah), "type1": len(t1)}


# ------------------------------------------------------------------- fakta
def baca_dimensi_untuk_lookup(conn) -> dict:
    q = lambda s: pd.read_sql(text(s), conn)
    return {
        "outlet": q("SELECT outlet_sk, outlet_id FROM dim_outlet"),
        "metode": q("SELECT metode_sk, metode_id FROM dim_metode_bayar"),
        "tipe_order": q("SELECT tipe_order_sk, nama_tipe_order FROM dim_tipe_order"),
        "karyawan": q("SELECT karyawan_sk, karyawan_id FROM dim_karyawan"),
        "promo": q("SELECT promo_sk, promo_id FROM dim_promo"),
        "produk": q("SELECT produk_sk, produk_id, hpp, valid_from FROM dim_produk"),
        "customer": q("SELECT customer_sk, customer_id, valid_from FROM dim_customer"),
    }


def load_fakta(conn, fact_penjualan: pd.DataFrame, fact_transaksi: pd.DataFrame, reject: pd.DataFrame):
    _insert_df(conn, "fact_penjualan", fact_penjualan)
    _insert_df(conn, "fact_transaksi", fact_transaksi)
    _insert_df(conn, "etl_reject", reject, chunk=500)
    log.info(
        f"Fakta dimuat: fact_penjualan={len(fact_penjualan):,}, fact_transaksi={len(fact_transaksi):,}, "
        f"reject={len(reject):,}"
    )


def refresh_agregat(conn, time_min: int, time_max: int):
    """Hitung ulang tabel agregat harian hanya untuk rentang tanggal yang terdampak batch ini."""
    p = {"a": int(time_min), "b": int(time_max)}
    conn.execute(text("DELETE FROM agg_penjualan_harian_outlet WHERE time_id BETWEEN :a AND :b"), p)
    conn.execute(
        text("""
        INSERT INTO agg_penjualan_harian_outlet
            (time_id, outlet_sk, jumlah_transaksi, jumlah_item, total_diskon, total_penjualan, total_profit)
        SELECT time_id, outlet_sk, COUNT(*), SUM(jumlah_item), SUM(total_diskon),
               SUM(total_penjualan), SUM(total_profit)
        FROM fact_transaksi WHERE time_id BETWEEN :a AND :b
        GROUP BY time_id, outlet_sk"""),
        p,
    )
    log.info(f"agg_penjualan_harian_outlet di-refresh untuk time_id {time_min}-{time_max}")


# ----------------------------------------------------------- watermark & log
def baca_watermark(dwh) -> int:
    with dwh.connect() as c:
        return int(c.execute(text("SELECT nilai FROM etl_control WHERE nama = 'last_transaksi_id'")).scalar())


def simpan_watermark(conn, nilai: int):
    conn.execute(text("UPDATE etl_control SET nilai = :v WHERE nama = 'last_transaksi_id'"), {"v": int(nilai)})


def mulai_log(dwh, mode: str, as_of: date) -> int:
    with dwh.begin() as c:
        r = c.execute(
            text("INSERT INTO etl_log (mode_run, as_of_date, start_time, status) VALUES (:m, :a, NOW(), 'RUNNING')"),
            {"m": mode, "a": as_of},
        )
        return int(r.lastrowid)


def selesai_log(dwh, run_id: int, status: str, stat: dict, pesan: str = ""):
    with dwh.begin() as c:
        c.execute(
            text("""
            UPDATE etl_log SET end_time = NOW(), status = :s, rows_extracted = :e, rows_rejected = :r,
                   rows_corrected = :c, rows_fact_penjualan = :fp, rows_fact_transaksi = :ft,
                   scd2_produk_baru = :sp, scd2_customer_baru = :sc, watermark_akhir = :w, pesan = :p
            WHERE run_id = :id"""),
            {
                "s": status,
                "e": stat.get("diekstrak", 0),
                "r": stat.get("ditolak", 0),
                "c": stat.get("dikoreksi", 0),
                "fp": stat.get("fakta", 0),
                "ft": stat.get("fakta_trx", 0),
                "sp": stat.get("scd2_produk", 0),
                "sc": stat.get("scd2_customer", 0),
                "w": stat.get("watermark"),
                "p": pesan[:60000],
                "id": run_id,
            },
        )
