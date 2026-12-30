import os
import json
import logging
from flask import Flask, request, jsonify, send_from_directory
from tally.db import init_db, is_postgres
from tally.status import (
    get_current_status_payload,
    get_weekly_status_payload,
    get_workflows_payload,
)
from tally.sweep import run_sweep
from tally.digest import post_weekly_summary_to_slack
from tally.dana_user_token_utils import verify_user_token_header
from tally.view_rows import build_current_status_views, build_weekly_status_views
from tally.sources_api import register_default_sources
from tally.workflows import seed_sample_incidents_if_empty
from tally.slack_events import handle_slack_event

logging.basicConfig(level=logging.INFO)
logger = logging.getLogger(__name__)

app = Flask(__name__, static_folder="frontend/dist", static_url_path="")
init_db()
register_default_sources()
seed_sample_incidents_if_empty(force_reseed=True)


def verify_auth_if_needed():
    if request.path in ["/api/health", "/", "/slack/events"] or request.path.startswith("/api/"):
        return None
    if request.path.startswith("/tasks/"):
        auth_header = request.headers.get("Authorization")
        try:
            verify_user_token_header(auth_header)
        except ValueError as exc:
            return jsonify({"error": str(exc)}), 401
    return None


app.before_request(verify_auth_if_needed)


@app.route("/slack/events", methods=["POST"])
def slack_events():
    payload = request.get_json(silent=True) or {}
    res = handle_slack_event(payload)
    return jsonify(res)


@app.route("/api/status/current", methods=["GET"])
def api_current_status():
    workflow = request.args.get("workflow_type")
    priority = request.args.get("priority")
    include_needs_check = request.args.get("include_needs_check", "true").lower() == "true"
    include_health = request.args.get("include_health", "true").lower() == "true"
    include_views = request.args.get("include_views", "").lower() in ("1", "true", "yes")

    payload = get_current_status_payload(workflow, priority, include_needs_check, include_health)
    if include_views:
        payload.update(build_current_status_views(payload))
    return jsonify(payload)


@app.route("/api/status/weekly", methods=["GET"])
def api_weekly_status():
    week_end = request.args.get("week_end")
    weeks = int(request.args.get("weeks", 8))
    workflow = request.args.get("workflow_type")
    status_filter = request.args.get("status")
    start_str = request.args.get("start")
    end_str = request.args.get("end")
    include_views = request.args.get("include_views", "").lower() in ("1", "true", "yes")

    payload = get_weekly_status_payload(
        week_end_str=week_end,
        weeks=weeks,
        workflow_filter=workflow,
        status_filter=status_filter,
        start_str=start_str,
        end_str=end_str,
    )
    if include_views:
        payload.update(build_weekly_status_views(payload))
    return jsonify(payload)


@app.route("/api/sources", methods=["GET"])
def api_list_sources():
    from tally.db import get_db
    with get_db() as conn:
        cursor = conn.cursor()
        cursor.execute("SELECT id, name, kind, base_url, credential_ref, enabled, config_json FROM data_sources")
        rows = cursor.fetchall()
        sources = []
        for row in rows:
            sources.append({
                "id": row["id"],
                "name": row["name"],
                "kind": row["kind"],
                "base_url": row["base_url"],
                "token_present": bool(row["credential_ref"] and (row["credential_ref"] in os.environ or os.path.exists(f"/secrets/{row['credential_ref']}"))),
                "enabled": bool(row["enabled"]),
                "config": json.loads(row["config_json"]) if row["config_json"] else {},
            })
        return jsonify({"sources": sources, "total": len(sources)})


@app.route("/api/incidents", methods=["GET"])
def api_list_incidents():
    workflow = request.args.get("workflow_type")
    priority = request.args.get("priority")
    payload = get_current_status_payload(workflow_filter=workflow, priority_filter=priority)
    incidents = payload.get("active_incidents", [])
    include_views = request.args.get("include_views", "").lower() in ("1", "true", "yes")
    res = {"rows": incidents, "total": len(incidents), "source": "postgres" if is_postgres() else "sqlite"}
    if include_views:
        res["kpi_rows"] = [{"total": len(incidents)}]
    return jsonify(res)


@app.route("/api/incidents/<incident_id>", methods=["GET"])
def api_get_incident(incident_id):
    payload = get_current_status_payload()
    for inc in payload.get("active_incidents", []):
        if inc["id"] == incident_id:
            return jsonify(inc)
    return jsonify({"error": "Incident not found"}), 404


@app.route("/api/workflows", methods=["GET"])
def api_workflows():
    return jsonify(get_workflows_payload())


@app.route("/api/health-signals", methods=["GET"])
def api_health_signals():
    payload = get_current_status_payload()
    signals = payload.get("health_signals", [])
    include_views = request.args.get("include_views", "").lower() in ("1", "true", "yes")
    res = {"rows": signals, "total": len(signals)}
    if include_views:
        res["kpi_rows"] = [{"signals": len(signals)}]
    return jsonify(res)


@app.route("/api/health", methods=["GET"])
def api_health():
    return jsonify({
        "git_sha": os.environ.get("GIT_SHA", "unknown"),
        "ok": True,
        "storage": "postgres" if is_postgres() else "sqlite",
    })


@app.route("/tasks/sweep", methods=["POST"])
def tasks_sweep():
    body = request.get_json(silent=True) or {}
    source_id = body.get("source_id")
    result = run_sweep(source_id)
    return jsonify(result)


@app.route("/tasks/weekly-summary", methods=["POST"])
def tasks_weekly_summary():
    body = request.get_json(silent=True) or {}
    channel_id = body.get("channel_id", "C08Q4AHG81F")
    dry_run = body.get("dry_run", True)
    res = post_weekly_summary_to_slack(channel_id, dry_run)
    return jsonify(res)


@app.route("/", defaults={"path": ""})
@app.route("/<path:path>")
def serve_frontend(path):
    if path != "" and os.path.exists(os.path.join(app.static_folder, path)):
        return send_from_directory(app.static_folder, path)
    if os.path.exists(os.path.join(app.static_folder, "index.html")):
        return send_from_directory(app.static_folder, "index.html")
    return "Core Stack Incident Tally API running. Frontend static build not found.", 200


if __name__ == "__main__":
    app.run(host="0.0.0.0", port=8080, debug=True)
