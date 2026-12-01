"""
English labels for the Indonesian values stored in the databases.

The databases and the ETL keep their original (Indonesian) values; translation only happens
here, right before data is sent to the dashboard.
"""

import re

VALUES = {
    # unknown / missing
    "Tidak Diketahui": "Unknown",
    "Tidak Ada": "None",
    # days and day groups
    "Senin": "Monday",
    "Selasa": "Tuesday",
    "Rabu": "Wednesday",
    "Kamis": "Thursday",
    "Jumat": "Friday",
    "Sabtu": "Saturday",
    "Minggu": "Sunday",
    "Weekend (Sab-Min)": "Weekend (Sat-Sun)",
    "Weekday (Sen-Jum)": "Weekday (Mon-Fri)",
    # periods of the day (dim_jam)
    "Dini Hari": "Early morning",
    "Pagi": "Morning",
    "Siang": "Midday",
    "Sore": "Afternoon",
    "Malam": "Evening",
    # product categories
    "Kopi": "Coffee",
    "Non-Kopi": "Non-Coffee",
    "Makanan Ringan": "Snacks",
    # products
    "Kopi Susu Signature": "Signature Milk Coffee",
    "Es Kopi Aren": "Iced Palm Sugar Coffee",
    "Es Kopi Pandan": "Iced Pandan Coffee",
    "Croissant Coklat": "Chocolate Croissant",
    "Roti Bakar Keju": "Cheese Toast",
    "Pisang Goreng Nusantara": "Nusantara Fried Banana",
    # regions and outlet types
    "Jawa": "Java",
    "Ruko": "Shophouse",
    # staff
    "Kasir": "Cashier",
    "Aktif": "Active",
    "Nonaktif": "Inactive",
    "Baru (<1 th)": "New (<1 yr)",
    "Menengah (1-3 th)": "Mid (1-3 yrs)",
    "Senior (>3 th)": "Senior (>3 yrs)",
    # customers
    "Laki-laki": "Male",
    "Perempuan": "Female",
    # payment methods
    "Tunai": "Cash",
    "Non-Tunai": "Non-cash",
    "Kartu Kredit": "Credit Card",
    # promotions
    "Promo Jumat": "Friday Promo",
    "Diskon Member": "Member Discount",
    "Bundling Kopi + Snack": "Coffee + Snack Bundle",
    "Tanpa Promo": "No Promo",
    "Persentase": "Percentage",
    "Ber-Promo": "With promo",
    "Non-Promo": "Without promo",
    # ETL reject reasons (etl/transform.py)
    "qty tidak valid (<= 0)": "Invalid quantity (<= 0)",
    "harga_satuan tidak valid": "Invalid unit price (<= 0)",
    "outlet_id tidak ditemukan di dim_outlet": "Outlet not found in dim_outlet",
    "metode_id tidak ditemukan di dim_metode_bayar": "Payment method not found in dim_metode_bayar",
    "tipe_order tidak dikenal": "Unknown order type",
    "produk_id tidak ditemukan di dim_produk": "Product not found in dim_produk",
}


def tr(value):
    """Translate one value if it is a known Indonesian label; anything else is returned unchanged."""
    if isinstance(value, str):
        if value in VALUES:
            return VALUES[value]
        if " + " in value:  # category combos such as "Kopi + Makanan Ringan"
            return " + ".join(VALUES.get(p, p) for p in value.split(" + "))
    return value


# ------------------------------------------------------------------ console log lines
# The ETL and simulation scripts print Indonesian log messages. These rules rewrite them
# for display only; a line that matches no rule is shown unchanged.
_STAT_KEYS = {
    "'diekstrak'": "'extracted'",
    "'ditolak'": "'rejected'",
    "'dikoreksi'": "'corrected'",
    "'fakta'": "'fact_rows'",
    "'fakta_trx'": "'receipt_rows'",
    "'scd2_produk'": "'scd2_products'",
    "'scd2_customer'": "'scd2_customers'",
}

