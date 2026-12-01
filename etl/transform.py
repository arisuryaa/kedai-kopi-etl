"""
TRANSFORM - membersihkan, menstandarkan, dan membentuk data sesuai skema DWH.
Seluruh fungsi di sini murni pandas (tidak menyentuh database) sehingga mudah diuji.
"""

import logging
from datetime import date, timedelta

import numpy as np
import pandas as pd

log = logging.getLogger("etl.transform")

AKHIR = date(9999, 12, 31)  # penanda "masih berlaku" pada dimensi SCD Type 2
HARI = ["Senin", "Selasa", "Rabu", "Kamis", "Jumat", "Sabtu", "Minggu"]
BULAN = [
    "Januari",
    "Februari",
    "Maret",
    "April",
    "Mei",
    "Juni",
    "Juli",
    "Agustus",
    "September",
    "Oktober",
    "November",
    "Desember",
]


# ------------------------------------------------------------------ util teks
def _teks(s: pd.Series) -> pd.Series:
    """Trim + rapikan spasi ganda. NULL tetap NULL."""
    return s.astype("string").str.strip().str.replace(r"\s+", " ", regex=True)


def _normalisasi_hp(s: pd.Series) -> pd.Series:
    """+62812.., 62812.., 0812.. -> 0812.. ; format tidak valid -> NULL."""
    d = s.astype("string").str.replace(r"\D", "", regex=True)
    d = d.where(~d.str.startswith("62", na=False), "0" + d.str[2:])
    d = d.where(d.str.startswith("0", na=False))
    return d.where(d.str.len().between(10, 14))


# ---------------------------------------------------------------- dimensi
def transform_customer(cust: pd.DataFrame, as_of: date) -> pd.DataFrame:
    c = cust.copy()
    out = pd.DataFrame({"customer_id": c["customer_id"].astype(int)})
    out["nama_customer"] = _teks(c["nama"]).str.title()
    out["jenis_kelamin"] = c["jenis_kelamin"].map({"L": "Laki-laki", "P": "Perempuan"}).fillna("Tidak Diketahui")
    usia = (pd.Timestamp(as_of) - pd.to_datetime(c["tgl_lahir"])).dt.days / 365.25
    out["kelompok_usia"] = pd.cut(
        usia, [0, 20, 30, 40, 50, 200], right=False, labels=["<20", "20-29", "30-39", "40-49", "50+"]
    ).astype("object")
    out["kelompok_usia"] = out["kelompok_usia"].fillna("Tidak Diketahui")
    out["no_hp"] = _normalisasi_hp(c["no_hp"]).fillna("Tidak Diketahui")
    out["email"] = _teks(c["email"]).str.lower().fillna("Tidak Diketahui")
    out["kota"] = _teks(c["kota"]).str.title().fillna("Tidak Diketahui")
    out["tipe_pelanggan"] = "Member"
    out["segmen_customer"] = _teks(c["level_member"]).str.title().fillna("Regular")
    out["tgl_daftar"] = pd.to_datetime(c["tgl_daftar"]).dt.date
    for k in out.columns:
        if str(out[k].dtype) == "string":
            out[k] = out[k].astype(object)
    return out


def transform_produk_versi(produk, kategori, riwayat) -> pd.DataFrame:
    """Setiap baris tb_riwayat_harga = satu versi di dim_produk (SCD Type 2)."""
    info = produk[["produk_id", "nama_produk", "kategori_id", "ukuran", "harga_jual", "hpp"]].merge(
        kategori, on="kategori_id", how="left"
    )
    r = riwayat[["produk_id", "harga_jual", "hpp", "tgl_berlaku"]].merge(
        info[["produk_id", "nama_produk", "nama_kategori", "ukuran"]], on="produk_id", how="inner"
    )

    # produk yang belum punya riwayat -> buat versi tunggal dari harga terkini
    tanpa = info[~info["produk_id"].isin(riwayat["produk_id"])]
    if len(tanpa):
        log.warning(f"{len(tanpa)} produk tanpa riwayat harga, memakai harga terkini sebagai versi awal")
        extra = tanpa.assign(tgl_berlaku=date(2000, 1, 1))[
            ["produk_id", "harga_jual", "hpp", "tgl_berlaku", "nama_produk", "nama_kategori", "ukuran"]
        ]
        r = pd.concat([r, extra], ignore_index=True)

    r["valid_from"] = pd.to_datetime(r["tgl_berlaku"])
    r = r.sort_values(["produk_id", "valid_from"]).reset_index(drop=True)
    berikut = r.groupby("produk_id")["valid_from"].shift(-1)
    r["valid_to"] = [(x - timedelta(days=1)).date() if pd.notna(x) else AKHIR for x in berikut]
    r["is_current"] = berikut.isna().astype(int)
    r["valid_from"] = r["valid_from"].dt.date

    out = pd.DataFrame(
        {
            "produk_id": r["produk_id"].astype(int),
            "nama_produk": _teks(r["nama_produk"]).astype(object),
            "kategori": _teks(r["nama_kategori"]).astype(object),
            "ukuran": r["ukuran"].astype("object").where(r["ukuran"].notna(), "-"),
            "harga_jual": r["harga_jual"].astype(float),
            "hpp": r["hpp"].astype(float),
            "valid_from": r["valid_from"],
            "valid_to": r["valid_to"],
            "is_current": r["is_current"],
        }
    )
    out["margin_persen"] = ((out["harga_jual"] - out["hpp"]) / out["harga_jual"] * 100).round(2)
    return out


