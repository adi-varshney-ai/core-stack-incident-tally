import datetime
import json
import os
from tally.db import get_db, run_query

CANONICAL_WORKFLOWS = [
    {"workflow_type": "Dispatch", "bot_id": "U0ALU4LSZEU", "parser": "dispatch_attachment"},
    {"workflow_type": "Buildkite or PMT Dev Tooling Breakage", "bot_id": "B09LSKJ7SEL", "parser": "mega_thread"},
    {"workflow_type": "ADP or Stack Tooling Issues v2", "bot_id": "B0BJY3J0P3R", "parser": "breakage_form"},
    {"workflow_type": "Data Engine Breakage v2", "bot_id": "B0BLH611G1E", "parser": "breakage_form"},
    {"workflow_type": "Vehicle Deployment Breakage", "bot_id": None, "parser": "breakage_form"},
    {"workflow_type": "HMI CI or Tooling Breakage", "bot_id": None, "parser": "breakage_form"},
    {"workflow_type": "FW HIL Breakage", "bot_id": None, "parser": "breakage_form"},
    {"workflow_type": "Eval Breakage", "bot_id": None, "parser": "breakage_form"},
]

ACTIVE_STATUSES = ("open", "waiting", "contained", "needs_check")


def seed_sample_incidents_if_empty(force_reseed: bool = False):
    # Only seed when no live bot token is present
    if os.environ.get("SLACK_BOT_TOKEN") or os.environ.get("SECRET_SLACK_BOT_TOKEN"):
        return

    with get_db() as conn:
        cursor = conn.cursor()
        run_query(cursor, "SELECT count(*) AS cnt FROM incidents")
        count = cursor.fetchone()["cnt"]
        if count > 0 and not force_reseed:
            # Check if existing sample records have placeholder timestamps and need refresh
            run_query(cursor, "SELECT external_id FROM incidents WHERE source_id = 'sample_seed' LIMIT 1")
            sample_row = cursor.fetchone()
            if sample_row and "." in sample_row["external_id"] and len(sample_row["external_id"].split(".")[1]) == 6:
                return

        # Clear old placeholder sample seeds
        run_query(cursor, "DELETE FROM incidents WHERE source_id = 'sample_seed'")

        channel_id = "C08Q4AHG81F"

        # Real message timestamps from #core-stack-incident-reports
        real_samples = [
            # Recent active / waiting items
            ("slack_1798562310028139", "1798562310.028139", "Dispatch", "Repository pre-exit status 1 (ci_unlock mce201)", "P1", "waiting", "Garage", ["AVP-122238"], 14.5, None),
            ("slack_1798473383692599", "1798473383.692599", "Dispatch", "Deploy taking a long time on mce207", "P1", "waiting", "Garage", ["AVP-121524"], 38.0, None),
            ("slack_1798386302811269", "1798386302.811269", "Dispatch", "Deployment Failed, Exit Status 50 (SSH session not active)", "P1", "waiting", "Garage", ["AVP-121385"], 62.0, None),
            ("slack_1798611292317559", "1798611292.317559", "Buildkite or PMT Dev Tooling Breakage", "Presubmit on PR failing on infra access errors: OCIR, OCI object storage, Ursa", "P2", "open", None, [], 8.0, None),
            ("slack_1798477695846299", "1798477695.846299", "Buildkite or PMT Dev Tooling Breakage", "Upload pipeline step fails out of presubmit", "P1", "open", None, [], 37.0, None),
            ("slack_1798313686767169", "1798313686.767169", "Buildkite or PMT Dev Tooling Breakage", "PR CICD Test failure due to git checkout issue", "P2", "needs_check", None, [], 72.0, None),
            ("slack_1798423229994729", "1798423229.994729", "Data Engine Breakage v2", "SF server 5 went down affecting data offload", "P2", "open", None, [], 52.0, None),
            ("slack_1797918719857449", "1797918719.857449", "ADP or Stack Tooling Issues v2", "Sim metric workflow stuck in BLOCKED: transient OCI cert rotation causes 401 auth failure", "P1", "open", None, ["NEU-59070"], 120.0, None),
            ("slack_1797696155643459", "1797696155.643459", "Vehicle Deployment Breakage", "Deploy exit status 1 — reporter redirected to Dispatch thread, no ✅", "P2", "needs_check", None, ["AVP-119690"], 160.0, None),

            # Resolved items with real threads
            ("slack_1798143238261389", "1798143238.261389", "Dispatch", "Deployment command terminated by SIGTERM after SSL engine closed — Waiting", "P1", "resolved", None, ["AVP-121043"], 100.0, 3.5),
            ("slack_1798486411150239", "1798486411.150239", "Buildkite or PMT Dev Tooling Breakage", "Intermittent SparseFlow Cars CUDA training test failure on master since PR 168022", "P2", "resolved", None, ["AVP-120312"], 35.0, 5.2),
            ("slack_1798078327827809", "1798078327.827809", "Buildkite or PMT Dev Tooling Breakage", "absl/synchronization/mutex.cc compile failed in Render Presubmit Pipeline — passed on retry", "P3", "resolved", None, ["AVP-120973"], 115.0, 2.1),
            ("slack_1797977900957049", "1797977900.957049", "ADP or Stack Tooling Issues v2", "FSW Master Workspace auto-pull failing causing master nightly auto-bisect workflows to fail", "P1", "resolved", None, [], 110.0, 2.4),
            ("slack_1797893596171189", "1797893596.171189", "Dispatch", "mce105 deploy fails: NvSciIpc channel step needs passwordless sudo on embedded PC", "P1", "resolved", None, [], 130.0, 4.0),
            ("slack_1797782340488599", "1797782340.488599", "Dispatch", "bazel deployer exit status 10 on mce105 (no_ci_unlock)", "P1", "resolved", None, ["AVP-119721"], 140.0, 5.5),
            ("slack_1797781854340879", "1797781854.340879", "Dispatch", "ci_unlock mce207 failed with exit status 1", "P1", "resolved", None, ["AVP-119720"], 141.0, 1.8),
            ("slack_1797732291847779", "1797732291.847779", "Dispatch", "Unable to deploy release branch for DC mission after multiple BK attempts", "P1", "resolved", None, ["AVP-119702"], 150.0, 6.0),
            ("slack_1797695346662149", "1797695346.662149", "Dispatch", "Deploy command exited with status 1", "P1", "resolved", None, ["AVP-119689"], 161.0, 2.0),
            ("slack_1798507658432359", "1798507658.432359", "ADP or Stack Tooling Issues v2", "Deprecation of Frontier AWS simulation queues — rebase FSW off master", "P2", "resolved", None, [], 30.0, 1.5),
            ("slack_1798612166730329", "1798612166.730329", "Buildkite or PMT Dev Tooling Breakage", "OCIR upload failures likely due to known OCI issues", "P2", "resolved", None, [], 5.0, 3.0),
        ]

        now = datetime.datetime.now(datetime.timezone.utc)
        for idx, (inc_id, ext_id, wf, title, prio, status, waiting_on, jiras, age_hours, res_hours) in enumerate(real_samples):
            created_dt = now - datetime.timedelta(hours=age_hours)
            resolved_dt = (created_dt + datetime.timedelta(hours=res_hours)) if res_hours is not None else None
            last_act = resolved_dt or (now - datetime.timedelta(hours=idx % 12))
            
            # Canonical Slack deep link format
            permalink = f"https://grid-appliedint.enterprise.slack.com/archives/{channel_id}/p{ext_id.replace('.', '')}?thread_ts={ext_id}&cid={channel_id}"

            run_query(
                cursor,
                """
                INSERT INTO incidents (
                    id, source_id, external_id, channel_id, permalink,
                    workflow_type, title, summary, priority, status,
                    waiting_on, reporter, dris_json, jira_keys_json,
                    buildkite_url, component, cluster, has_check_reaction,
                    reply_count, created_at, resolved_at, last_activity_at,
                    resolution_hours, raw_metadata_json
                ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                """,
                (
                    inc_id,
                    "sample_seed",
                    ext_id,
                    channel_id,
                    permalink,
                    wf,
                    title,
                    title,
                    prio,
                    status,
                    waiting_on,
                    "sample-bot",
                    json.dumps([]),
                    json.dumps(jiras),
                    None,
                    None,
                    "frontier_oci",
                    status == "resolved",
                    (idx % 9) + 1,
                    created_dt.isoformat(),
                    resolved_dt.isoformat() if resolved_dt else None,
                    last_act.isoformat(),
                    res_hours,
                    json.dumps({"seeded": True}),
                ),
            )
        conn.commit()
