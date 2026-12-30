import pytest
from app import app


@pytest.fixture
def client():
    app.config["TESTING"] = True
    with app.test_client() as client:
        yield client


def test_health(client):
    rv = client.get("/api/health")
    assert rv.status_code == 200
    data = rv.get_json()
    assert data["ok"] is True


def test_workflows_lists_canonical_slack_workflows(client):
    rv = client.get("/api/workflows")
    assert rv.status_code == 200
    data = rv.get_json()
    names = {row["workflow_type"] for row in data["rows"]}
    assert "Dispatch" in names
    assert "Buildkite or PMT Dev Tooling Breakage" in names
    assert "ADP or Stack Tooling Issues v2" in names
    assert "Data Engine Breakage v2" in names
    assert len(names) >= 8


def test_current_status(client):
    rv = client.get("/api/status/current?include_views=1")
    assert rv.status_code == 200
    data = rv.get_json()
    assert "overall_status" in data
    assert "summary" in data
    assert "kpi_rows" in data


def test_weekly_status_filters_actually_change_results(client):
    all_res = client.get("/api/status/weekly?include_views=1").get_json()
    dispatch_res = client.get("/api/status/weekly?workflow_type=Dispatch&include_views=1").get_json()
    open_res = client.get("/api/status/weekly?status=open&include_views=1").get_json()
    resolved_res = client.get("/api/status/weekly?status=resolved&include_views=1").get_json()

    assert "kpi_rows" in all_res
    assert all_res["summary"]["opened"] > 0
    assert dispatch_res["summary"]["opened"] > 0
    assert dispatch_res["summary"]["opened"] < all_res["summary"]["opened"]
    assert all(inc["workflow_type"] == "Dispatch" for inc in dispatch_res["matching_incidents"])

    assert open_res["summary"]["opened"] > 0
    assert resolved_res["summary"]["opened"] > 0
    assert open_res["summary"]["opened"] != resolved_res["summary"]["opened"]
    assert all(inc["status"] != "resolved" for inc in open_res["matching_incidents"])
    assert all(inc["status"] == "resolved" for inc in resolved_res["matching_incidents"])


def test_incidents_list(client):
    rv = client.get("/api/incidents")
    assert rv.status_code == 200
    data = rv.get_json()
    assert "rows" in data


def test_list_sources(client):
    rv = client.get("/api/sources")
    assert rv.status_code == 200
    data = rv.get_json()
    assert "sources" in data
    assert data["total"] >= 5

def test_slack_url_verification(client):
    rv = client.post("/slack/events", json={"type": "url_verification", "challenge": "challenge_token_123"})
    assert rv.status_code == 200
    assert rv.get_json() == {"challenge": "challenge_token_123"}
