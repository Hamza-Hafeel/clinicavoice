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
        "reception_desk": "TPA Desk 1",
    },
    {
        "id": "yenepoya-ortho",
        "name": "Yenepoya Ortho & Spine",
        "city": "Moodbidri",
        "default_language": "kn-IN",
        "attending_doctor": "Dr. Sneha Rao",
        "billing_officer": "Karthik Hegde",
        "reception_desk": "Ortho TPA Desk",
    },
]

ENCOUNTER_CLINIC_MAP = {
    "IPD-104": "coastalcare",
    "IPD-105": "yenepoya-ortho",
    "IPD-106": "coastalcare",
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
                plan TEXT NOT NULL DEFAULT 'pro',
                subscription_status TEXT NOT NULL DEFAULT 'active',
                created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
            )
            """
        )
        c.execute("ALTER TABLE clinics ADD COLUMN IF NOT EXISTS plan TEXT NOT NULL DEFAULT 'pro'")
        c.execute("ALTER TABLE clinics ADD COLUMN IF NOT EXISTS subscription_status TEXT NOT NULL DEFAULT 'active'")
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
        c.execute(
            """
            CREATE TABLE IF NOT EXISTS users (
                email TEXT PRIMARY KEY,
                name TEXT NOT NULL,
                picture TEXT NOT NULL DEFAULT '',
                created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
            )
            """
        )
        c.execute(
            """
            CREATE TABLE IF NOT EXISTS clinic_members (
                email TEXT PRIMARY KEY,
                clinic_id TEXT NOT NULL,
                role TEXT NOT NULL DEFAULT 'doctor',
                staff_name TEXT NOT NULL DEFAULT '',
                invited_by TEXT NOT NULL DEFAULT '',
                created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
            )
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

        # Migrate legacy OPD-104/105/106 demo baseline IDs cleanly to IPD-104/105/106
        has_legacy_opd = c.execute("SELECT 1 FROM encounters WHERE id = 'OPD-104'").fetchone()
        has_ipd_seed = c.execute("SELECT 1 FROM encounters WHERE id = 'IPD-104'").fetchone()
        if has_legacy_opd and not has_ipd_seed:
            c.execute("DELETE FROM encounters WHERE id IN ('OPD-104', 'OPD-105', 'OPD-106')")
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
            "SELECT id, name, city, default_language, attending_doctor, billing_officer, reception_desk, plan, subscription_status FROM clinics ORDER BY created_at ASC, id ASC"
        ).fetchall()
        return [dict(r) for r in rows]


def get_clinic(clinic_id: str) -> dict[str, Any] | None:
    with _conn() as c:
        row = c.execute(
            "SELECT id, name, city, default_language, attending_doctor, billing_officer, reception_desk, plan, subscription_status FROM clinics WHERE id = %s",
            (clinic_id,),
        ).fetchone()
        return dict(row) if row else None


def upsert_clinic(clinic: dict[str, Any]) -> dict[str, Any]:
    plan = "starter" if clinic.get("plan") == "starter" else "pro"
    sub_status = clinic.get("subscription_status") or "trialing"
    clinic["plan"] = plan
    clinic["subscription_status"] = sub_status
    with _conn() as c:
        c.execute(
            """
            INSERT INTO clinics (id, name, city, default_language, attending_doctor, billing_officer, reception_desk, plan, subscription_status)
            VALUES (%s, %s, %s, %s, %s, %s, %s, %s, %s)
            ON CONFLICT (id) DO UPDATE SET
                name = EXCLUDED.name,
                city = EXCLUDED.city,
                default_language = EXCLUDED.default_language,
                attending_doctor = EXCLUDED.attending_doctor,
                billing_officer = EXCLUDED.billing_officer,
                reception_desk = EXCLUDED.reception_desk,
                plan = EXCLUDED.plan,
                subscription_status = EXCLUDED.subscription_status
            """,
            (
                clinic["id"],
                clinic["name"],
                clinic["city"],
                clinic.get("default_language", "en-IN"),
                clinic["attending_doctor"],
                clinic.get("billing_officer", "TPA Desk"),
                clinic.get("reception_desk", "Admission Desk"),
                plan,
                sub_status,
            ),
        )
        c.commit()
    return clinic


def update_clinic_plan(clinic_id: str, plan: str, subscription_status: str = "active") -> dict[str, Any] | None:
    clean_plan = "starter" if plan == "starter" else "pro"
    with _conn() as c:
        c.execute(
            "UPDATE clinics SET plan = %s, subscription_status = %s WHERE id = %s",
            (clean_plan, subscription_status, clinic_id),
        )
        c.commit()
    return get_clinic(clinic_id)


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
            if eid.startswith(("IPD-", "OPD-")):
                try:
                    max_num = max(max_num, int(eid.split("-", 1)[1]))
                except ValueError:
                    pass
        return f"IPD-{max_num + 1}"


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


def upsert_user(email: str, name: str, picture: str = "") -> dict[str, Any]:
    norm = email.strip().lower()
    with _conn() as c:
        c.execute(
            """
            INSERT INTO users (email, name, picture)
            VALUES (%s, %s, %s)
            ON CONFLICT (email) DO UPDATE SET
                name = EXCLUDED.name,
                picture = EXCLUDED.picture
            """,
            (norm, name.strip() or norm, picture),
        )
        c.commit()
    return {"email": norm, "name": name.strip() or norm, "picture": picture}


def get_membership(email: str) -> dict[str, Any] | None:
    norm = email.strip().lower()
    with _conn() as c:
        row = c.execute(
            "SELECT email, clinic_id, role, staff_name, invited_by FROM clinic_members WHERE email = %s",
            (norm,),
        ).fetchone()
        return dict(row) if row else None


def assign_membership(email: str, clinic_id: str, role: str = "doctor", staff_name: str = "", invited_by: str = "") -> dict[str, Any]:
    norm = email.strip().lower()
    clean_role = role if role in {"doctor", "billing", "reception"} else "doctor"
    with _conn() as c:
        c.execute(
            """
            INSERT INTO clinic_members (email, clinic_id, role, staff_name, invited_by)
            VALUES (%s, %s, %s, %s, %s)
            ON CONFLICT (email) DO UPDATE SET
                clinic_id = EXCLUDED.clinic_id,
                role = EXCLUDED.role,
                staff_name = EXCLUDED.staff_name,
                invited_by = EXCLUDED.invited_by
            """,
            (norm, clinic_id, clean_role, staff_name.strip() or norm, invited_by),
        )
        c.commit()
    return {"email": norm, "clinic_id": clinic_id, "role": clean_role, "staff_name": staff_name.strip() or norm}


def list_clinic_members(clinic_id: str) -> list[dict[str, Any]]:
    with _conn() as c:
        rows = c.execute(
            "SELECT email, clinic_id, role, staff_name, created_at FROM clinic_members WHERE clinic_id = %s ORDER BY created_at ASC",
            (clinic_id,),
        ).fetchall()
        out = []
        for r in rows:
            item = dict(r)
            if item.get("created_at"):
                item["created_at"] = item["created_at"].isoformat()
            out.append(item)
        return out
