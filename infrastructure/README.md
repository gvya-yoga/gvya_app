# GVYA Infrastructure (`infrastructure`)

Local development infrastructure definitions and future deployment/IaC manifests.

> **Status:** Foundation phase. Contains local Docker Compose definition for PostgreSQL, Redis, and MinIO (private S3-compatible object storage).

## Local Development Services

Once Docker Desktop (or Docker Engine + Compose) is installed:

```bash
cp ../.env.example ../.env
# Update local passwords in ../.env (do not commit .env)
docker compose -f infrastructure/docker-compose.yml --env-file .env up -d
```

| Service | Purpose | Default Local Port |
| --- | --- | --- |
| `postgres` | PostgreSQL 16 (authoritative transactional DB) | `5432` |
| `redis` | Redis 7 (BullMQ queues, locks, rate limits) | `6379` |
| `minio` | S3-compatible private object storage | `9000` (API), `9001` (Console) |

## Security Notes

- Never reuse local passwords in staging or production.
- Production deployments should use managed PostgreSQL, managed Redis, and private cloud S3-compatible storage (with IAM/workload identity where possible).
- See [../docs/DEPLOYMENT.md](../docs/DEPLOYMENT.md) and [../docs/SECURITY.md](../docs/SECURITY.md).
