"""The nightly backup copies a database that is being written to (scripts/backup-vps.py)."""
import importlib.util
from pathlib import Path
import sqlite3
import sys
import tempfile
import threading
import time
import types
import unittest

# Linux-only modules the script imports; the copy itself does not use them.
for name in ('fcntl', 'pwd'):
    try:
        __import__(name)
    except ImportError:
        sys.modules[name] = types.ModuleType(name)
spec = importlib.util.spec_from_file_location('backup_vps', Path(__file__).parent / 'scripts' / 'backup-vps.py')
backup_vps = importlib.util.module_from_spec(spec)
spec.loader.exec_module(backup_vps)


class BusyDatabase(unittest.TestCase):
    def setUp(self):
        self.folder = tempfile.TemporaryDirectory()
        self.database = Path(self.folder.name) / 'live.sqlite'
        self.db = sqlite3.connect(self.database, check_same_thread=False, isolation_level=None)
        self.db.execute('PRAGMA journal_mode=WAL')
        self.db.execute('PRAGMA synchronous=OFF')
        self.db.execute('CREATE TABLE filler(data BLOB)')
        self.db.execute('CREATE TABLE pairs(a INTEGER, b INTEGER)')
        self.db.executemany('INSERT INTO filler VALUES (?)', [(bytes(100_000),)] * 400)
        self.stop, self.writes = threading.Event(), 0
        self.writer = threading.Thread(target=self.write)
        self.writer.start()

    def tearDown(self):
        self.stop.set()
        self.writer.join()
        self.db.close()
        self.folder.cleanup()

    def write(self):
        # Two rows per transaction: a consistent copy always holds an even number.
        while not self.stop.is_set():
            self.db.execute('BEGIN')
            self.db.execute('INSERT INTO pairs VALUES (?, 1)', (self.writes,))
            self.db.execute('INSERT INTO pairs VALUES (?, 2)', (self.writes,))
            self.db.execute('COMMIT')
            self.writes += 1
            time.sleep(0.002)

    def test_copy_finishes_while_the_services_keep_writing(self):
        while self.writes < 5:
            time.sleep(0.01)
        snapshot, before = Path(self.folder.name) / 'copy.sqlite', self.writes
        started = time.monotonic()
        self.assertTrue(backup_vps.copy_database(self.database, snapshot))
        self.assertLess(time.monotonic() - started, 20)
        copy = sqlite3.connect(snapshot)
        rows = copy.execute('SELECT COUNT(*) FROM pairs').fetchone()[0]
        filler = copy.execute('SELECT COUNT(*) FROM filler').fetchone()[0]
        copy.close()
        self.assertEqual((rows % 2, filler), (0, 400))
        self.assertGreaterEqual(rows, before * 2)
        written = self.writes
        time.sleep(0.2)
        self.assertGreater(self.writes, written, 'the services were not blocked')


if __name__ == '__main__':
    unittest.main()
