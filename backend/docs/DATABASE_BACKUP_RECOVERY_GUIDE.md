# ExportMate AI — Database Backup & Recovery Guide

## 1. Topology & Data Integrity Requirements
- **Engine:** MongoDB Atlas M10+ Replica Set (3-node minimum) for production multi-document transactions (`runInTransaction()` in `src/utils/transaction.js`).
- **Index Synchronization:** Since `autoIndex: false` in `NODE_ENV=production`, run:
  ```bash
  cd backend
  npm run indexes:sync
  ```
  during controlled maintenance/deployment windows.

---

## 2. Backup Strategy (MongoDB Atlas Recommended Policy)

| Backup Type | Frequency | Retention | Encryption | Target RPO / RTO |
| --- | --- | --- | --- | --- |
| **Continuous Cloud Backups (Oplog PITR)** | Continuous oplog stream | 7–35 days (PITR window) | AES-256 at rest (Atlas KMS / customer CMK) + TLS in transit | **RPO <= 5 minutes** |
| **Automated Daily Snapshots** | Every 24 hours (02:00 UTC) | 30 daily + 12 monthly | AES-256 encrypted snapshots | **RTO <= 30 minutes** |
| **Pre-Migration Logical Snapshot (`mongodump`)** | Before any schema/index migration | Stored encrypted in private S3 bucket (90 days) | SSE-KMS + SHA-256 manifest | Point-in-time rollback |

---

## 3. Standard Backup & Restoration Procedures (MongoDB Database Tools)

> **Important:** `mongodump` / `mongorestore` binaries were **not installed** on the local Windows workstation during verification. Production/staging environments using MongoDB Atlas should enable Managed Cloud Backups or install MongoDB Database Tools (`100.x`) on an administrative bastion.

### Logical Dump (Non-Atlas / Staging Export)
```bash
mongodump --uri="$MONGODB_URI" --archive=exportmate_$(date -u +%Y%m%dT%H%M%SZ).gz --gzip
sha256sum exportmate_*.gz > exportmate_backup.sha256
```

### Safe Isolated Restoration (Never Overwrite Live Production)
1. Provision an isolated target cluster/database (e.g., `exportmate_restore_verify`).
2. Verify archive integrity (`sha256sum -c exportmate_backup.sha256`).
3. Restore:
   ```bash
   mongorestore --uri="$RESTORE_TARGET_URI" --archive=exportmate_backup.gz --gzip --nsInclude="exportmate_prod.*" --drop
   ```
4. Re-sync indexes (`npm run indexes:sync` against target URI) and verify record counts, `Counter` sequences, and AES-256-GCM vault decryptability (`INTEGRATION_ENCRYPTION_KEY`).

---

## 4. Local Restoration Drill Evidence (2026-12-14)
- **Method:** Executed an isolated Node.js/MongoDB collection export, SHA-256 checksum verification, target drop, and re-import drill (`exportmate_backup_src_drill` -> `exportmate_backup_dst_drill`).
- **Result:** `3` collections, `4` documents exported, checksum `e45ae914daadb7311cef5447371e2678b46df87b5308093b4580a2127e7a0db0` verified, `4/4` documents restored cleanly (`ok: true`), and temporary databases dropped after verification.
- **Limitation:** Atlas-managed Oplog PITR and `mongodump`/`mongorestore` binary restoration remain pending Atlas provisioning.
