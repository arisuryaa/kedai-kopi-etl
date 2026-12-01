"""
Dashboard API for the Kedai Kopi Nusantara data warehouse.

Start it from the project root:
    python -m uvicorn api.main:app --port 8000
(or use `python run_ui.py`, which also starts the React dashboard).

The analysis endpoints run the views from sql/02_dwh_schema.sql and the queries from
sql/03_analysis_queries.sql. Every result is returned together with its SQL.
"""

import functools
import inspect
import json
import logging
import threading
from contextlib import asynccontextmanager
from datetime import date
from typing import Annotated

import pandas as pd
from fastapi import FastAPI, HTTPException, Query
from pydantic import BaseModel, Field

from api import jobs
from api.db import dataset, dwh, one, oltp, rows, time_id_to_date
from api.translate import tr

log = logging.getLogger("api")

# ------------------------------------------------------------------ result cache
# The analysis views scan ~300k fact rows and take several seconds each. Results are kept in
# memory and cleared whenever a job (simulation / ETL run) finishes, then computed again.
_cache: dict = {}
_cached_endpoints: list = []


def cached(func):
    signature = inspect.signature(func)

    @functools.wraps(func)
    def wrapper(*args, **kwargs):
        bound = signature.bind(*args, **kwargs)
        bound.apply_defaults()  # revenue() and revenue(year=None) share one cache entry
        key = (func.__name__, tuple(bound.arguments.items()))
        if key not in _cache:
            _cache[key] = func(*args, **kwargs)
        return _cache[key]

    _cached_endpoints.append(wrapper)
    return wrapper


def _warm_cache():
    for endpoint in _cached_endpoints:
        try:
            endpoint()
        except Exception as e:  # the dashboard shows the error when the page is opened
            log.warning(f"Could not pre-compute {endpoint.__name__}: {e}")
    try:  # the year filters: pre-compute every year, not only the latest one
        for r in rows("SELECT tahun FROM vw_omset_tahunan"):
            revenue(year=int(r["tahun"]))
            categories(year=int(r["tahun"]))
    except Exception as e:
        log.warning(f"Could not pre-compute the yearly pages: {e}")


def _refresh_cache():
    _cache.clear()
    threading.Thread(target=_warm_cache, daemon=True).start()


jobs.on_finish.append(_refresh_cache)


@asynccontextmanager
async def lifespan(app):
    _refresh_cache()  # pre-compute every page in the background when the server starts
    yield


app = FastAPI(title="Kedai Kopi Nusantara - Dashboard API", lifespan=lifespan)


@app.exception_handler(Exception)
async def db_error_handler(request, exc):  # pragma: no cover - shows a readable message in the UI
    from fastapi.responses import JSONResponse

    return JSONResponse(status_code=500, content={"detail": f"{type(exc).__name__}: {exc}"})


# =============================================================================== overview
@app.get("/api/health")
def health():
    """Checks that both databases answer."""
    status = {}
    for name, engine in (("oltp", oltp()), ("dwh", dwh())):
        try:
            with engine.connect() as c:
                c.exec_driver_sql("SELECT 1")
            status[name] = "ok"
        except Exception as e:
            status[name] = f"{type(e).__name__}: {e}"
    return status


