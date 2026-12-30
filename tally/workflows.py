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


def seed_sample_incidents_if_empty():
    if os.environ.get("SLACK_BOT_TOKEN") or os.environ.get("DISABLE_SAMPLE_SEED") == "1":
        return

    with get_db() as conn:
        cursor = conn.cursor()
        run_query(cursor, "SELECT count(*) AS cnt FROM incidents")
        if cursor.fetchone()["cnt"] > 0:
            return

        now = datetime.datetime.now(datetime.timezone.utc)
        channel_id = "C08Q4AHG81F"

        samples = [
            # Current week (0-6 days ago)
            ("sample_01", "Dispatch", "Repository pre-exit status 1 (ci_unlock mce201)", "P1", "waiting", "Garage", ["AVP-122238"], 1, None),
            ("sample_02", "Dispatch", "Deploy taking a long time on mce207", "P1", "waiting", "Garage", ["AVP-121524"], 2, None),
            ("sample_03", "Dispatch", "Deployment Failed, Exit Status 50 (SSH session not active)", "P1", "waiting", "Garage", ["AVP-121385"], 3, None),
            ("sample_04", "Dispatch", "Deployment command terminated by SIGTERM after SSL engine closed", "P1", "resolved", None, ["AVP-121043"], 5, 3.5),
            ("sample_05", "Buildkite or PMT Dev Tooling Breakage", "Presubmit failing on infra access errors: OCIR, OCI object storage, Ursa", "P2", "open", None, [], 1, None),
            ("sample_06", "Buildkite or PMT Dev Tooling Breakage", "Upload pipeline step fails out of presubmit", "P1", "open", None, [], 2, None),
            ("sample_07", "Buildkite or PMT Dev Tooling Breakage", "Intermittent SparseFlow Cars CUDA training test failure on master", "P2", "resolved", None, ["AVP-120312"], 2, 5.2),
            ("sample_08", "Buildkite or PMT Dev Tooling Breakage", "PR CICD Test failure due to git checkout issue", "P2", "needs_check", None, [], 4, None),
            ("sample_09", "Data Engine Breakage v2", "SF server 5 went down affecting data offload", "P2", "open", None, [], 3, None),
            ("sample_10", "ADP or Stack Tooling Issues v2", "Sim metric workflow stuck in BLOCKED: OCI cert rotation 401", "P1", "open", None, ["NEU-59070"], 5, None),
            ("sample_11", "ADP or Stack Tooling Issues v2", "FSW Master Workspace auto-pull failing on Frontier", "P1", "resolved", None, [], 6, 2.4),
            ("sample_12", "Vehicle Deployment Breakage", "Deploy exit status 1 redirected to Dispatch", "P2", "needs_check", None, ["AVP-119690"], 6, None),

            # 1 week ago (8-13 days ago)
            ("sample_13", "Dispatch", "bazel deployer exit status 10 on mce105 (no_ci_unlock)", "P1", "waiting", "Garage", ["AVP-119721"], 9, None),
            ("sample_14", "Dispatch", "Unable to deploy release branch for DC mission", "P1", "resolved", None, ["AVP-119702"], 10, 6.0),
            ("sample_15", "Buildkite or PMT Dev Tooling Breakage", "Bazel CUDA test failing on master since PR 168022", "P1", "resolved", None, ["AVP-120312"], 8, 4.1),
            ("sample_16", "Buildkite or PMT Dev Tooling Breakage", "absl/synchronization/mutex.cc compile failed in Render Presubmit", "P3", "needs_check", None, ["AVP-120973"], 8, None),
            ("sample_17", "ADP or Stack Tooling Issues v2", "Frontier OCI logsim queue stalled >2h", "P1", "resolved", None, ["NEU-58810"], 11, 3.0),
            ("sample_18", "Data Engine Breakage v2", "SF server 1 offline during nightly ingest", "P2", "resolved", None, [], 12, 8.5),
            ("sample_19", "Vehicle Deployment Breakage", "Rig lock timeout on mce104", "P2", "resolved", None, [], 13, 2.0),

            # 2 weeks ago (15-20 days ago)
            ("sample_20", "Dispatch", "Vehicle VPN handshake timeout during deploy", "P1", "resolved", None, ["AVP-118901"], 16, 4.5),
            ("sample_21", "Buildkite or PMT Dev Tooling Breakage", "Remote cache gRPC deadline exceeded on presubmit", "P1", "resolved", None, ["AVP-118842"], 17, 1.8),
            ("sample_22", "Buildkite or PMT Dev Tooling Breakage", "Wheel mirror 502 breaking python builds", "P2", "resolved", None, [], 18, 2.5),
            ("sample_23", "ADP or Stack Tooling Issues v2", "Cloud Engine batch submission 500s on Frontier", "P1", "resolved", None, ["NEU-58402"], 18, 5.0),
            ("sample_24", "HMI CI or Tooling Breakage", "Flutter Linux runner image pull failure", "P2", "resolved", None, [], 19, 3.2),
            ("sample_25", "Eval Breakage", "Open-loop eval Lance writer schema mismatch", "P2", "resolved", None, [], 20, 6.4),

            # 3 weeks ago (22-27 days ago)
            ("sample_26", "Dispatch", "NvSciIpc channel step missing sudoers rule on mce105", "P1", "resolved", None, ["AVP-117400"], 23, 7.2),
            ("sample_27", "Buildkite or PMT Dev Tooling Breakage", "Buildkite agent fleet saturation in us-west", "P1", "resolved", None, ["AVP-117311"], 24, 3.6),
            ("sample_28", "ADP or Stack Tooling Issues v2", "ADP playback artifact upload throttling", "P2", "resolved", None, ["NEU-57910"], 25, 4.8),
            ("sample_29", "FW HIL Breakage", "HIL bench CAN gateway unreachable", "P1", "resolved", None, [], 26, 9.0),
            ("sample_30", "Data Engine Breakage v2", "Trino metastore sync lag >4h", "P2", "resolved", None, [], 27, 5.1),

            # 4 weeks ago (29-34 days ago)
            ("sample_31", "Buildkite or PMT Dev Tooling Breakage", "Docker registry rate limit on presubmit nodes", "P1", "resolved", None, ["AVP-116102"], 30, 2.9),
            ("sample_32", "ADP or Stack Tooling Issues v2", "Frontier staging cluster cert expiry", "P1", "resolved", None, ["NEU-57201"], 31, 4.0),
            ("sample_33", "Dispatch", "Deploy artifact S3 upload checksum mismatch", "P2", "resolved", None, ["AVP-116044"], 33, 5.5),
            ("sample_34", "Vehicle Deployment Breakage", "OTA bundle signing key rotation error", "P1", "resolved", None, [], 34, 6.2),

            # 5 weeks ago (36-41 days ago)
            ("sample_35", "Buildkite or PMT Dev Tooling Breakage", "Bazel BES uploader OOM on large presubmit", "P2", "resolved", None, ["AVP-115220"], 37, 5.0),
            ("sample_36", "ADP or Stack Tooling Issues v2", "Sim metric exporter timeout on large batches", "P2", "resolved", None, ["NEU-56880"], 39, 7.5),
            ("sample_37", "Data Engine Breakage v2", "Offload pipeline S3 credentials expired", "P1", "resolved", None, [], 40, 2.2),
        ]

        for idx, (inc_id, wf, title, prio, status, waiting_on, jiras, days_ago, res_hours) in enumerate(samples):
            created_dt = now - datetime.timedelta(days=days_ago, hours=(idx * 3) % 18)
            resolved_dt = (created_dt + datetime.timedelta(hours=res_hours)) if res_hours is not None else None
            last_act = resolved_dt or (now - datetime.timedelta(hours=idx % 12))
            ext_id = f"{int(created_dt.timestamp())}.000{idx:03d}"
            permalink = f"https://grid-appliedint.slack.com/archives/{channel_id}/p{ext_id.replace('.', '')}"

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
