"""
Generator data dummy untuk database OLTP kedai_oltp.

Pemakaian:
    python -m scripts.generate_dummy_data                 # 2024-01-01 s.d. 2026-09-30
    python -m scripts.generate_dummy_data --end 2025-06-30 --base 10   # versi kecil/cepat
    python -m scripts.generate_dummy_data --reset         # kosongkan OLTP lalu isi ulang

Data sengaja dibuat "kotor" sedikit (format nomor HP campur, huruf kapital kota tidak
konsisten, email kosong, qty <= 0, subtotal tidak cocok, nama/email kapital semua, nomor HP
bertanda "-" atau tidak valid, tgl_lahir masa depan, harga_satuan <= 0, diskon negatif) agar tahap TRANSFORM
pada ETL punya pekerjaan nyata.
"""

import argparse
import bisect
from datetime import date, timedelta

import numpy as np
import pandas as pd
from sqlalchemy import text

from config import get_oltp_engine

# --------------------------------------------------------------------------
# DATA REFERENSI
# --------------------------------------------------------------------------
KATEGORI = ["Kopi", "Non-Kopi", "Makanan Ringan"]

# nama, kategori, ukuran, harga awal, hpp awal, bobot popularitas, tgl peluncuran,
# perubahan harga [(tgl, harga, hpp), ...]
PRODUK = [
    ("Kopi Susu Signature", "Kopi", "M", 20000, 12000, 30, date(2024, 1, 1), [(date(2026, 4, 1), 22000, 13200)]),
    ("Kopi Susu Signature", "Kopi", "L", 25000, 15000, 10, date(2024, 1, 1), [(date(2026, 4, 1), 27500, 16500)]),
    ("Es Kopi Aren", "Kopi", "M", 22000, 13200, 22, date(2024, 1, 1), [(date(2025, 3, 1), 23000, 13800)]),
    ("Americano", "Kopi", "M", 18000, 10800, 10, date(2024, 1, 1), [(date(2025, 3, 1), 19000, 11400)]),
    ("Cappuccino", "Kopi", "M", 24000, 14400, 9, date(2024, 1, 1), [(date(2026, 4, 1), 26000, 15600)]),
    ("Cafe Latte", "Kopi", "M", 25000, 15000, 9, date(2024, 1, 1), [(date(2026, 4, 1), 27000, 16200)]),
    ("Espresso", "Kopi", "S", 15000, 9000, 4, date(2024, 1, 1), []),
    ("V60 Single Origin", "Kopi", "M", 30000, 18000, 3, date(2025, 6, 1), [(date(2026, 4, 1), 33000, 19800)]),
    ("Matcha Latte", "Non-Kopi", "M", 26000, 15600, 11, date(2024, 1, 1), [(date(2025, 3, 1), 27000, 16200)]),
    ("Chocolate Signature", "Non-Kopi", "M", 23000, 13800, 7, date(2024, 1, 1), []),
    ("Red Velvet Latte", "Non-Kopi", "M", 25000, 15000, 5, date(2024, 4, 1), []),
    ("Lemon Tea", "Non-Kopi", "M", 16000, 9600, 5, date(2024, 1, 1), []),
    ("Thai Tea", "Non-Kopi", "M", 18000, 10800, 5, date(2024, 8, 1), [(date(2026, 4, 1), 19000, 11400)]),
    (
        "Croissant Coklat",
        "Makanan Ringan",
        None,
        25000,
        15000,
        12,
        date(2024, 1, 1),
        [(date(2025, 3, 1), 26000, 15600)],
    ),
    ("Roti Bakar Keju", "Makanan Ringan", None, 20000, 12000, 6, date(2024, 1, 1), []),
    ("French Fries", "Makanan Ringan", None, 22000, 13200, 6, date(2024, 1, 1), []),
    ("Pisang Goreng Nusantara", "Makanan Ringan", None, 18000, 10800, 5, date(2024, 1, 1), []),
    ("Brownies", "Makanan Ringan", None, 24000, 14400, 5, date(2024, 1, 1), [(date(2026, 4, 1), 26000, 15600)]),
    ("Banana Bread", "Makanan Ringan", None, 21000, 12600, 4, date(2025, 9, 1), []),
]
POP_WEIGHT = {(p[0], p[2]): p[5] for p in PRODUK}

