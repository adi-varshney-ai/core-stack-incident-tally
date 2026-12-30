FROM node:22-alpine AS frontend
WORKDIR /fe
COPY frontend/package.json frontend/package-lock.json ./
RUN npm ci
COPY frontend/ ./
# The Reference tab's explainer pages are bundled from ../docs/explainers at build time.
COPY docs/explainers/ /docs/explainers/
RUN npm run build

FROM python:3.11-slim
WORKDIR /app
RUN pip install --no-cache-dir uv
COPY pyproject.toml uv.lock ./
RUN uv sync --no-dev
# After the dependency layers so a new commit does not invalidate them.
ARG GIT_SHA=unknown
ENV GIT_SHA=$GIT_SHA
COPY app.py ./
COPY simruntime/ ./simruntime/
COPY --from=frontend /fe/dist ./frontend/dist
ENV PORT=8080
# Local SQLite fallback lives here when PGHOST is not injected; on Dana it is unused.
ENV SIM_RUNTIME_SQLITE=/app/data/samples.sqlite
# One worker so the in-process cache and the single-flight task lock mean something; the
# long timeout covers a scheduled backfill call.
CMD ["uv", "run", "gunicorn", "--bind", "0.0.0.0:8080", "--workers", "1", "--threads", "8", "--timeout", "1800", "app:app"]
