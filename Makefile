DANA  ?= $(shell command -v dana 2>/dev/null || echo $(HOME)/.local/bin/dana)
# Commit the image is built from; "-dirty" marks uncommitted changes to tracked files.
GIT_SHA = $(shell git rev-parse --short=12 HEAD)$(shell git diff --quiet HEAD || echo -dirty)
IMAGE  = sds-sim-runtime:local
PORT  ?= 8080

.PHONY: run
run:
	SIM_RUNTIME_ALLOW_LOCAL_TASKS=1 FLASK_APP=app.py python3 -m flask run --port $(PORT)

.PHONY: frontend
frontend:
	cd frontend && npm ci && npm run build

# Host node may be too old for Vite; this builds the frontend in a container instead. The whole repo
# is mounted because the build bundles docs/explainers/pages.
.PHONY: frontend-docker
frontend-docker:
	docker run --rm -v $(CURDIR):/repo -w /repo/frontend node:22 sh -c "npm ci && npm run build"

.PHONY: test
test:
	python3 -m pytest -q tests

.PHONY: image
image:
	docker build --build-arg GIT_SHA=$(GIT_SHA) -t $(IMAGE) -t sds-sim-runtime:$(GIT_SHA) .

# Run the image locally with SQLite storage and a pasted token for live queries.
.PHONY: run-image
run-image: image
	docker run --rm -p $(PORT):8080 -e SIM_RUNTIME_ALLOW_LOCAL_TASKS=1 -e ADP_AUTH_TOKEN="$(ADP_AUTH_TOKEN)" $(IMAGE)

# Deploys to the environment in project.toml; `dana app deploy` builds the Dockerfile.
.PHONY: deploy
deploy: image
	$(DANA) app deploy --image sds-sim-runtime:$(GIT_SHA)

.PHONY: logs
logs:
	$(DANA) app logs -a sds-sim-runtime --follow