# nama, alamat, kota, region, tipe, tgl_buka, pengali keramaian
OUTLET = [
    ("Kedai Kopi Nusantara Legian", "Jl. Legian No. 88", "Kuta", "Bali", "Standalone", date(2023, 11, 1), 1.35),
    ("Kedai Kopi Nusantara Canggu", "Jl. Pantai Berawa No. 12", "Canggu", "Bali", "Ruko", date(2023, 12, 1), 1.20),
    ("Kedai Kopi Nusantara Ubud", "Jl. Raya Ubud No. 45", "Ubud", "Bali", "Standalone", date(2024, 6, 1), 0.90),
    ("Kedai Kopi Nusantara Malioboro", "Jl. Malioboro No. 101", "Yogyakarta", "Jawa", "Ruko", date(2024, 9, 1), 0.85),
    ("Kedai Kopi Nusantara Tunjungan", "Tunjungan Plaza Lt. 3", "Surabaya", "Jawa", "Mall", date(2025, 2, 1), 0.95),
]
OUTLET_MULT = {o[0]: o[6] for o in OUTLET}

METODE = [
    ("Tunai", "Tunai"),
    ("QRIS", "Digital"),
    ("Debit", "Non-Tunai"),
    ("E-Wallet", "Digital"),
    ("Kartu Kredit", "Non-Tunai"),
]

# nama, jenis, nilai, mulai, selesai, keterangan
PROMO = [
    ("Promo Jumat", "Persentase", 10, date(2024, 1, 1), date(2026, 12, 31), "Diskon 10% semua kopi setiap hari Jumat"),
    ("Diskon Member", "Persentase", 5, date(2024, 1, 1), date(2026, 12, 31), "Diskon 5% untuk member"),
    (
        "Bundling Kopi + Snack",
        "Nominal",
        5000,
        date(2025, 1, 1),
        date(2026, 12, 31),
        "Potongan Rp5.000 untuk snack jika beli kopi",
    ),
    ("Flash Sale 12.12 (2024)", "Persentase", 15, date(2024, 12, 12), date(2024, 12, 14), "Diskon 15% semua produk"),
    ("Flash Sale 12.12 (2025)", "Persentase", 15, date(2025, 12, 12), date(2025, 12, 14), "Diskon 15% semua produk"),
]

NAMA_DEPAN_BALI = ["Putu", "Made", "Kadek", "Komang", "Wayan", "Nyoman", "Ketut", "Gede", "Ayu", "Ni Luh"]
NAMA_DEPAN_JAWA = ["Budi", "Siti", "Agus", "Dewi", "Rani", "Dedi", "Sinta", "Eko", "Rina", "Joko", "Wulan", "Andi"]
NAMA_BELAKANG = [
    "Pradhitia",
    "Alyana",
    "Khrisna",
    "Suryani",
    "Wirawan",
    "Saputra",
    "Kusuma",
    "Permata",
    "Santoso",
    "Wijaya",
    "Lestari",
    "Utama",
    "Pratama",
    "Handayani",
    "Mahendra",
    "Putri",
    "Setiawan",
    "Adnyana",
    "Dharma",
    "Anggraini",
]
KOTA_CUSTOMER = [
    ("Denpasar", 30),
    ("Kuta", 12),
    ("Badung", 10),
    ("Gianyar", 6),
    ("Singaraja", 3),
    ("Yogyakarta", 10),
    ("Surabaya", 12),
    ("Sidoarjo", 4),
    ("Jakarta", 8),
    ("Malang", 5),
]

JAM_BUKA = np.arange(7, 22)
JAM_BOBOT = np.array([4, 7, 8, 8, 9, 11, 10, 8, 9, 10, 11, 10, 8, 6, 3], dtype=float)
JAM_BOBOT /= JAM_BOBOT.sum()

TGL_AWAL_DATA = date(2024, 1, 1)


# --------------------------------------------------------------------------
# SEED DATA REFERENSI
# --------------------------------------------------------------------------
def kosongkan_oltp(engine):
    with engine.begin() as conn:
        conn.execute(text("SET FOREIGN_KEY_CHECKS = 0"))
        for t in [
            "tb_transaksi_detail",
            "tb_transaksi",
            "tb_promo",
            "tb_metode_bayar",
            "tb_customer",
            "tb_karyawan",
            "tb_outlet",
            "tb_riwayat_harga",
            "tb_produk",
            "tb_kategori_produk",
        ]:
            conn.execute(text(f"TRUNCATE TABLE {t}"))
        conn.execute(text("SET FOREIGN_KEY_CHECKS = 1"))


