"""Test-only second program and a cluster without CI populations.

The production registry has one program, so tests of program selection and of clusters with no
populations register these for their duration.
"""
from unittest import mock

from simruntime import clusters

EXTRA = (
    clusters.Cluster("cars_prod", "Cars prod", "cars.example.test", "cars"),
    clusters.Cluster("cars_staging", "Cars staging", "cars.staging.example.test", "cars"),
    clusters.Cluster("ships_prod", "Ships prod", "ships.example.test", "ships"),
)


def patch_extra_clusters():
    """Patchers for CLUSTERS and PROGRAMS; start both, stop both."""
    return (mock.patch.dict(clusters.CLUSTERS, {c.key: c for c in EXTRA}),
            mock.patch.dict(clusters.PROGRAMS, {"cars": "Cars", "ships": "Ships"}))
