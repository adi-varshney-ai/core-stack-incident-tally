import uuid
import datetime
import logging
from tally.db import get_db, run_query

logger = logging.getLogger(__name__)


def run_sweep(source_id: str = None) -> dict:
    sweep_id = str(uuid.uuid4())
    started_at = datetime.datetime.now(datetime.timezone.utc)

    with get_db() as conn:
        cursor = conn.cursor()
        if source_id:
            run_query(cursor, "SELECT * FROM data_sources WHERE id = ? AND enabled = TRUE", (source_id,))
        else:
            run_query(cursor, "SELECT * FROM data_sources WHERE enabled = TRUE")
        sources = cursor.fetchall()

        results = []
        for src in sources:
            sid = src["id"]
            run_id = str(uuid.uuid4())
            run_query(
                cursor,
                "INSERT INTO sweep_runs (id, source_id, started_at, ok) VALUES (?, ?, ?, FALSE)",
                (run_id, sid, started_at),
            )
            try:
                items_scanned = 0
                items_upserted = 0
                finished_at = datetime.datetime.now(datetime.timezone.utc)
                run_query(
                    cursor,
                    "UPDATE sweep_runs SET finished_at = ?, ok = TRUE, items_scanned = ?, items_upserted = ? WHERE id = ?",
                    (finished_at, items_scanned, items_upserted, run_id),
                )
                results.append({"source_id": sid, "status": "ok", "items_scanned": items_scanned})
            except Exception as exc:
                logger.error("Sweep failed for source %s: %s", sid, exc)
                finished_at = datetime.datetime.now(datetime.timezone.utc)
                run_query(
                    cursor,
                    "UPDATE sweep_runs SET finished_at = ?, ok = FALSE, error_message = ? WHERE id = ?",
                    (finished_at, str(exc), run_id),
                )
                results.append({"source_id": sid, "status": "error", "error": str(exc)})
        conn.commit()
    return {"sweep_id": sweep_id, "results": results}