def _nama_acak(rng, region):
    depan = NAMA_DEPAN_BALI if region == "Bali" else NAMA_DEPAN_JAWA
    return f"{rng.choice(depan)} {rng.choice(NAMA_BELAKANG)}"


SEED_KOTOR = 2024  # RNG terpisah: aliran acak utama (dan data bersihnya) tidak bergeser


def kotori_customer(cust: pd.DataFrame) -> pd.DataFrame:
    """Kekotoran tambahan pada master customer. Seluruhnya ditangani transform_customer."""
    rng = np.random.default_rng(SEED_KOTOR)
    c = cust.copy()
    n = len(c)

    u = rng.random(n)  # nama: HURUF BESAR / huruf kecil semua
    c.loc[u < 0.06, "nama"] = c.loc[u < 0.06, "nama"].str.upper()
    m = (u >= 0.06) & (u < 0.12)
    c.loc[m, "nama"] = c.loc[m, "nama"].str.lower()

    m = (rng.random(n) < 0.05) & c["email"].notna()  # email: kapital + spasi di tepi
    c.loc[m, "email"] = " " + c.loc[m, "email"].str.upper() + " "

    r = rng.random(n)  # no_hp: pemisah "-" dan nilai tidak valid
    m = c["no_hp"].str.startswith("08", na=False) & (r < 0.08)
    c.loc[m, "no_hp"] = c.loc[m, "no_hp"].map(lambda h: f"{h[:4]}-{h[4:8]}-{h[8:]}")
    m = c["no_hp"].notna() & (r >= 0.98)
    c.loc[m, "no_hp"] = rng.choice(["12345", "-", "belum ada", "0812"], size=int(m.sum()))

    m = rng.random(n) < 0.01  # tgl_lahir di masa depan
    c.loc[m, "tgl_lahir"] = [date(int(y), 1, 1) for y in rng.integers(2027, 2036, int(m.sum()))]

    m = rng.random(n) < 0.04  # kota: kapital selang-seling (dEnPaSaR)
    c.loc[m, "kota"] = c.loc[m, "kota"].map(
        lambda k: "".join(ch.lower() if i % 2 == 0 else ch.upper() for i, ch in enumerate(k))
    )
    return c


def kotori_detail(det: pd.DataFrame) -> pd.DataFrame:
    """Kekotoran tambahan pada detail transaksi: harga_satuan <= 0 (ditolak) dan diskon negatif (dikoreksi)."""
    rng = np.random.default_rng(SEED_KOTOR + 1)
    d = det.copy()
    u = rng.random(len(d))
    m = u < 0.001
    d.loc[m, "harga_satuan"] = rng.choice([0, -5000], size=int(m.sum()))
    m = (u >= 0.001) & (u < 0.003) & (d["diskon"] > 0)
    d.loc[m, "diskon"] = -d.loc[m, "diskon"]
    return d