def transform_outlet(outlet: pd.DataFrame) -> pd.DataFrame:
    o = outlet.copy()
    for col in ["nama_outlet", "alamat", "kota", "region", "tipe_outlet"]:
        o[col] = _teks(o[col]).astype(object)
    o["tgl_buka"] = pd.to_datetime(o["tgl_buka"]).dt.date
    return o[["outlet_id", "nama_outlet", "alamat", "kota", "region", "tipe_outlet", "tgl_buka"]]


def transform_karyawan(kary: pd.DataFrame, outlet: pd.DataFrame, as_of: date) -> pd.DataFrame:
    k = kary.merge(outlet[["outlet_id", "nama_outlet"]], on="outlet_id", how="left")
    masa = (pd.Timestamp(as_of) - pd.to_datetime(k["tgl_masuk"])).dt.days / 365.25
    out = pd.DataFrame(
        {
            "karyawan_id": k["karyawan_id"].astype(int),
            "nama_karyawan": _teks(k["nama"]).str.title().astype(object),
            "jabatan": _teks(k["jabatan"]).astype(object),
            "outlet_penempatan": k["nama_outlet"].astype(object),
            "tgl_masuk": pd.to_datetime(k["tgl_masuk"]).dt.date,
            "masa_kerja_kategori": pd.cut(
                masa, [-100, 1, 3, 100], right=False, labels=["Baru (<1 th)", "Menengah (1-3 th)", "Senior (>3 th)"]
            ).astype("object"),
            "status_karyawan": np.where(k["is_aktif"] == 1, "Aktif", "Nonaktif"),
        }
    )
    return out


def transform_promo(promo: pd.DataFrame) -> pd.DataFrame:
    p = promo.copy()
    p["nama_promo"] = _teks(p["nama_promo"]).astype(object)
    p["jenis_diskon"] = _teks(p["jenis_diskon"]).astype(object)
    p["nilai_diskon"] = p["nilai_diskon"].astype(float)
    p["tgl_mulai"] = pd.to_datetime(p["tgl_mulai"]).dt.date
    p["tgl_selesai"] = pd.to_datetime(p["tgl_selesai"]).dt.date
    return p[["promo_id", "nama_promo", "jenis_diskon", "nilai_diskon", "tgl_mulai", "tgl_selesai"]]


def transform_metode(metode: pd.DataFrame) -> pd.DataFrame:
    m = metode.copy()
    m["nama_metode"] = _teks(m["nama_metode"]).astype(object)
    m["tipe_metode"] = _teks(m["tipe_metode"]).astype(object)
    return m[["metode_id", "nama_metode", "tipe_metode"]]


def transform_tipe_order(tipe: pd.DataFrame) -> pd.DataFrame:
    t = pd.DataFrame({"nama_tipe_order": _teks(tipe["tipe_order"]).astype(object)}).dropna().drop_duplicates()
    t["is_digital"] = (t["nama_tipe_order"] == "Online").astype(int)
    return t