@app.get("/api/overview")
@cached
def overview():
    totals = one("""
        SELECT SUM(total_penjualan) AS revenue, SUM(total_profit) AS profit, SUM(total_hpp) AS cogs,
               SUM(total_diskon) AS discount, COUNT(*) AS transactions, SUM(jumlah_item) AS items,
               MIN(time_id) AS first_day, MAX(time_id) AS last_day
        FROM fact_transaksi""")
    totals["first_day"] = time_id_to_date(totals.get("first_day"))
    totals["last_day"] = time_id_to_date(totals.get("last_day"))
    counts = one("""
        SELECT (SELECT COUNT(*) FROM dim_outlet) AS outlets,
               (SELECT COUNT(*) FROM dim_customer WHERE is_current = 1 AND customer_id <> 0) AS members,
               (SELECT COUNT(*) FROM dim_produk WHERE is_current = 1) AS products,
               (SELECT COUNT(*) FROM dim_karyawan WHERE karyawan_id <> 0) AS employees""")
    source = one(
        """SELECT (SELECT COUNT(*) FROM tb_transaksi) AS transactions,
                  (SELECT COUNT(*) FROM tb_transaksi_detail) AS detail_rows""",
        engine=oltp(),
    )
    return {
        "totals": totals,
        "counts": counts,
        "source": source,
        "last_run": one("SELECT * FROM etl_log ORDER BY run_id DESC LIMIT 1"),
        # query 0 of 03_analysis_queries.sql
        "table_sizes": dataset("""
            SELECT 'dim_waktu' tabel, COUNT(*) baris FROM dim_waktu
            UNION ALL SELECT 'dim_jam', COUNT(*) FROM dim_jam
            UNION ALL SELECT 'dim_produk', COUNT(*) FROM dim_produk
            UNION ALL SELECT 'dim_outlet', COUNT(*) FROM dim_outlet
            UNION ALL SELECT 'dim_customer', COUNT(*) FROM dim_customer
            UNION ALL SELECT 'dim_karyawan', COUNT(*) FROM dim_karyawan
            UNION ALL SELECT 'dim_promo', COUNT(*) FROM dim_promo
            UNION ALL SELECT 'dim_metode_bayar', COUNT(*) FROM dim_metode_bayar
            UNION ALL SELECT 'dim_tipe_order', COUNT(*) FROM dim_tipe_order
            UNION ALL SELECT 'fact_penjualan', COUNT(*) FROM fact_penjualan
            UNION ALL SELECT 'fact_transaksi', COUNT(*) FROM fact_transaksi
            UNION ALL SELECT 'agg_penjualan_harian_outlet', COUNT(*) FROM agg_penjualan_harian_outlet"""),
        "monthly": dataset("SELECT * FROM vw_omset_bulanan ORDER BY tahun, bulan_no"),
    }


# =============================================================================== analysis
def _latest_year() -> int:
    return int(one("SELECT MAX(tahun) AS y FROM vw_omset_tahunan").get("y") or date.today().year)


@app.get("/api/analysis/revenue")
@cached
def revenue(year: int | None = None):
    year = year or _latest_year()
    return {
        "year": year,
        "yearly": dataset("SELECT * FROM vw_omset_tahunan ORDER BY tahun"),
        "monthly": dataset("SELECT * FROM vw_omset_bulanan WHERE tahun = :year ORDER BY bulan_no", {"year": year}),
    }


@app.get("/api/analysis/time-patterns")
@cached
def time_patterns():
    return {
        "weekday_weekend": dataset("SELECT * FROM vw_weekday_weekend"),
        "hourly": dataset("""
            SELECT j.periode, j.label_jam, COUNT(*) AS jumlah_struk, ROUND(AVG(t.total_penjualan)) AS rata_struk
            FROM fact_transaksi t JOIN dim_jam j ON j.jam_id = t.jam_id
            GROUP BY j.periode, j.jam_id, j.label_jam ORDER BY j.jam_id"""),
        "holiday": dataset("""
            SELECT w.is_holiday, COUNT(DISTINCT w.time_id) AS jumlah_hari,
                   ROUND(SUM(a.total_penjualan) / COUNT(DISTINCT w.time_id)) AS rata_omset_per_hari
            FROM agg_penjualan_harian_outlet a JOIN dim_waktu w ON w.time_id = a.time_id
            GROUP BY w.is_holiday"""),
    }