def seed_referensi(engine, rng, jumlah_customer=3000):
    """Isi tabel master: kategori, produk, riwayat harga, outlet, karyawan, customer, metode, promo."""

    with engine.begin() as conn:
        if conn.execute(text("SELECT COUNT(*) FROM tb_kategori_produk")).scalar() > 0:
            raise SystemExit("Tabel OLTP sudah berisi data. Jalankan dengan --reset untuk mengisi ulang.")

        # kategori
        pd.DataFrame({"nama_kategori": KATEGORI}).to_sql("tb_kategori_produk", conn, if_exists="append", index=False)
        kat_id = {
            r.nama_kategori: r.kategori_id for r in conn.execute(text("SELECT * FROM tb_kategori_produk")).mappings()
        }

        # produk + riwayat harga
        produk_rows, riwayat_rows = [], []
        for i, (nama, kat, ukuran, harga, hpp, _, launch, perubahan) in enumerate(PRODUK, start=1):
            harga_skrg, hpp_skrg = (perubahan[-1][1], perubahan[-1][2]) if perubahan else (harga, hpp)
            produk_rows.append(
                dict(
                    produk_id=i,
                    nama_produk=nama,
                    kategori_id=kat_id[kat],
                    harga_jual=harga_skrg,
                    hpp=hpp_skrg,
                    ukuran=ukuran,
                    is_active=1,
                )
            )
            riwayat_rows.append(
                dict(
                    produk_id=i, harga_jual=harga, hpp=hpp, tgl_berlaku=launch, alasan="Harga awal / peluncuran produk"
                )
            )
            for tgl, h, c in perubahan:
                riwayat_rows.append(
                    dict(
                        produk_id=i,
                        harga_jual=h,
                        hpp=c,
                        tgl_berlaku=tgl,
                        alasan="Penyesuaian harga (kenaikan biaya bahan baku)",
                    )
                )
        pd.DataFrame(produk_rows).to_sql("tb_produk", conn, if_exists="append", index=False)
        pd.DataFrame(riwayat_rows).to_sql("tb_riwayat_harga", conn, if_exists="append", index=False)

        # outlet
        pd.DataFrame(
            [
                dict(nama_outlet=o[0], alamat=o[1], kota=o[2], region=o[3], tipe_outlet=o[4], tgl_buka=o[5])
                for o in OUTLET
            ]
        ).to_sql("tb_outlet", conn, if_exists="append", index=False)
        outlets = list(conn.execute(text("SELECT outlet_id, region, tgl_buka FROM tb_outlet")).mappings())

        # karyawan: 1 manager, 1 supervisor, 2 kasir, 3 barista per outlet (+ kasir tambahan)
        kary = []
        for o in outlets:
            buka = o["tgl_buka"]
            kary.append(
                dict(
                    nama=_nama_acak(rng, o["region"]),
                    jabatan="Manager",
                    outlet_id=o["outlet_id"],
                    tgl_masuk=buka - timedelta(days=30),
                    is_aktif=1,
                )
            )
            kary.append(
                dict(
                    nama=_nama_acak(rng, o["region"]),
                    jabatan="Supervisor",
                    outlet_id=o["outlet_id"],
                    tgl_masuk=buka - timedelta(days=14),
                    is_aktif=1,
                )
            )
            for _ in range(2):
                kary.append(
                    dict(
                        nama=_nama_acak(rng, o["region"]),
                        jabatan="Kasir",
                        outlet_id=o["outlet_id"],
                        tgl_masuk=buka - timedelta(days=7),
                        is_aktif=1,
                    )
                )
            for _ in range(3):
                kary.append(
                    dict(
                        nama=_nama_acak(rng, o["region"]),
                        jabatan="Barista",
                        outlet_id=o["outlet_id"],
                        tgl_masuk=buka - timedelta(days=int(rng.integers(7, 14))),
                        is_aktif=1,
                    )
                )
            # kasir tambahan yang masuk belakangan
            kary.append(
                dict(
                    nama=_nama_acak(rng, o["region"]),
                    jabatan="Kasir",
                    outlet_id=o["outlet_id"],
                    tgl_masuk=max(buka, date(2024, 1, 1)) + timedelta(days=int(rng.integers(120, 500))),
                    is_aktif=1,
                )
            )
        pd.DataFrame(kary).to_sql("tb_karyawan", conn, if_exists="append", index=False)

        # customer (urut berdasarkan tgl_daftar)
        total_hari = (date(2026, 9, 20) - TGL_AWAL_DATA).days
        tgl_daftar = sorted(
            TGL_AWAL_DATA + timedelta(days=int(d)) for d in rng.integers(0, total_hari, jumlah_customer)
        )
        kota_list = [k for k, _ in KOTA_CUSTOMER]
        kota_p = np.array([w for _, w in KOTA_CUSTOMER], dtype=float)
        kota_p /= kota_p.sum()
        cust = []
        for tgl in tgl_daftar:
            kota = str(rng.choice(kota_list, p=kota_p))
            region = "Bali" if kota in ("Denpasar", "Kuta", "Badung", "Gianyar", "Singaraja") else "Jawa"
            nama = _nama_acak(rng, region)
            lahir = date(1970, 1, 1) + timedelta(days=int(rng.integers(0, 36 * 365)))
            hp = "08" + str(rng.integers(1_000_000_00, 9_999_999_99)).zfill(9)
            email = f"{nama.lower().replace(' ', '.')}{int(rng.integers(1, 999))}@mail.com"
            level = str(rng.choice(["Regular", "Gold", "Platinum"], p=[0.70, 0.22, 0.08]))
            # ---- injeksi data kotor ----
            u = rng.random()
            if u < 0.08:
                kota = kota.upper()
            elif u < 0.14:
                kota = kota.lower() + " "
            if rng.random() < 0.12:
                email = None
            if rng.random() < 0.04:
                hp = None
            elif rng.random() < 0.20:
                hp = "+62" + hp[1:]
            elif rng.random() < 0.10:
                hp = "62" + hp[1:]
            if rng.random() < 0.03:
                nama = "  " + nama.replace(" ", "   ") + " "
            jk = None if rng.random() < 0.03 else str(rng.choice(["L", "P"]))
            cust.append(
                dict(
                    nama=nama,
                    jenis_kelamin=jk,
                    tgl_lahir=lahir if rng.random() > 0.05 else None,
                    no_hp=hp,
                    email=email,
                    kota=kota,
                    tgl_daftar=tgl,
                    level_member=level,
                )
            )
        kotori_customer(pd.DataFrame(cust)).to_sql(
            "tb_customer", conn, if_exists="append", index=False, method="multi", chunksize=1000
        )

        # metode bayar & promo
        pd.DataFrame(METODE, columns=["nama_metode", "tipe_metode"]).to_sql(
            "tb_metode_bayar", conn, if_exists="append", index=False
        )
        pd.DataFrame(
            PROMO, columns=["nama_promo", "jenis_diskon", "nilai_diskon", "tgl_mulai", "tgl_selesai", "keterangan"]
        ).to_sql("tb_promo", conn, if_exists="append", index=False)
    print("  Data master (kategori, produk, riwayat harga, outlet, karyawan, customer, metode, promo) terisi.")


