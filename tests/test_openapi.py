import json
import pytest
from app import app

@pytest.fixture
def client():
    app.config["TESTING"] = True
    with app.test_client() as client:
        yield client

def test_openapi_json_exists(client):
    with open("openapi.json", "r") as f:
        spec = json.load(f)
    assert spec["openapi"] == "3.0.3"
    assert "paths" in spec
    
    # Verify expected paths exist
    expected_paths = ["/api/status/current", "/api/status/weekly", "/api/incidents", "/api/health"]
    for p in expected_paths:
        assert p in spec["paths"]
        
    # Verify x-dana-audience agent tagging
    for path, methods in spec["paths"].items():
        for method, op in methods.items():
            if method == "get":
                assert "x-dana-audience" in op
                assert "agents" in op["x-dana-audience"]
