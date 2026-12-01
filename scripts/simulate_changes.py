"""
Mensimulasikan aktivitas bisnis SETELAH ETL pertama, supaya incremental load & SCD Type 2 bisa didemonstrasikan:

  1. Kenaikan harga 2 produk            -> versi baru di dim_produk (SCD Type 2)
  2. Pelanggan naik level member        -> versi baru di dim_customer (SCD Type 2)
  3. Produk baru + pelanggan baru       -> baris baru di dimensi
  4. Karyawan dipromosikan, alamat outlet berubah -> UPDATE di dimensi (SCD Type 1)
  5. Transaksi baru N hari berikutnya   -> hanya ini yang diambil oleh incremental load

Pemakaian:
    python -m scripts.simulate_changes            # 7 hari transaksi baru
    python -m scripts.simulate_changes --days 14
Setelah selesai, skrip mencetak perintah ETL yang harus dijalankan.
"""

import argparse
from datetime import timedelta

import numpy as np
import pandas as pd
from sqlalchemy import text

from config import get_oltp_engine
from scripts.generate_dummy_data import Konteks, bangun_transaksi, simpan_transaksi


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--days", type=int, default=7)
    ap.add_argument("--base", type=float, default=25)
    ap.add_argument("--seed", type=int, default=7)
    a = ap.parse_args()

    engine = get_oltp_engine()
    rng = np.random.default_rng(a.seed)

    with engine.begin() as c:
        terakhir = c.execute(text("SELECT MAX(tgl_transaksi) FROM tb_transaksi")).scalar()
        efektif = terakhir + timedelta(days=1)
        print(f"Transaksi terakhir di OLTP: {terakhir} -> perubahan berlaku mulai {efektif}")

        # 1) kenaikan harga
        for nama, naik in (("Es Kopi Aren", 2000), ("Cafe Latte", 1500)):
            pid, harga, hpp = c.execute(
                text("SELECT produk_id, harga_jual, hpp FROM tb_produk WHERE nama_produk = :n LIMIT 1"), {"n": nama}
            ).one()
            baru_h, baru_c = (float(harga) + naik, round((float(harga) + naik) * 0.6 / 100) * 100)
            c.execute(
                text("UPDATE tb_produk SET harga_jual = :h, hpp = :c WHERE produk_id = :p"),
                {"h": baru_h, "c": baru_c, "p": pid},
            )
            c.execute(
                text(
                    "INSERT INTO tb_riwayat_harga (produk_id, harga_jual, hpp, tgl_berlaku, alasan) "
                    "VALUES (:p, :h, :c, :t, 'Simulasi: penyesuaian harga')"
                ),
                {"p": pid, "h": baru_h, "c": baru_c, "t": efektif},
            )
            print(f"  - harga {nama}: {float(harga):,.0f} -> {baru_h:,.0f}")

        # 3a) produk baru
        kid = c.execute(text("SELECT kategori_id FROM tb_kategori_produk WHERE nama_kategori = 'Kopi'")).scalar()
        r = c.execute(
            text(
                "INSERT INTO tb_produk (nama_produk, kategori_id, harga_jual, hpp, ukuran) "
                "VALUES ('Es Kopi Pandan', :k, 24000, 14400, 'M')"
            ),
            {"k": kid},
        )
        c.execute(
            text(
                "INSERT INTO tb_riwayat_harga (produk_id, harga_jual, hpp, tgl_berlaku, alasan) "
                "VALUES (:p, 24000, 14400, :t, 'Peluncuran produk baru')"
            ),
            {"p": r.lastrowid, "t": efektif},
        )
        print("  - produk baru: Es Kopi Pandan")

        # 2) naik level member
        reg = [
            x[0]
            for x in c.execute(
                text(
                    "SELECT customer_id FROM tb_customer WHERE level_member = 'Regular' AND tgl_daftar < :t "
                    "ORDER BY RAND() LIMIT 25"
                ),
                {"t": efektif},
            )
        ]
        gold = [
            x[0]
            for x in c.execute(
                text(
                    "SELECT customer_id FROM tb_customer WHERE level_member = 'Gold' AND tgl_daftar < :t "
                    "ORDER BY RAND() LIMIT 5"
                ),
                {"t": efektif},
            )
        ]
        for ids, lvl in ((reg, "Gold"), (gold, "Platinum")):
            for cid in ids:
                c.execute(text("UPDATE tb_customer SET level_member = :l WHERE customer_id = :i"), {"l": lvl, "i": cid})
        print(f"  - {len(reg)} pelanggan Regular -> Gold, {len(gold)} Gold -> Platinum")

        # 3b) pelanggan baru
        baru = [
            dict(
                nama=f"Pelanggan Baru {i}",
                jenis_kelamin="P" if i % 2 else "L",
                tgl_lahir="1998-05-17",
                no_hp=f"0812000{i:04d}",
                email=f"baru{i}@mail.com",
                kota="Denpasar",
                tgl_daftar=efektif,
                level_member="Regular",
            )
            for i in range(1, 21)
        ]
        pd.DataFrame(baru).to_sql("tb_customer", c, if_exists="append", index=False)
        print("  - 20 pelanggan baru")

        # 4) SCD Type 1
        kid2 = c.execute(
            text(
                "SELECT karyawan_id FROM tb_karyawan WHERE jabatan = 'Kasir' AND outlet_id = 3 "
                "ORDER BY karyawan_id LIMIT 1"
            )
        ).scalar()
        c.execute(text("UPDATE tb_karyawan SET jabatan = 'Supervisor' WHERE karyawan_id = :k"), {"k": kid2})
        c.execute(text("UPDATE tb_outlet SET alamat = 'Jl. Legian No. 90 (pindah gedung)' WHERE outlet_id = 1"))
        print(f"  - karyawan #{kid2} dipromosikan jadi Supervisor, alamat outlet #1 diperbarui")

    # 5) transaksi baru
    ktx = Konteks(engine)
    with engine.connect() as c:
        tid = c.execute(text("SELECT MAX(transaksi_id) FROM tb_transaksi")).scalar() + 1
        did = c.execute(text("SELECT MAX(detail_id) FROM tb_transaksi_detail")).scalar() + 1
    trx, det = bangun_transaksi(ktx, efektif, efektif + timedelta(days=a.days - 1), tid, did, rng, a.base)
    simpan_transaksi(engine, trx, det)
    print(
        f"  - {len(trx):,} transaksi baru ({len(det):,} baris detail), {efektif} s.d. {efektif + timedelta(days=a.days - 1)}"
    )

    print("\nSelanjutnya jalankan incremental load:")
    print(f"    python -m etl.main --as-of {efektif}")


if __name__ == "__main__":
    main()
