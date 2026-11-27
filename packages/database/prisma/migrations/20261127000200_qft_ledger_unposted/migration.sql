-- QFT PR8: reserve UNPOSTED ledger status for 未出帐财务 tab (no backfill of existing rows).

ALTER TYPE "LedgerStatus" ADD VALUE IF NOT EXISTS 'UNPOSTED';