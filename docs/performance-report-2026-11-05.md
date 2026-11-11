# NFR-1 performance report

Run: 2026-11-05 06:46:49 UTC, local Bun API with PostgreSQL 16 in a disposable Podman container.
The database contained 5,000 synthetic patients and 20,000 synthetic appointments. Each endpoint
was warmed with 10 requests and measured over 100 requests. Results are specific to this local
environment.

| Endpoint | Failed | p95 | Maximum |
| --- | ---: | ---: | ---: |
| `/public/overview` | 0 | 4.39 ms | 5.58 ms |
| `/doctors/directory?page=1&pageSize=20` | 0 | 4.29 ms | 12.76 ms |

Result: pass. Both endpoints stayed below the charter thresholds of 500 ms p95 and 1,000 ms max.