# --------------------------------------------------------------------------
# KONTEKS (dibaca dari DB supaya simulate_changes.py bisa memakai ulang)
# --------------------------------------------------------------------------
class Konteks:
    def __init__(self, engine):
        q = lambda s: pd.read_sql(text(s), engine)
        kat = q("SELECT * FROM tb_kategori_produk")
        self.id_kopi = int(kat.loc[kat.nama_kategori == "Kopi", "kategori_id"].iloc[0])
        self.id_snack = int(kat.loc[kat.nama_kategori == "Makanan Ringan", "kategori_id"].iloc[0])

        prod = q("SELECT produk_id, nama_produk, kategori_id, ukuran FROM tb_produk")
        riw = q("SELECT produk_id, harga_jual, hpp, tgl_berlaku FROM tb_riwayat_harga ORDER BY produk_id, tgl_berlaku")
        self.produk = {}
        for r in prod.itertuples():
            h = riw[riw.produk_id == r.produk_id]
            self.produk[r.produk_id] = dict(
                nama=r.nama_produk,
                kategori_id=r.kategori_id,
                bobot=POP_WEIGHT.get((r.nama_produk, r.ukuran if isinstance(r.ukuran, str) else None), 5),
                tgl=[d for d in h.tgl_berlaku],
                harga=[float(x) for x in h.harga_jual],
                hpp=[float(x) for x in h.hpp],
            )
        self._cache_harian = {}

        outlet = q("SELECT outlet_id, nama_outlet, region, tgl_buka FROM tb_outlet")
        self.outlet = outlet.to_dict("records")
        kar = q(
            "SELECT karyawan_id, jabatan, outlet_id, tgl_masuk FROM tb_karyawan WHERE jabatan IN ('Kasir','Supervisor')"
        )
        self.kasir = {oid: g[["karyawan_id", "tgl_masuk"]].values.tolist() for oid, g in kar.groupby("outlet_id")}

        cust = q("SELECT customer_id, tgl_daftar FROM tb_customer ORDER BY tgl_daftar, customer_id")
        self.cust_id = cust.customer_id.to_numpy()
        self.cust_tgl = pd.to_datetime(cust.tgl_daftar).to_numpy().astype("datetime64[D]")

        promo = q("SELECT promo_id, nama_promo FROM tb_promo")
        self.promo = {r.nama_promo: int(r.promo_id) for r in promo.itertuples()}
        self.metode_id = q("SELECT metode_id FROM tb_metode_bayar ORDER BY metode_id").metode_id.tolist()
        self.metode_nama = dict(q("SELECT metode_id, nama_metode FROM tb_metode_bayar").values.tolist())

    def produk_aktif(self, d):
        """Daftar produk yang dijual pada tanggal d beserta harga, hpp, dan bobot (dengan efek elastisitas)."""
        if d in self._cache_harian:
            return self._cache_harian[d]
        hasil = []
        for pid, p in self.produk.items():
            if not p["tgl"] or p["tgl"][0] > d:
                continue
            i = bisect.bisect_right(p["tgl"], d) - 1
            harga, hpp = p["harga"][i], p["hpp"][i]
            bobot = p["bobot"] * (p["harga"][0] / harga) ** 0.8  # harga naik -> peminat sedikit turun
            hasil.append((pid, p["kategori_id"], harga, hpp, bobot))
        w = np.array([h[4] for h in hasil])
        self._cache_harian[d] = (hasil, w / w.sum())
        return self._cache_harian[d]


