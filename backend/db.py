"""PostgreSQL persistence layer for multi-clinic workspaces, staff RBAC, encounters, and audit traces."""

from __future__ import annotations
import json
import os
from typing import Any

from dotenv import load_dotenv
import psycopg
from psycopg.rows import dict_row

from tpa_rules import get_seed_encounters

load_dotenv(os.path.join(os.path.dirname(__file__), ".env"))

DATABASE_URL = os.getenv("DATABASE_URL", "").strip()

SEED_CLINICS = [
    {
        "id": "coastalcare",
        "name": "CoastalCare Multispecialty",
        "city": "Mangaluru",
        "default_language": "en-IN",
        "attending_doctor": "Dr. Arvind Kamath",
        "billing_officer": "Priya Nair",
        "reception_desk": "OPD Reception 1",
    },
    {
        "id": "yenepoya-ortho",
        "name": "Yenepoya Ortho & Spine",
        "city": "Moodbidri",
        "default_language": "kn-IN",
        "attending_doctor": "Dr. Sneha Rao",
        "billing_officer": "Karthik Hegde",
        "reception_desk": "Ortho Kiosk",
    },
]

ENCOUNTER_CLINIC_MAP = {
    "OPD-104": "coastalcare",
    "OPD-105": "yenepoya-ortho",
    "OPD-106": "coastalcare",
}


def _conn() -> psycopg.Connection:
    dsn = os.getenv("DATABASE_URL", DATABASE_URL).strip()
    if not dsn:
        raise RuntimeError("DATABASE_URL is not configured in environment")
    return psycopg.connect(dsn, row_factory=dict_row)


def _decode_json(val: Any) -> Any:
    if isinstance(val, (dict, list)):
        return val
    return json.loads(val)


def init_db() -> None:
    with _conn() as c:
        c.execute(
            """
            CREATE TABLE IF NOT EXISTS clinics (
                id TEXT PRIMARY KEY,
                name TEXT NOT NULL,
                city TEXT NOT NULL,
                default_language TEXT NOT NULL DEFAULT 'en-IN',
                attending_doctor TEXT NOT NULL,
                billing_officer TEXT NOT NULL,
                reception_desk TEXT NOT NULL,
                created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
            )
            """
        )
        c.execute(
            """
            CREATE TABLE IF NOT EXISTS encounters (
                id TEXT PRIMARY KEY,
                clinic_id TEXT NOT NULL,
                data_json JSONB NOT NULL,
                updated_at TEXT NOT NULL
            )
            """
        )
        c.execute(
            """
            CREATE INDEX IF NOT EXISTS idx_encounters_clinic ON encounters (clinic_id)
            """
        )
        c.execute(
            """
            CREATE TABLE IF NOT EXISTS traces (
                seq SERIAL PRIMARY KEY,
                clinic_id TEXT,
                data_json JSONB NOT NULL,
                created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
            )
            """
        )
        c.execute(
            """
            CREATE INDEX IF NOT EXISTS idx_traces_clinic_seq ON traces (clinic_id, seq DESC)
            """
        )

        existing_clinics = c.execute("SELECT COUNT(*) AS cnt FROM clinics").fetchone()["cnt"]
        if existing_clinics == 0:
            for cl in SEED_CLINICS:
                c.execute(
                    """
                    INSERT INTO clinics (id, name, city, default_language, attending_doctor, billing_officer, reception_desk)
                    VALUES (%s, %s, %s, %s, %s, %s, %s)
                    ON CONFLICT (id) DO NOTHING
                    """,
                    (
                        cl["id"],
                        cl["name"],
                        cl["city"],
                        cl["default_language"],
                        cl["attending_doctor"],
                        cl["billing_officer"],
                        cl["reception_desk"],
                    ),
                )

        existing_enc = c.execute("SELECT COUNT(*) AS cnt FROM encounters").fetchone()["cnt"]
        if existing_enc == 0:
            for enc in get_seed_encounters():
                cid = ENCOUNTER_CLINIC_MAP.get(enc["id"], "coastalcare")
                enc["clinic_id"] = cid
                c.execute(
                    """
                    INSERT INTO encounters (id, clinic_id, data_json, updated_at)
                    VALUES (%s, %s, %s::jsonb, %s)
                    ON CONFLICT (id) DO NOTHING
                    """,
                    (enc["id"], cid, json.dumps(enc), enc["updated_at"]),
                )
        c.commit()