@app.get("/api/analysis/outlets")
@cached
def outlets():
    return {
        "regions": dataset("""
            SELECT o.region, SUM(t.total_penjualan) AS omset, SUM(t.total_profit) AS profit
            FROM fact_transaksi t JOIN dim_outlet o ON o.outlet_sk = t.outlet_sk
            GROUP BY o.region"""),
        "outlets": dataset("SELECT * FROM vw_performa_outlet ORDER BY region, total_omset DESC"),
    }


@app.get("/api/analysis/categories")
@cached
def categories(year: int | None = None):
    year = year or _latest_year()
    return {
        "year": year,
        "yearly": dataset("SELECT * FROM vw_kategori_tahunan ORDER BY tahun, kategori"),
        "segments": dataset(
            """
            SELECT kategori, tipe_pelanggan, SUM(qty_terjual) qty, SUM(omset) omset
            FROM vw_kategori_segmen WHERE tahun = :year
            GROUP BY kategori, tipe_pelanggan ORDER BY kategori, tipe_pelanggan""",
            {"year": year},
        ),
    }


@app.get("/api/analysis/best-sellers")
@cached
def best_sellers(limit: Annotated[int, Query(ge=1, le=50)] = 10):
    return {
        "products": dataset("SELECT * FROM vw_best_seller ORDER BY peringkat LIMIT :limit", {"limit": limit}),
        "combos": dataset("""
            SELECT combo, COUNT(*) AS jumlah_struk FROM (
                SELECT f.no_struk, GROUP_CONCAT(DISTINCT p.kategori ORDER BY p.kategori SEPARATOR ' + ') AS combo
                FROM fact_penjualan f JOIN dim_produk p ON p.produk_sk = f.produk_sk
                GROUP BY f.no_struk HAVING COUNT(DISTINCT p.kategori) > 1
            ) x GROUP BY combo ORDER BY jumlah_struk DESC"""),
    }


@app.get("/api/analysis/promotions")
@cached
def promotions():
    return {
        "by_promo": dataset("SELECT * FROM vw_total_diskon_promo"),
        "promo_vs_none": dataset("SELECT * FROM vw_promo_vs_nonpromo"),
    }


@app.get("/api/analysis/staff")
@cached
def staff(limit: Annotated[int, Query(ge=1, le=100)] = 10):
    return {
        "staff": dataset(
            "SELECT * FROM vw_produktivitas_karyawan ORDER BY jumlah_transaksi DESC LIMIT :limit", {"limit": limit}
        )
    }


@app.get("/api/analysis/price-sensitivity")
@cached
def price_sensitivity(product: str | None = None):
    names = rows(
        """SELECT nama_produk, COUNT(*) AS versi FROM dim_produk
           GROUP BY nama_produk ORDER BY versi DESC, nama_produk""",
        translate=False,
    )
    options = [{"value": n["nama_produk"], "label": tr(n["nama_produk"]), "versions": n["versi"]} for n in names]
    product = product or (options[0]["value"] if options else "")
    return {
        "products": options,
        "product": product,
        "versions": dataset(
            """
            SELECT produk_sk, nama_produk, ukuran, harga_jual, hpp, valid_from, valid_to, is_current
            FROM dim_produk WHERE nama_produk = :product ORDER BY ukuran, valid_from""",
            {"product": product},
        ),
        "elasticity": dataset("""
            SELECT nama_produk, ukuran, valid_from, harga_jual, pangsa_qty_persen,
                   perubahan_harga_persen, perubahan_qty_mentah_persen, perubahan_pangsa_persen, elastisitas
            FROM vw_sensitivitas_harga WHERE perubahan_harga_persen IS NOT NULL
            ORDER BY nama_produk, ukuran, valid_from"""),
    }


# =============================================================================== ETL pipeline
def _watermark() -> int:
    return int(one("SELECT nilai FROM etl_control WHERE nama = 'last_transaksi_id'").get("nilai") or 0)


