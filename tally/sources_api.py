import json
import datetime
from tally.db import get_db, run_query


def register_default_sources():
    with get_db() as conn:
        cursor = conn.cursor()
        run_query(cursor, "SELECT count(*) AS cnt FROM data_sources")
        if cursor.fetchone()["cnt"] == 0:
            now = datetime.datetime.now(datetime.timezone.utc).isoformat()
            defaults = [
                ("slack_incidents", "Slack Incident Channel", "slack", "https://slack.com", "SLACK_BOT_TOKEN", True, json.dumps({"channel_id": "C08Q4AHG81F"})),
                ("adp_grafana", "ADP Grafana Monitoring", "grafana", "https://grafana.internal", "GRAFANA_API_TOKEN", True, json.dumps({"datasource_uid": "prometheus-oci"})),
                ("ci_honeycomb", "Core Stack CI Honeycomb", "honeycomb", "https://api.honeycomb.io", "HONEYCOMB_API_KEY", True, json.dumps({"dataset": "core-stack-ci"})),
                ("incident_io", "Incident.io Live Incidents", "incident_io", "https://api.incident.io", "INCIDENT_IO_API_KEY", True, json.dumps({})),
                ("sds_sim_runtime", "SDS Sim Runtime Sibling App", "dana_app", "https://sds-sim-runtime.applied.ondana.ai", "SIM_RUNTIME_TOKEN", True, json.dumps({"path": "/api/queue"})),
            ]
            for sid, name, kind, base_url, cred_ref, enabled, cfg in defaults:
                run_query(
                    cursor,
                    """
                    INSERT INTO data_sources (id, name, kind, base_url, credential_ref, enabled, config_json, created_at, updated_at)
                    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
                    """,
                    (sid, name, kind, base_url, cred_ref, enabled, cfg, now, now),
                )
            conn.commit()