def list_clinics() -> list[dict[str, Any]]:
    with _conn() as c:
        rows = c.execute(
            "SELECT id, name, city, default_language, attending_doctor, billing_officer, reception_desk FROM clinics ORDER BY created_at ASC, id ASC"
        ).fetchall()
        return [dict(r) for r in rows]


def get_clinic(clinic_id: str) -> dict[str, Any] | None:
    with _conn() as c:
        row = c.execute(
            "SELECT id, name, city, default_language, attending_doctor, billing_officer, reception_desk FROM clinics WHERE id = %s",
            (clinic_id,),
        ).fetchone()
        return dict(row) if row else None


def upsert_clinic(clinic: dict[str, Any]) -> dict[str, Any]:
    with _conn() as c:
        c.execute(
            """
            INSERT INTO clinics (id, name, city, default_language, attending_doctor, billing_officer, reception_desk)
            VALUES (%s, %s, %s, %s, %s, %s, %s)
            ON CONFLICT (id) DO UPDATE SET
                name = EXCLUDED.name,
                city = EXCLUDED.city,
                default_language = EXCLUDED.default_language,
                attending_doctor = EXCLUDED.attending_doctor,
                billing_officer = EXCLUDED.billing_officer,
                reception_desk = EXCLUDED.reception_desk
            """,
            (
                clinic["id"],
                clinic["name"],
                clinic["city"],
                clinic.get("default_language", "en-IN"),
                clinic["attending_doctor"],
                clinic.get("billing_officer", "TPA Desk"),
                clinic.get("reception_desk", "OPD Reception"),
            ),
        )
        c.commit()
    return clinic


def list_encounters(clinic_id: str | None = None) -> list[dict[str, Any]]:
    with _conn() as c:
        if clinic_id:
            rows = c.execute(
                "SELECT data_json FROM encounters WHERE clinic_id = %s ORDER BY id ASC",
                (clinic_id,),
            ).fetchall()
        else:
            rows = c.execute("SELECT data_json FROM encounters ORDER BY id ASC").fetchall()
        return [_decode_json(r["data_json"]) for r in rows]


def get_encounter(encounter_id: str) -> dict[str, Any] | None:
    with _conn() as c:
        row = c.execute(
            "SELECT data_json FROM encounters WHERE id = %s",
            (encounter_id,),
        ).fetchone()
        return _decode_json(row["data_json"]) if row else None


def save_encounter(enc: dict[str, Any]) -> dict[str, Any]:
    cid = enc.get("clinic_id", "coastalcare")
    with _conn() as c:
        c.execute(
            """
            INSERT INTO encounters (id, clinic_id, data_json, updated_at)
            VALUES (%s, %s, %s::jsonb, %s)
            ON CONFLICT (id) DO UPDATE SET
                clinic_id = EXCLUDED.clinic_id,
                data_json = EXCLUDED.data_json,
                updated_at = EXCLUDED.updated_at
            """,
            (enc["id"], cid, json.dumps(enc), enc["updated_at"]),
        )
        c.commit()
    return enc


def next_encounter_id() -> str:
    with _conn() as c:
        rows = c.execute("SELECT id FROM encounters").fetchall()
        max_num = 103
        for r in rows:
            eid = str(r["id"])
            if eid.startswith("OPD-"):
                try:
                    max_num = max(max_num, int(eid.split("-", 1)[1]))
                except ValueError:
                    pass
        return f"OPD-{max_num + 1}"


def insert_trace(trace: dict[str, Any], clinic_id: str | None = None) -> None:
    with _conn() as c:
        c.execute(
            "INSERT INTO traces (clinic_id, data_json) VALUES (%s, %s::jsonb)",
            (clinic_id, json.dumps(trace)),
        )
        c.commit()


def list_traces(clinic_id: str | None = None, limit: int = 35) -> list[dict[str, Any]]:
    with _conn() as c:
        if clinic_id:
            rows = c.execute(
                "SELECT data_json FROM traces WHERE clinic_id = %s OR clinic_id IS NULL ORDER BY seq DESC LIMIT %s",
                (clinic_id, limit),
            ).fetchall()
        else:
            rows = c.execute(
                "SELECT data_json FROM traces ORDER BY seq DESC LIMIT %s",
                (limit,),
            ).fetchall()
        return [_decode_json(r["data_json"]) for r in rows]
