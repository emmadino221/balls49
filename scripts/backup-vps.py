#!/usr/bin/env python3
"""Create a private SQLite/state backup and verify its encrypted Drive upload.

Run as root on the VPS. Uses the balls49 user's existing rclone configuration.
Does not stop services or restore live files. Prunes old archives only after verification.
"""
import contextlib
import datetime
import fcntl
import hashlib
import io
import json
import os
from pathlib import Path
import pwd
import re
import sqlite3
import subprocess
import tarfile
import tempfile
import time

USER = 'balls49'
WORKER = Path('/home/balls49/balls49')
SITE = Path('/home/balls49/balls49-site')
# Every virtual football match with its odds, picks and score: the prediction models learn from it.
VIRTUAL_DATABASE = Path('/var/lib/balls49-virtual/matches.db')
DESTINATION = 'gdrive_backup:application-backups/'
ARCHIVE_NAME = re.compile(r'backup-(\d{8}T\d{6}Z)\.tar\.gz')


def retention_candidates(items, current_name, now):
    """Fail closed on ambiguous listings; keep the current archive and newest seven."""
    archives = []
    seen = set()
    for item in items:
        name = item.get('Path', '')
        match = ARCHIVE_NAME.fullmatch(name)
        if item.get('IsDir') or not match:
            continue
        if name in seen:
            raise RuntimeError('Duplicate archive names; retention stopped')
        seen.add(name)
        created = datetime.datetime.strptime(match[1], '%Y%m%dT%H%M%SZ').replace(tzinfo=datetime.timezone.utc)
        modified = datetime.datetime.fromisoformat(item['ModTime'].replace('Z', '+00:00'))
        if modified.tzinfo is None or created > now or modified > now:
            raise RuntimeError('Unexpected archive timestamps; retention stopped')
        archives.append((name, created, modified))
    if current_name not in seen:
        raise RuntimeError('Verified archive not in remote listing; retention stopped')
    keep = {item[0] for item in sorted(archives, key=lambda item: item[1], reverse=True)[:7]}
    keep.add(current_name)
    cutoff = now - datetime.timedelta(days=30)
    return [name for name, created, modified in archives
            if name not in keep and created < cutoff and modified < cutoff]


def prune_archives(rclone, current_name):
    items = json.loads(subprocess.check_output(
        rclone + ['lsjson', DESTINATION, '--files-only', '--max-depth', '1'],
        text=True, timeout=180))
    candidates = retention_candidates(items, current_name, datetime.datetime.now(datetime.timezone.utc))
    for name in candidates:
        # Exact single-file deletes only; never purge/sync or empty the Drive trash.
        subprocess.run(rclone + ['deletefile', DESTINATION + name, '--drive-use-trash=true'],
                       check=True, timeout=180)
    print(f'Retention complete: {len(candidates)} archives older than 30 days moved to Drive trash. Newest seven retained.')
STATE_NAMES = (
    'session_state.json', 'site_users.json', 'draws.json', 'predictions.json',
    'last_prediction.json', 'streaks.json', 'win_steps.json', 'ml_streaks.json',
    'ml_retraining_model.json', 'telegram_prediction_outbox.json',
    'collector_daily_reset.json', 'daily_pending_settlements.json',
)


def copy_database(database, snapshot):
    """Copy a live SQLite database in one step, then check the copy.

    One step reads a single WAL snapshot: the services keep writing and cannot disturb it.
    Copying a few pages at a time restarts from the first page whenever a service writes
    in between, so on a busy night it never finished (5 of 14 nights in December 2026).
    """
    source = sqlite3.connect(database.as_uri() + '?mode=ro', uri=True)
    target = sqlite3.connect(snapshot)
    try:
        source.backup(target, pages=-1)
        return target.execute('PRAGMA integrity_check').fetchall() == [('ok',)]
    finally:
        target.close()
        source.close()


def virtual_snapshot(database, snapshot):
    """Copy the virtual football database. Returns what went wrong, or None.

    A problem here must not stop the accounts and worker data from being backed up: the caller
    finishes the archive first and then fails, which sends the failure email.
    """
    try:
        if not database.is_file():
            return 'the file is missing'
        if not copy_database(database, snapshot):
            return 'the copy failed its integrity check'
        with contextlib.closing(sqlite3.connect(snapshot)) as copy:
            matches = copy.execute('SELECT count(*) FROM matches').fetchone()[0]
        if not matches:
            return 'the copy has no matches'
        print(f'Virtual football matches in this backup: {matches}', flush=True)
        return None
    except (OSError, sqlite3.Error) as error:
        return type(error).__name__


