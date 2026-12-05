"""SQLite persistence layer for multi-clinic workspaces, staff RBAC, encounters, and audit traces."""

from __future__ import annotations
import json
import os
import sqlite3
from typing import Any

from tpa_rules import get_seed_encounters

DB_PATH = os.path.join(os.path.dirname(__file__), "clinicavoice.db")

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


def _conn() -> sqlite3.Connection:
    conn = sqlite3.connect(DB_PATH, check_same_thread=False)
    conn.row_factory = sqlite3.Row
    return conn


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
                reception_desk TEXT NOT NULL
            )
            """
        )
        c.execute(
            """
            CREATE TABLE IF NOT EXISTS encounters (
                id TEXT PRIMARY KEY,
                clinic_id TEXT NOT NULL,
                data_json TEXT NOT NULL,
                updated_at TEXT NOT NULL
            )
            """
        )
        c.execute(
            """
            CREATE TABLE IF NOT EXISTS traces (
                seq INTEGER PRIMARY KEY AUTOINCREMENT,
                clinic_id TEXT,
                data_json TEXT NOT NULL
            )
            """
        )

        # Seed clinics if empty
        existing_clinics = c.execute("SELECT COUNT(*) FROM clinics").fetchone()[0]
        if existing_clinics == 0:
            for cl in SEED_CLINICS:
                c.execute(
                    "INSERT INTO clinics (id, name, city, default_language, attending_doctor, billing_officer, reception_desk) VALUES (?, ?, ?, ?, ?, ?, ?)",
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

        # Seed encounters if empty
        existing_enc = c.execute("SELECT COUNT(*) FROM encounters").fetchone()[0]
        if existing_enc == 0:
            for enc in get_seed_encounters():
                cid = ENCOUNTER_CLINIC_MAP.get(enc["id"], "coastalcare")
                enc["clinic_id"] = cid
                c.execute(
                    "INSERT INTO encounters (id, clinic_id, data_json, updated_at) VALUES (?, ?, ?, ?)",
                    (enc["id"], cid, json.dumps(enc), enc["updated_at"]),
                )


def list_clinics() -> list[dict[str, Any]]:
    with _conn() as c:
        rows = c.execute("SELECT * FROM clinics ORDER BY rowid ASC").fetchall()
        return [dict(r) for r in rows]


def get_clinic(clinic_id: str) -> dict[str, Any] | None:
    with _conn() as c:
        row = c.execute("SELECT * FROM clinics WHERE id = ?", (clinic_id,)).fetchone()
        return dict(row) if row else None


def upsert_clinic(clinic: dict[str, Any]) -> dict[str, Any]:
    with _conn() as c:
        c.execute(
            """
            INSERT INTO clinics (id, name, city, default_language, attending_doctor, billing_officer, reception_desk)
            VALUES (?, ?, ?, ?, ?, ?, ?)
            ON CONFLICT(id) DO UPDATE SET
                name=excluded.name,
                city=excluded.city,
                default_language=excluded.default_language,
                attending_doctor=excluded.attending_doctor,
                billing_officer=excluded.billing_officer,
                reception_desk=excluded.reception_desk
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
    return clinic


def list_encounters(clinic_id: str | None = None) -> list[dict[str, Any]]:
    with _conn() as c:
        if clinic_id:
            rows = c.execute(
                "SELECT data_json FROM encounters WHERE clinic_id = ? ORDER BY id ASC", (clinic_id,)
            ).fetchall()
        else:
            rows = c.execute("SELECT data_json FROM encounters ORDER BY id ASC").fetchall()
        return [json.loads(r["data_json"]) for r in rows]


def get_encounter(encounter_id: str) -> dict[str, Any] | None:
    with _conn() as c:
        row = c.execute("SELECT data_json FROM encounters WHERE id = ?", (encounter_id,)).fetchone()
        return json.loads(row["data_json"]) if row else None


def save_encounter(enc: dict[str, Any]) -> dict[str, Any]:
    cid = enc.get("clinic_id", "coastalcare")
    with _conn() as c:
        c.execute(
            """
            INSERT INTO encounters (id, clinic_id, data_json, updated_at)
            VALUES (?, ?, ?, ?)
            ON CONFLICT(id) DO UPDATE SET
                clinic_id=excluded.clinic_id,
                data_json=excluded.data_json,
                updated_at=excluded.updated_at
            """,
            (enc["id"], cid, json.dumps(enc), enc["updated_at"]),
        )
    return enc


def next_encounter_id() -> str:
    with _conn() as c:
        cnt = c.execute("SELECT COUNT(*) FROM encounters").fetchone()[0]
        return f"OPD-{104 + cnt}"


def insert_trace(trace: dict[str, Any], clinic_id: str | None = None) -> None:
    with _conn() as c:
        c.execute(
            "INSERT INTO traces (clinic_id, data_json) VALUES (?, ?)",
            (clinic_id, json.dumps(trace)),
        )


def list_traces(clinic_id: str | None = None, limit: int = 35) -> list[dict[str, Any]]:
    with _conn() as c:
        if clinic_id:
            rows = c.execute(
                "SELECT data_json FROM traces WHERE clinic_id = ? OR clinic_id IS NULL ORDER BY seq DESC LIMIT ?",
                (clinic_id, limit),
            ).fetchall()
        else:
            rows = c.execute(
                "SELECT data_json FROM traces ORDER BY seq DESC LIMIT ?", (limit,)
            ).fetchall()
        return [json.loads(r["data_json"]) for r in rows]