LOG_RULES = [
    (
        r"=== ETL run #(\d+) dimulai \| mode=(\w+) \| as_of=(\S+) ===",
        r"=== ETL run #\1 started | mode=\2 | as_of=\3 ===",
    ),
    (r"=== ETL run #(\d+) SUKSES dalam ([\d.]+) detik \|", r"=== ETL run #\1 SUCCEEDED in \2 seconds |"),
    (
        r"=== ETL run #(\d+) GAGAL \(perubahan di-rollback\) ===",
        r"=== ETL run #\1 FAILED (all changes rolled back) ===",
    ),
    (r"--- \[2/3\] TRANSFORM \(dimensi\)", "--- [2/3] TRANSFORM (dimensions)"),
    (
        r"--- \[3/3\] LOAD \(satu transaksi database: all-or-nothing\)",
        "--- [3/3] LOAD (one database transaction: all-or-nothing)",
    ),
    (r"Tabel master dibaca:", "Master tables read:"),
    (
        r"Transaksi baru: ([\d,]+) baris detail \(transaksi_id (\d+) s\.d\. (\d+)\)",
        r"New transactions: \1 detail rows (transaksi_id \2 to \3)",
    ),
    (
        r"MODE FULL: mengosongkan fakta, agregat, dan dimensi \(baris default dipertahankan\)",
        "FULL MODE: emptying facts, aggregates and dimensions (default rows are kept)",
    ),
    (r"(\w+): (\d+) baris diproses, (\d+) baru", r"\1: \2 rows processed, \3 new"),
    (
        r"dim_produk \(SCD2\): (\d+) versi baru, (\d+) versi lama disinkronkan",
        r"dim_produk (SCD2): \1 new versions, \2 existing versions synced",
    ),
    (
        r"dim_customer \(SCD2\): (\d+) pelanggan baru, (\d+) versi baru \(segmen berubah\), (\d+) update Type 1",
        r"dim_customer (SCD2): \1 new customers, \2 new versions (segment changed), \3 Type 1 updates",
    ),
    (
        r"Fact penjualan: ([\d,]+) baris OK, ([\d,]+) ditolak, ([\d,]+) subtotal dikoreksi",
        r"fact_penjualan: \1 rows OK, \2 rejected, \3 subtotals corrected",
    ),
    (r"Fakta dimuat:", "Facts loaded:"),
    (r"agg_penjualan_harian_outlet di-refresh untuk time_id", "agg_penjualan_harian_outlet refreshed for time_id"),
    (
        r"Tidak ada transaksi baru\. Hanya dimensi yang diperbarui\.",
        "No new transactions. Only dimensions were updated.",
    ),
    (
        r"(\d+) produk tanpa riwayat harga, memakai harga terkini sebagai versi awal",
        r"\1 products have no price history; using the current price as their first version",
    ),
    (
        r"Library 'holidays' tidak tersedia \((.*)\); is_holiday diisi 0",
        r"Library 'holidays' unavailable (\1); is_holiday set to 0",
    ),
    # scripts/simulate_changes.py
    (
        r"Transaksi terakhir di OLTP: (\S+) -> perubahan berlaku mulai (\S+)",
        r"Last transaction in the OLTP: \1 -> changes take effect from \2",
    ),
    (r"- harga (.+): ([\d,]+) -> ([\d,]+)", lambda m: f"- price of {tr(m[1])}: {m[2]} -> {m[3]}"),
    (r"- produk baru: (.+)", lambda m: f"- new product: {tr(m[1])}"),
    (
        r"- (\d+) pelanggan Regular -> Gold, (\d+) Gold -> Platinum",
        r"- \1 customers Regular -> Gold, \2 Gold -> Platinum",
    ),
    (r"- (\d+) pelanggan baru", r"- \1 new customers"),
    (
        r"- karyawan #(\d+) dipromosikan jadi Supervisor, alamat outlet #(\d+) diperbarui",
        r"- employee #\1 promoted to Supervisor, address of outlet #\2 updated",
    ),
    (
        r"- ([\d,]+) transaksi baru \(([\d,]+) baris detail\), (\S+) s\.d\. (\S+)",
        r"- \1 new transactions (\2 detail rows), \3 to \4",
    ),
    (r"Selanjutnya jalankan incremental load:", "Next, run the incremental load:"),
]
_COMPILED = [(re.compile(p), r) for p, r in LOG_RULES]


def tr_log(line: str) -> str:
    for pattern, repl in _COMPILED:
        line = pattern.sub(repl, line)
    if "{'" in line:
        for k, v in _STAT_KEYS.items():
            line = line.replace(k, v)
    return line