def _pilih_promo(ktx, d, kat_id, harga, qty, is_member, ada_kopi, ada_snack, rng):
    """Mengembalikan (promo_id, diskon) mengikuti prioritas: flash sale > jumat > bundling > member."""
    if rng.random() > 0.92:  # kasir kadang lupa input promo
        return None, 0.0
    total = harga * qty
    for nama, pct in (("Flash Sale 12.12 (2024)", 15), ("Flash Sale 12.12 (2025)", 15)):
        pid = ktx.promo.get(nama)
        tgl = {
            "Flash Sale 12.12 (2024)": (date(2024, 12, 12), date(2024, 12, 14)),
            "Flash Sale 12.12 (2025)": (date(2025, 12, 12), date(2025, 12, 14)),
        }[nama]
        if tgl[0] <= d <= tgl[1]:
            return pid, round(total * pct / 100 / 100) * 100
    if d.weekday() == 4 and kat_id == ktx.id_kopi:
        return ktx.promo["Promo Jumat"], round(total * 0.10 / 100) * 100
    if kat_id == ktx.id_snack and ada_kopi and d >= date(2025, 1, 1):
        return ktx.promo["Bundling Kopi + Snack"], min(5000.0, total)
    if is_member:
        return ktx.promo["Diskon Member"], round(total * 0.05 / 100) * 100
    return None, 0.0