@app.get("/api/pipeline/status")
def pipeline_status():
    wm = _watermark()
    pending = one(
        """SELECT COUNT(*) AS transactions, MIN(tgl_transaksi) AS first_date, MAX(tgl_transaksi) AS last_date
           FROM tb_transaksi WHERE transaksi_id > :wm""",
        {"wm": wm},
        engine=oltp(),
    )
    source = one("SELECT MAX(transaksi_id) AS max_id, MAX(tgl_transaksi) AS last_date FROM tb_transaksi", engine=oltp())
    loaded = one("SELECT MAX(time_id) AS last_day FROM fact_transaksi")
    job = jobs.current()
    return {
        "watermark": wm,
        "source_max_id": source.get("max_id"),
        "source_last_date": source.get("last_date"),
        "warehouse_last_date": time_id_to_date(loaded.get("last_day")),
        "pending": pending,
        # the SCD2 effective date that matches the pending data (what simulate_changes suggests)
        "suggested_as_of": pending.get("first_date") or date.today().isoformat(),
        "last_run": one("SELECT * FROM etl_log ORDER BY run_id DESC LIMIT 1"),
        "job": job.view(len(job.lines)) if job else None,
    }


@app.get("/api/pipeline/history")
def pipeline_history():
    # query 13 of 03_analysis_queries.sql
    return {
        "runs": dataset("""
            SELECT run_id, mode_run, status, start_time, end_time, rows_extracted, rows_rejected, rows_corrected,
                   rows_fact_penjualan, rows_fact_transaksi, scd2_produk_baru, scd2_customer_baru, watermark_akhir
            FROM etl_log ORDER BY run_id DESC LIMIT 20""")
    }


@app.get("/api/pipeline/changes")
@cached
def pipeline_changes():
    """What the latest successful run loaded, plus the SCD Type 2 history it maintains."""
    run = one("SELECT * FROM etl_log WHERE status = 'SUCCESS' ORDER BY run_id DESC LIMIT 1")
    batch = {}
    if run:
        batch = one(
            """SELECT COUNT(*) AS fact_rows, COUNT(DISTINCT no_struk) AS receipts, MIN(time_id) AS first_day,
                      MAX(time_id) AS last_day, SUM(total_penjualan) AS revenue
               FROM fact_penjualan WHERE batch_id = :id""",
            {"id": run["run_id"]},
        )
        batch["first_day"] = time_id_to_date(batch.get("first_day"))
        batch["last_day"] = time_id_to_date(batch.get("last_day"))
    return {
        "run": run,
        "batch": batch,
        "products": dataset("""
            SELECT produk_sk, produk_id, nama_produk, ukuran, harga_jual, hpp, valid_from, valid_to, is_current
            FROM dim_produk
            WHERE produk_id IN (SELECT produk_id FROM dim_produk GROUP BY produk_id HAVING COUNT(*) > 1)
            ORDER BY nama_produk, ukuran, valid_from"""),
        "customers_with_history": one(
            """SELECT COUNT(*) AS n FROM (SELECT customer_id FROM dim_customer
               GROUP BY customer_id HAVING COUNT(*) > 1) t"""
        ).get("n", 0),
        # query 12, showing the most recently changed customers first
        "customers": dataset("""
            SELECT customer_sk, customer_id, nama_customer, segmen_customer, valid_from, valid_to, is_current
            FROM dim_customer
            WHERE customer_id IN (SELECT customer_id FROM (SELECT customer_id FROM dim_customer GROUP BY customer_id
                                  HAVING COUNT(*) > 1 ORDER BY MAX(valid_from) DESC, customer_id LIMIT 5) t)
            ORDER BY customer_id, valid_from"""),
    }


class SimulateRequest(BaseModel):
    days: int = Field(7, ge=1, le=60)


class EtlRequest(BaseModel):
    mode: str = Field("incremental", pattern="^(incremental|full)$")
    as_of: date | None = None


def _start(kind, label, args):
    try:
        return jobs.start(kind, label, args).view()
    except jobs.JobBusy as e:
        raise HTTPException(status_code=409, detail=str(e))


