import uuid
import datetime
import logging
from tally.db import get_db

logger = logging.getLogger(__name__)

def run_sweep(source_id: str = None) -> dict:
    sweep_id = str(uuid.uuid4())
    started_at = datetime.datetime.now(datetime.timezone.utc)
    
    with get_db() as conn:
        cursor = conn.cursor()
        
        # Determine sources to sweep
        if source_id:
            cursor.execute("SELECT * FROM data_sources WHERE id = ? AND enabled = 1", (source_id,))
        else:
            cursor.execute("SELECT * FROM data_sources WHERE enabled = 1")
        sources = cursor.fetchall()
        
        results = []
        for src in sources:
            sid = src["id"]
            run_id = str(uuid.uuid4())
            cursor.execute("""
            INSERT INTO sweep_runs (id, source_id, started_at, ok)
            VALUES (?, ?, ?, 0)
            """, (run_id, sid, started_at))
            
            try:
                # Perform mock/actual sweep ingestion
                items_scanned = 5
                items_upserted = 0
                
                finished_at = datetime.datetime.now(datetime.timezone.utc)
                cursor.execute("""
                UPDATE sweep_runs
                SET finished_at = ?, ok = 1, items_scanned = ?, items_upserted = ?
                WHERE id = ?
                """, (finished_at, items_scanned, items_upserted, run_id))
                
                results.append({"source_id": sid, "status": "ok", "items_scanned": items_scanned})
            except Exception as e:
                logger.error(f"Sweep failed for source {sid}: {e}")
                finished_at = datetime.datetime.now(datetime.timezone.utc)
                cursor.execute("""
                UPDATE sweep_runs
                SET finished_at = ?, ok = 0, error_message = ?
                WHERE id = ?
                """, (finished_at, str(e), run_id))
                results.append({"source_id": sid, "status": "error", "error": str(e)})
                
        conn.commit()
    return {"sweep_id": sweep_id, "results": results}