# --------------------------------------------------------------------------
# GENERATOR TRANSAKSI
# --------------------------------------------------------------------------
def bangun_transaksi(ktx, mulai, selesai, trx_id_awal, detail_id_awal, rng, base=25):
    """Menghasilkan DataFrame transaksi & detail untuk rentang tanggal [mulai, selesai]."""
    trx_rows, det_rows = [], []
    trx_id, det_id = trx_id_awal, detail_id_awal
    d = mulai
    while d <= selesai:
        produk_hari, bobot = ktx.produk_aktif(d)
        wd = d.weekday()
        mult_hari = 1.6 if wd >= 5 else (1.15 if wd == 4 else 1.0)
        pertumbuhan = 1 + 0.12 * ((d - TGL_AWAL_DATA).days / 365)
        np_d = np.datetime64(d, "D")

        for o in ktx.outlet:
            if d < o["tgl_buka"]:
                continue
            musim = 1.0
            if o["region"] == "Bali":
                musim = {7: 1.2, 8: 1.25, 12: 1.3}.get(d.month, 1.0)
            elif d.month == 12:
                musim = 1.1
            lam = base * OUTLET_MULT.get(o["nama_outlet"], 1.0) * mult_hari * pertumbuhan * musim
            n = int(rng.poisson(lam))
            if n == 0:
                continue
            kode = o["nama_outlet"].split()[-1][:3].upper()

            jam = rng.choice(JAM_BUKA, size=n, p=JAM_BOBOT)
            menit = rng.integers(0, 60, n)
            detik = rng.integers(0, 60, n)
            urut = np.lexsort((detik, menit, jam))

            kasir_ok = [k for k, tm in ktx.kasir[o["outlet_id"]] if tm <= d]
            n_reg = int(np.searchsorted(ktx.cust_tgl, np_d, side="right"))

            for seq, idx_t in enumerate(urut, start=1):
                k = int(rng.choice([1, 2, 3, 4], p=[0.45, 0.35, 0.15, 0.05]))
                k = min(k, len(produk_hari))
                pilih = rng.choice(len(produk_hari), size=k, replace=False, p=bobot)
                baris = [produk_hari[i] for i in pilih]

                cust_id = None
                if n_reg > 0 and rng.random() < 0.45:
                    cust_id = int(ktx.cust_id[int(n_reg * rng.random() ** 1.6)])
                tipe = str(rng.choice(["Dine-in", "Takeaway", "Online"], p=[0.55, 0.30, 0.15]))
                if tipe == "Online":
                    metode = int(rng.choice([ktx.metode_id[1], ktx.metode_id[3]]))
                else:
                    metode = int(rng.choice(ktx.metode_id, p=[0.20, 0.40, 0.15, 0.20, 0.05]))

                trx_rows.append(
                    dict(
                        transaksi_id=trx_id,
                        no_struk=f"TRX-{d:%Y%m%d}-{kode}-{seq:04d}",
                        tgl_transaksi=d,
                        jam=f"{int(jam[idx_t]):02d}:{int(menit[idx_t]):02d}:{int(detik[idx_t]):02d}",
                        outlet_id=o["outlet_id"],
                        karyawan_id=int(rng.choice(kasir_ok)),
                        customer_id=cust_id,
                        metode_id=metode,
                        tipe_order=tipe,
                    )
                )

                ada_kopi = any(b[1] == ktx.id_kopi for b in baris)
                ada_snack = any(b[1] == ktx.id_snack for b in baris)
                for pid, kat_id, harga, _, _ in baris:
                    qty = int(rng.choice([1, 2, 3], p=[0.80, 0.15, 0.05]))
                    promo_id, diskon = _pilih_promo(
                        ktx, d, kat_id, harga, qty, cust_id is not None, ada_kopi, ada_snack, rng
                    )
                    subtotal = harga * qty - diskon
                    # ---- injeksi data kotor ----
                    u = rng.random()
                    if u < 0.0015:
                        qty = int(rng.choice([0, -1]))
                        subtotal = harga * qty
                    elif u < 0.0045:
                        subtotal += float(rng.choice([-1000, -500, 500, 1000]))
                    det_rows.append(
                        dict(
                            detail_id=det_id,
                            transaksi_id=trx_id,
                            produk_id=int(pid),
                            promo_id=promo_id,
                            qty=qty,
                            harga_satuan=harga,
                            diskon=diskon,
                            subtotal=subtotal,
                        )
                    )
                    det_id += 1
                trx_id += 1
        d += timedelta(days=1)
    return pd.DataFrame(trx_rows), pd.DataFrame(det_rows)


def simpan_transaksi(engine, trx, det):
    with engine.begin() as conn:
        trx.to_sql("tb_transaksi", conn, if_exists="append", index=False, method="multi", chunksize=2000)
        det.to_sql("tb_transaksi_detail", conn, if_exists="append", index=False, method="multi", chunksize=2000)


def main():
    ap = argparse.ArgumentParser(description="Generator data dummy OLTP Kedai Kopi Nusantara")
    ap.add_argument("--start", default="2024-01-01")
    ap.add_argument("--end", default="2026-09-30")
    ap.add_argument("--base", type=float, default=25, help="rata-rata transaksi/outlet/hari (sebelum pengali)")
    ap.add_argument("--customers", type=int, default=3000)
    ap.add_argument("--seed", type=int, default=42)
    ap.add_argument("--reset", action="store_true", help="kosongkan semua tabel OLTP dulu")
    a = ap.parse_args()

    engine = get_oltp_engine()
    rng = np.random.default_rng(a.seed)
    if a.reset:
        print("Mengosongkan tabel OLTP ...")
        kosongkan_oltp(engine)

    print("1/3 Mengisi data master ...")
    seed_referensi(engine, rng, a.customers)

    print("2/3 Membangkitkan transaksi ...")
    ktx = Konteks(engine)
    trx, det = bangun_transaksi(ktx, date.fromisoformat(a.start), date.fromisoformat(a.end), 1, 1, rng, a.base)
    det = kotori_detail(det)

    print(f"3/3 Menyimpan {len(trx):,} transaksi dan {len(det):,} baris detail ...")
    simpan_transaksi(engine, trx, det)
    print("Selesai.")


if __name__ == "__main__":
    main()
