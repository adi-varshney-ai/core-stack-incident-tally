import pytest
import json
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

def test_current_status(client):
    rv = client.get("/api/status/current?include_views=1")
    assert rv.status_code == 200
    data = rv.get_json()
    assert "overall_status" in data
    assert "summary" in data
    assert "kpi_rows" in data

def test_weekly_status(client):
    rv = client.get("/api/status/weekly?include_views=1")
    assert rv.status_code == 200
    data = rv.get_json()
    assert "week_end" in data
    assert "weekly_trend_rows" in data
    assert "kpi_rows" in data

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