def service_env(service):
    pid = subprocess.check_output(
        ['systemctl', 'show', service, '--property=MainPID', '--value'], text=True).strip()
    if not pid.isdigit() or int(pid) <= 0:
        raise RuntimeError(f'{service} is not running; cannot resolve its live configuration')
    entries = Path(f'/proc/{pid}/environ').read_bytes().split(b'\0')
    return dict(entry.decode().split('=', 1) for entry in entries if b'=' in entry)


def configured_path(env, name, fallback, cwd):
    path = Path(env.get(name) or fallback)
    return path if path.is_absolute() else cwd / path


def main():
    if os.geteuid() != 0:
        raise RuntimeError('Run with sudo python3 scripts/backup-vps.py')
    os.umask(0o077)
    lock = open('/run/lock/balls49-backup.lock', 'w')
    fcntl.flock(lock, fcntl.LOCK_EX | fcntl.LOCK_NB)
    account = pwd.getpwnam(USER)
    config = Path(account.pw_dir) / '.config/rclone/rclone.conf'
    if not config.is_file():
        raise RuntimeError('Expected rclone configuration is missing')
    if config.stat().st_uid != account.pw_uid or config.stat().st_mode & 0o077:
        raise RuntimeError('rclone.conf must belong to balls49 with permissions 600')
    rclone = ['runuser', '-u', USER, '--', 'rclone', '--config', str(config)]
    remotes = subprocess.check_output(rclone + ['listremotes'], text=True).splitlines()
    if 'gdrive_backup:' not in remotes:
        raise RuntimeError('Encrypted gdrive_backup remote is missing')
    # Never send the archive through an unencrypted remote of the same name.
    import configparser
    settings = configparser.ConfigParser(interpolation=None)
    settings.read(config)
    if settings.get('gdrive_backup', 'type', fallback='') != 'crypt':
        raise RuntimeError('gdrive_backup must be an rclone crypt remote')
    worker_env = service_env('balls49-bot')
    site_env = service_env('balls49-site')
    timestamp = datetime.datetime.now(datetime.timezone.utc).strftime('%Y%m%dT%H%M%SZ')
    manifest = {'createdUtc': timestamp, 'files': [], 'missingOptional': [],
                'consistency': 'Each SQLite database is consistent. Live JSON files are validated individually; this is not an atomic snapshot across services.',
                'restoreWarning': 'Restore offline. Do not start restored betting services until credentials, pending bets and sessions have been reviewed.'}
    with tempfile.TemporaryDirectory(prefix='balls49-backup-') as temporary:
        stage = Path(temporary)
        archive = stage / f'backup-{timestamp}.tar.gz'
        added = set()
        with tarfile.open(archive, 'w:gz') as tar:
            def add_bytes(source, content):
                source = Path(source).absolute()
                if str(source) in added:
                    return
                added.add(str(source))
                name = 'files/' + source.as_posix().lstrip('/')
                info = tarfile.TarInfo(name)
                info.size, info.mode, info.mtime = len(content), 0o600, int(time.time())
                tar.addfile(info, io.BytesIO(content))
                manifest['files'].append({'path': str(source), 'sha256': hashlib.sha256(content).hexdigest()})

            def add_file(path, optional=False, validate_json=False):
                path = Path(path)
                if not path.exists() and optional:
                    manifest['missingOptional'].append(str(path))
                    return
                for attempt in range(5):
                    try:
                        content = path.read_bytes()
                        if validate_json:
                            json.loads(content)
                        add_bytes(path, content)
                        return
                    except (json.JSONDecodeError, UnicodeDecodeError):
                        if attempt == 4:
                            raise RuntimeError(f'Could not capture valid JSON: {path}') from None
                        time.sleep(0.2)

            for label, env, cwd, fallback in (
                ('website', site_env, SITE, '/var/lib/balls49-site/site_users.sqlite'),
                ('worker', worker_env, WORKER, str(WORKER / 'site_users.sqlite')),
            ):
                database = configured_path(env, 'SITE_DB_PATH', fallback, cwd)
                key = configured_path(env, 'SITE_VAULT_KEY_FILE', str(database) + '.security-key', cwd)
                key_before = key.read_bytes()
                if len(key_before) != 32:
                    raise RuntimeError(f'Invalid vault key length for {label}')
                snapshot = stage / f'{label}.sqlite'
                if not copy_database(database, snapshot):
                    raise RuntimeError(f'Integrity check failed for {label}')
                if key.read_bytes() != key_before:
                    raise RuntimeError('Vault key changed during backup; retry')
                add_bytes(database, snapshot.read_bytes())
                add_bytes(key, key_before)
            snapshot = stage / 'virtual.sqlite'
            virtual_problem = virtual_snapshot(VIRTUAL_DATABASE, snapshot)
            if virtual_problem:
                manifest['virtualFootballProblem'] = virtual_problem
            else:
                add_bytes(VIRTUAL_DATABASE, snapshot.read_bytes())
            for name in STATE_NAMES:
                add_file(WORKER / name, optional=True, validate_json=True)
            keys = configured_path(worker_env, 'EXTENSION_KEYS_FILE', str(WORKER / 'extension-users.json'), WORKER)
            add_file(keys, validate_json=True)
            add_file(WORKER / 'cookies.txt', optional=True)
            for path in ('/etc/balls49.env', '/etc/balls49/site.env',
                         '/etc/balls49/extension.env', '/etc/balls49/site-publisher.env'):
                add_file(path)
            for root in (Path('/etc/nginx'), Path('/etc/letsencrypt')):
                for path in sorted(root.rglob('*')):
                    if path.is_file() and not path.is_symlink():
                        add_file(path)
                    elif path.is_symlink():
                        manifest.setdefault('symlinks', []).append({'path': str(path), 'target': os.readlink(path)})
            for service in ('balls49-site', 'balls49-bot', 'balls49-collector'):
                add_file(f'/etc/systemd/system/{service}.service')
                for path in Path(f'/etc/systemd/system/{service}.service.d').glob('*.conf'):
                    add_file(path)
            for name in ('balls49-backup.service', 'balls49-backup.timer', 'balls49-backup-alert.service'):
                add_file(Path('/etc/systemd/system') / name, optional=True)
            for path in Path('/etc/systemd/system/balls49-backup.service.d').glob('*.conf'):
                add_file(path)
            add_file('/etc/balls49/backup-alert.env', optional=True)
            for cwd in (SITE, WORKER):
                manifest.setdefault('commits', {})[str(cwd)] = subprocess.check_output(
                    ['runuser', '-u', USER, '--', 'git', '-C', str(cwd), 'rev-parse', 'HEAD'], text=True).strip()
            data = json.dumps(manifest, indent=2).encode()
            info = tarfile.TarInfo('manifest.json')
            info.size, info.mode = len(data), 0o600
            tar.addfile(info, io.BytesIO(data))
        remote = DESTINATION + archive.name
        with archive.open('rb') as stream:
            subprocess.run(rclone + ['rcat', remote], stdin=stream, check=True, timeout=1800)
        # Download through crypt again and compare every byte without printing contents.
        expected = hashlib.sha256()
        with archive.open('rb') as stream:
            for block in iter(lambda: stream.read(1024 * 1024), b''):
                expected.update(block)
        restored = stage / 'downloaded.tar.gz'
        with restored.open('wb') as stream:
            subprocess.run(rclone + ['cat', remote], stdout=stream, check=True, timeout=1800)
        actual = hashlib.sha256()
        with restored.open('rb') as stream:
            for block in iter(lambda: stream.read(1024 * 1024), b''):
                actual.update(block)
        if expected.digest() != actual.digest():
            raise RuntimeError('Downloaded backup checksum did not match')
        print(f'Backup uploaded and download verified: {remote}', flush=True)
        print(f'Files: {len(manifest["files"])}; optional files absent: {len(manifest["missingOptional"])}')
        print('No live files were restored.', flush=True)
        prune_archives(rclone, archive.name)
        if virtual_problem:
            raise RuntimeError(f'Everything else is backed up, but not the virtual football database: {virtual_problem}')


if __name__ == '__main__':
    main()