def bangun_dim_waktu(tahun_awal: int, tahun_akhir: int) -> pd.DataFrame:
    """Dimensi waktu dibangkitkan (bukan dari OLTP): satu baris per tanggal, termasuk hari libur nasional."""
    try:
        import holidays

        libur = holidays.country_holidays("ID", years=range(tahun_awal, tahun_akhir + 1))
    except Exception as e:  # library opsional
        log.warning(f"Library 'holidays' tidak tersedia ({e}); is_holiday diisi 0")
        libur = {}
    tgl = pd.date_range(date(tahun_awal, 1, 1), date(tahun_akhir, 12, 31), freq="D")
    df = pd.DataFrame({"tanggal": tgl})
    df["time_id"] = df["tanggal"].dt.strftime("%Y%m%d").astype(int)
    df["hari_ke"] = df["tanggal"].dt.dayofweek + 1
    df["hari"] = df["hari_ke"].map(lambda i: HARI[i - 1])
    df["tanggal_ke"] = df["tanggal"].dt.day
    df["minggu_ke"] = df["tanggal"].dt.isocalendar().week.astype(int)
    df["bulan_no"] = df["tanggal"].dt.month
    df["bulan"] = df["bulan_no"].map(lambda i: BULAN[i - 1])
    df["tahun_bulan"] = df["tanggal"].dt.strftime("%Y-%m")
    df["kuartal"] = "Q" + ((df["bulan_no"] - 1) // 3 + 1).astype(str)
    df["semester"] = np.where(df["bulan_no"] <= 6, "S1", "S2")
    df["tahun"] = df["tanggal"].dt.year
    df["is_weekend"] = (df["hari_ke"] >= 6).astype(int)
    d = df["tanggal"].dt.date
    df["is_holiday"] = d.map(lambda x: 1 if x in libur else 0)
    df["nama_libur"] = d.map(lambda x: libur.get(x))
    df["tanggal"] = d
    return df[
        [
            "time_id",
            "tanggal",
            "hari",
            "hari_ke",
            "tanggal_ke",
            "minggu_ke",
            "bulan_no",
            "bulan",
            "tahun_bulan",
            "kuartal",
            "semester",
            "tahun",
            "is_weekend",
            "is_holiday",
            "nama_libur",
        ]
    ]


def bangun_dim_jam() -> pd.DataFrame:
    jam = np.arange(24)
    periode = np.select([jam < 6, jam < 11, jam < 15, jam < 18], ["Dini Hari", "Pagi", "Siang", "Sore"], "Malam")
    return pd.DataFrame(
        {
            "jam_id": jam,
            "label_jam": [f"{h:02d}:00-{h:02d}:59" for h in jam],
            "periode": periode,
            "is_peak_hour": np.isin(jam, [12, 13, 17, 18]).astype(int),
        }
    )


# ------------------------------------------------------------------- fakta
def _lookup_scd2(fakta: pd.DataFrame, dim: pd.DataFrame, nk: str, kolom: list) -> pd.DataFrame:
    """
    Mencari versi dimensi (SCD Type 2) yang BERLAKU pada tanggal transaksi:
    versi dengan valid_from terbesar yang <= tgl_transaksi. Jika transaksi lebih lama
    dari versi tertua, dipakai versi tertua.
    """
    f = fakta[[nk, "tgl_transaksi"]].copy()
    f["_idx"] = fakta.index
    f = f.dropna(subset=[nk]).sort_values("tgl_transaksi")
    f[nk] = f[nk].astype(int)
    d = dim[[nk, "valid_from"] + kolom].copy()
    d["valid_from"] = pd.to_datetime(d["valid_from"])
    d = d.sort_values("valid_from")
    d[nk] = d[nk].astype(int)
    m = pd.merge_asof(f, d, left_on="tgl_transaksi", right_on="valid_from", by=nk, direction="backward")
    tertua = d.drop_duplicates(nk, keep="first").set_index(nk)
    kosong = m[kolom[0]].isna() & m[nk].isin(tertua.index)
    for k in kolom:
        m.loc[kosong, k] = m.loc[kosong, nk].map(tertua[k])
    return m.set_index("_idx").reindex(fakta.index)[kolom]


def bangun_fact_penjualan(raw: pd.DataFrame, dim: dict, batch_id: int):
    """
    Mengembalikan (fact_df, reject_df, statistik).
    Aturan transformasi:
      total_penjualan = qty * harga_satuan - nilai_diskon
      total_hpp       = qty * hpp (HPP dari versi produk yang berlaku saat transaksi)
      total_profit    = total_penjualan - total_hpp
    """
    df = raw.copy()
    df["tgl_transaksi"] = pd.to_datetime(df["tgl_transaksi"])
    for c in ["qty", "harga_satuan", "diskon", "subtotal"]:
        df[c] = pd.to_numeric(df[c])
    df["alasan"] = pd.Series([None] * len(df), index=df.index, dtype="object")

    def tandai(mask, teks):
        df.loc[mask & df["alasan"].isna(), "alasan"] = teks

    # --- validasi dasar
    tandai(df["qty"].isna() | (df["qty"] <= 0), "qty tidak valid (<= 0)")
    tandai(df["harga_satuan"].isna() | (df["harga_satuan"] <= 0), "harga_satuan tidak valid")

    # --- lookup surrogate key (dimensi SCD Type 1)
    peta = lambda d, nk, sk: d.drop_duplicates(nk).set_index(nk)[sk]
    df["outlet_sk"] = df["outlet_id"].map(peta(dim["outlet"], "outlet_id", "outlet_sk"))
    tandai(df["outlet_sk"].isna(), "outlet_id tidak ditemukan di dim_outlet")
    df["metode_sk"] = df["metode_id"].map(peta(dim["metode"], "metode_id", "metode_sk"))
    tandai(df["metode_sk"].isna(), "metode_id tidak ditemukan di dim_metode_bayar")
    df["tipe_order_sk"] = df["tipe_order"].map(peta(dim["tipe_order"], "nama_tipe_order", "tipe_order_sk"))
    tandai(df["tipe_order_sk"].isna(), "tipe_order tidak dikenal")
    df["karyawan_sk"] = df["karyawan_id"].map(peta(dim["karyawan"], "karyawan_id", "karyawan_sk")).fillna(-1)
    df["promo_sk"] = df["promo_id"].astype("Int64").map(peta(dim["promo"], "promo_id", "promo_sk")).fillna(-1)

    # --- lookup dimensi SCD Type 2 (versi yang berlaku pada tanggal transaksi)
    hasil_p = _lookup_scd2(df, dim["produk"], "produk_id", ["produk_sk", "hpp"])
    df["produk_sk"], df["hpp"] = hasil_p["produk_sk"], hasil_p["hpp"]
    tandai(df["produk_sk"].isna(), "produk_id tidak ditemukan di dim_produk")

    hasil_c = _lookup_scd2(df, dim["customer"], "customer_id", ["customer_sk"])
    df["customer_sk"] = hasil_c["customer_sk"].fillna(-1)  # NULL / tak dikenal -> Walk-in

    # --- pisahkan reject
    reject = df[df["alasan"].notna()].copy()
    ok = df[df["alasan"].isna()].copy()

    # --- pra-kalkulasi
    ok["nilai_diskon"] = ok["diskon"].fillna(0).clip(lower=0)
    ok["total_penjualan"] = (ok["qty"] * ok["harga_satuan"] - ok["nilai_diskon"]).round(2)
    ok["total_hpp"] = (ok["qty"] * ok["hpp"]).round(2)
    ok["total_profit"] = (ok["total_penjualan"] - ok["total_hpp"]).round(2)
    dikoreksi = int(((ok["subtotal"] - ok["total_penjualan"]).abs() > 0.5).sum())

    fact = pd.DataFrame(
        {
            "time_id": ok["tgl_transaksi"].dt.strftime("%Y%m%d").astype(int),
            "jam_id": ok["jam_id"].astype(int),
            "produk_sk": ok["produk_sk"].astype(int),
            "outlet_sk": ok["outlet_sk"].astype(int),
            "customer_sk": ok["customer_sk"].astype(int),
            "karyawan_sk": ok["karyawan_sk"].astype(int),
            "promo_sk": ok["promo_sk"].astype(int),
            "metode_sk": ok["metode_sk"].astype(int),
            "tipe_order_sk": ok["tipe_order_sk"].astype(int),
            "no_struk": ok["no_struk"],
            "detail_id": ok["detail_id"].astype(int),
            "qty_terjual": ok["qty"].astype(int),
            "harga_satuan": ok["harga_satuan"],
            "nilai_diskon": ok["nilai_diskon"],
            "total_penjualan": ok["total_penjualan"],
            "total_hpp": ok["total_hpp"],
            "total_profit": ok["total_profit"],
            "batch_id": batch_id,
        }
    )
    rej = pd.DataFrame(
        {
            "run_id": batch_id,
            "sumber": "tb_transaksi_detail",
            "kunci_sumber": reject["detail_id"].astype(str),
            "alasan": reject["alasan"],
            "data_mentah": reject[raw.columns].apply(lambda r: r.to_json(date_format="iso"), axis=1)
            if len(reject)
            else [],
        }
    )
    stat = {"diekstrak": len(raw), "ditolak": len(reject), "dikoreksi": dikoreksi, "fakta": len(fact)}
    log.info(f"Fact penjualan: {len(fact):,} baris OK, {len(reject):,} ditolak, {dikoreksi:,} subtotal dikoreksi")
    return fact.reset_index(drop=True), rej.reset_index(drop=True), stat


def bangun_fact_transaksi(fact: pd.DataFrame, batch_id: int) -> pd.DataFrame:
    """Agregasi fact_penjualan ke grain 'satu struk'."""
    f = fact.assign(_promo=(fact["promo_sk"] != -1).astype(int))
    g = f.groupby("no_struk", sort=False)
    ft = g.agg(
        time_id=("time_id", "first"),
        jam_id=("jam_id", "first"),
        outlet_sk=("outlet_sk", "first"),
        customer_sk=("customer_sk", "first"),
        karyawan_sk=("karyawan_sk", "first"),
        metode_sk=("metode_sk", "first"),
        tipe_order_sk=("tipe_order_sk", "first"),
        jumlah_baris=("detail_id", "count"),
        jumlah_item=("qty_terjual", "sum"),
        total_diskon=("nilai_diskon", "sum"),
        total_penjualan=("total_penjualan", "sum"),
        total_hpp=("total_hpp", "sum"),
        total_profit=("total_profit", "sum"),
        has_promo=("_promo", "max"),
    ).reset_index()
    ft["batch_id"] = batch_id
    return ft
