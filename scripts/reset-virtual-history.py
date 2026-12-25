"""Clear website virtual history only, with a checked backup and a persistent replay cutoff.

  --from-price-picks  keep the rounds whose Win pick was chosen from the match odds (25 December 2026
                      onwards) and clear everything before the first of them
  --dry-run           show what would be cleared and change nothing
"""
import argparse
from contextlib import closing
import os
from pathlib import Path
import sqlite3
import time

parser = argparse.ArgumentParser()
parser.add_argument('--database', required=True)
parser.add_argument('--from-price-picks', action='store_true')
parser.add_argument('--dry-run', action='store_true')
args = parser.parse_args()
path = Path(args.database).resolve(strict=True)
now = int(time.time() * 1000)


def when(milliseconds):
    return time.strftime('%d %b %Y %H:%M', time.gmtime(milliseconds / 1000 + 3600)) + ' Nigeria time'


with closing(sqlite3.connect(path.as_uri() + ('?mode=ro' if args.dry_run else '?mode=rw'), uri=True, timeout=30, isolation_level=None)) as db:
    total = db.execute('SELECT count(*) FROM site_virtual_matches').fetchone()[0]
    started = now
    if args.from_price_picks:
        # The whole first round is kept: its matches can be saved a second apart.
        started = db.execute("""SELECT min(created_at) FROM site_virtual_matches WHERE json_extract(payload, '$.roundId') =
            (SELECT json_extract(payload, '$.roundId') FROM site_virtual_matches WHERE json_extract(payload, '$.winRule') = 'odds'
             ORDER BY created_at, id LIMIT 1)""").fetchone()[0]
        if started is None:
            raise SystemExit('No round with the new picks was found. Nothing was changed.')
    older = db.execute('SELECT count(*) FROM site_virtual_matches WHERE created_at < ?', (started,)).fetchone()[0]
    print(f'Saved match records: {total}. To clear: {older}. To keep: {total - older}. Fresh history starts {when(started)}.')
    if args.dry_run:
        print('Dry run: nothing was changed.')
        raise SystemExit
    backup = path.with_name(f'{path.name}.before-virtual-reset-{now}')
    os.close(os.open(backup, os.O_CREAT | os.O_EXCL | os.O_WRONLY, 0o600))
    with closing(sqlite3.connect(backup)) as saved:
        db.backup(saved)
        check = saved.execute('PRAGMA quick_check').fetchone()[0]
        copied = saved.execute('SELECT count(*) FROM site_virtual_matches').fetchone()[0]
    if check != 'ok' or copied < total:
        raise SystemExit(f'The backup did not pass its check ({check}, {copied} of {total} records). Nothing was cleared.')
    print(f'Backup saved and checked: {backup}')
    # Only this table is deleted. Account data and collector training data stay intact.
    db.execute('BEGIN IMMEDIATE')
    try:
        db.execute('CREATE TABLE IF NOT EXISTS site_virtual_history_epoch (id INTEGER PRIMARY KEY CHECK(id=1), started_at INTEGER NOT NULL)')
        db.execute('INSERT INTO site_virtual_history_epoch VALUES (1,?) ON CONFLICT(id) DO UPDATE SET started_at=excluded.started_at', (started,))
        deleted = db.execute('DELETE FROM site_virtual_matches WHERE created_at < ?', (started,)).rowcount
        db.execute('COMMIT')
    except BaseException:
        db.execute('ROLLBACK')
        raise
    print(f'Cleared {deleted} website virtual match records.')
