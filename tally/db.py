import os
import sqlite3
import logging
from contextlib import contextmanager
import requests

logger = logging.getLogger(__name__)

_META_TOKEN_URL = "http://metadata.google.internal/computeMetadata/v1/instance/service-accounts/default/token"

try:
    import psycopg2
    import psycopg2.extras
    HAS_PG = True
except ImportError:
    HAS_PG = False


def get_database_url():
    return os.environ.get("DATABASE_URL") or os.environ.get("POSTGRES_URL")


def is_postgres():
    if not HAS_PG:
        return False
    db_url = get_database_url()
    if db_url and db_url.startswith("postgres"):
        return True
    return bool(os.environ.get("PGHOST"))


def _iam_token() -> str:
    resp = requests.get(_META_TOKEN_URL, headers={"Metadata-Flavor": "Google"}, timeout=5)
    resp.raise_for_status()
    return resp.json()["access_token"]


def run_query(cursor, sql: str, params=()):
    if is_postgres():
        sql = sql.replace("?", "%s")
    cursor.execute(sql, params)
    return cursor


@contextmanager
def get_db():
    if is_postgres():
        db_url = get_database_url()
        if db_url and db_url.startswith("postgres"):
            conn = psycopg2.connect(db_url, cursor_factory=psycopg2.extras.RealDictCursor)
        else:
            password = os.environ.get("PGPASSWORD") or _iam_token()
            conn = psycopg2.connect(
                host=os.environ["PGHOST"],
                port=int(os.environ.get("PGPORT", "5432")),
                dbname=os.environ.get("PGDATABASE", "postgres"),
                user=os.environ.get("PGUSER", "postgres"),
                password=password,
                sslmode="require",
                cursor_factory=psycopg2.extras.RealDictCursor,
            )
        try:
            yield conn
            conn.commit()
        except Exception:
            conn.rollback()
            raise
        finally:
            conn.close()
    else:
        db_path = os.environ.get("SQLITE_PATH", "data/tally.sqlite")
        os.makedirs(os.path.dirname(db_path), exist_ok=True)
        conn = sqlite3.connect(db_path)
        conn.row_factory = sqlite3.Row
        try:
            yield conn
            conn.commit()
        except Exception:
            conn.rollback()
            raise
        finally:
            conn.close()


def init_db():
    with get_db() as conn:
        cursor = conn.cursor()

        cursor.execute("""
        CREATE TABLE IF NOT EXISTS incidents (
            id TEXT PRIMARY KEY,
            source_id TEXT NOT NULL,
            external_id TEXT NOT NULL,
            channel_id TEXT NOT NULL,
            permalink TEXT NOT NULL,
            workflow_type TEXT NOT NULL,
            title TEXT NOT NULL,
            summary TEXT,
            priority TEXT DEFAULT 'P2',
            status TEXT DEFAULT 'open',
            waiting_on TEXT,
            reporter TEXT,
            dris_json TEXT,
            jira_keys_json TEXT,
            buildkite_url TEXT,
            component TEXT,
            cluster TEXT,
            has_check_reaction BOOLEAN DEFAULT FALSE,
            reply_count INTEGER DEFAULT 0,
            created_at TIMESTAMP NOT NULL,
            resolved_at TIMESTAMP,
            last_activity_at TIMESTAMP NOT NULL,
            resolution_hours REAL,
            raw_metadata_json TEXT
        )
        """)

        cursor.execute("""
        CREATE TABLE IF NOT EXISTS incident_events (
            id TEXT PRIMARY KEY,
            incident_id TEXT NOT NULL,
            event_type TEXT NOT NULL,
            old_value TEXT,
            new_value TEXT,
            observed_at TIMESTAMP NOT NULL
        )
        """)

        cursor.execute("""
        CREATE TABLE IF NOT EXISTS data_sources (
            id TEXT PRIMARY KEY,
            name TEXT NOT NULL,
            kind TEXT NOT NULL,
            base_url TEXT,
            credential_ref TEXT,
            enabled BOOLEAN DEFAULT TRUE,
            config_json TEXT,
            created_at TIMESTAMP NOT NULL,
            updated_at TIMESTAMP NOT NULL
        )
        """)

        cursor.execute("""
        CREATE TABLE IF NOT EXISTS source_queries (
            id TEXT PRIMARY KEY,
            source_id TEXT NOT NULL,
            name TEXT NOT NULL,
            metric_key TEXT NOT NULL,
            query_spec_json TEXT NOT NULL,
            thresholds_json TEXT,
            cadence_minutes INTEGER DEFAULT 10,
            enabled BOOLEAN DEFAULT TRUE,
            last_run_at TIMESTAMP,
            last_status TEXT
        )
        """)

        cursor.execute("""
        CREATE TABLE IF NOT EXISTS health_snapshots (
            id TEXT PRIMARY KEY,
            source_id TEXT NOT NULL,
            query_id TEXT,
            bucket_at TIMESTAMP NOT NULL,
            status TEXT NOT NULL,
            numeric_value REAL,
            unit TEXT,
            payload_json TEXT
        )
        """)

        cursor.execute("""
        CREATE TABLE IF NOT EXISTS sweep_runs (
            id TEXT PRIMARY KEY,
            source_id TEXT NOT NULL,
            started_at TIMESTAMP NOT NULL,
            finished_at TIMESTAMP,
            ok BOOLEAN DEFAULT FALSE,
            items_scanned INTEGER DEFAULT 0,
            items_upserted INTEGER DEFAULT 0,
            cursor_after TEXT,
            error_message TEXT
        )
        """)

        cursor.execute("""
        CREATE TABLE IF NOT EXISTS weekly_rollups (
            week_start TEXT NOT NULL,
            week_end TEXT NOT NULL,
            workflow_type TEXT NOT NULL,
            opened_count INTEGER DEFAULT 0,
            resolved_count INTEGER DEFAULT 0,
            open_eow_count INTEGER DEFAULT 0,
            mttr_p50_hours REAL,
            mttr_p90_hours REAL,
            computed_at TIMESTAMP NOT NULL,
            PRIMARY KEY (week_start, week_end, workflow_type)
        )
        """)
        conn.commit()