@app.post("/api/jobs/simulate")
def start_simulation(req: SimulateRequest):
    return _start(
        "simulate", f"Simulate {req.days} days of new activity", ["scripts.simulate_changes", "--days", str(req.days)]
    )


@app.post("/api/jobs/etl")
def start_etl(req: EtlRequest):
    as_of = (req.as_of or date.today()).isoformat()
    args = ["etl.main", "--as-of", as_of] + (["--full"] if req.mode == "full" else [])
    label = f"{'Full' if req.mode == 'full' else 'Incremental'} ETL run (as of {as_of})"
    return _start("etl", label, args)


@app.get("/api/jobs/current")
def job_current(since: int = 0):
    job = jobs.current()
    return job.view(since) if job else None


# =============================================================================== data quality
@app.get("/api/quality")
@cached
def quality():
    full = one("SELECT MAX(run_id) AS id FROM etl_log WHERE mode_run = 'FULL' AND status = 'SUCCESS'").get("id") or 0
    rejects_by_reason = dataset(
        "SELECT alasan, COUNT(*) AS jumlah FROM etl_reject WHERE run_id >= :full GROUP BY alasan ORDER BY jumlah DESC",
        {"full": full},
    )
    samples = []
    for r in rows(
        """SELECT reject_id, run_id, kunci_sumber, alasan, data_mentah FROM etl_reject
           WHERE run_id >= :full ORDER BY reject_id LIMIT 100""",
        {"full": full},
    ):
        raw = json.loads(r.pop("data_mentah") or "{}")
        samples.append({**r, **{k: raw.get(k) for k in ("no_struk", "produk_id", "qty", "harga_satuan", "diskon")}})
    corrected = one(
        "SELECT COALESCE(SUM(rows_corrected), 0) AS n FROM etl_log WHERE status = 'SUCCESS' AND run_id >= :full",
        {"full": full},
    ).get("n", 0)
    return {
        "since_run": full,
        "rejects_by_reason": rejects_by_reason,
        "reject_samples": samples,
        "corrected_subtotals": corrected,
        "customers": _customer_cleaning(),
    }


def _customer_cleaning() -> dict:
    """Compare raw OLTP customers with the cleaned rows in dim_customer."""
    raw = pd.DataFrame(
        rows(
            "SELECT customer_id, nama, jenis_kelamin, tgl_lahir, no_hp, email, kota FROM tb_customer",
            engine=oltp(),
            translate=False,
        )
    )
    clean = pd.DataFrame(
        rows("""SELECT customer_id, nama_customer, jenis_kelamin AS jk_clean, kelompok_usia, no_hp AS hp_clean,
                       email AS email_clean, kota AS kota_clean
                FROM dim_customer WHERE is_current = 1 AND customer_id <> 0""")
    )
    if raw.empty or clean.empty:
        return {"total": 0, "counts": {}, "rows": []}
    m = raw.merge(clean, on="customer_id", how="inner")
    m = m.astype(object).where(m.notna(), None)

    def differs(a, b):
        return m[a].fillna("").astype(str) != m[b].fillna("").astype(str)

    fixes = {
        "name": differs("nama", "nama_customer"),
        "phone": differs("no_hp", "hp_clean"),
        "email": differs("email", "email_clean"),
        "city": differs("kota", "kota_clean"),
        "gender": m["jenis_kelamin"].isna(),
        "birth_date": m["kelompok_usia"] == "Unknown",
    }
    m["fixes"] = [[k for k, s in fixes.items() if s.iloc[i]] for i in range(len(m))]
    picked = set()
    for _, s in fixes.items():  # up to 40 examples of every kind of fix
        picked.update(m.index[s][:40])
    sample = m.loc[sorted(picked)]
    return {
        "total": int(len(m)),
        "changed": int((m["fixes"].str.len() > 0).sum()),
        "counts": {k: int(s.sum()) for k, s in fixes.items()},
        "rows": sample.to_dict("records"),
    }
