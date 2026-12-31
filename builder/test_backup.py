import json
import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch

from backup import run_backup


class FakeResponse:
    def __init__(self, payload):
        self.payload = payload

    def __enter__(self):
        return self

    def __exit__(self, *args):
        return False

    def read(self):
        return json.dumps(self.payload).encode()


class BackupTests(unittest.TestCase):
    @patch("backup.urlopen")
    def test_run_backup_writes_rows_and_manifest(self, mocked_urlopen):
        mocked_urlopen.side_effect = lambda request, timeout: FakeResponse([{"id": 1}])
        with tempfile.TemporaryDirectory() as tmp:
            manifest = run_backup("https://example.supabase.co", "test-key", tmp)
            self.assertEqual(manifest["tables"]["stores"], 1)
            self.assertTrue((Path(tmp) / "stores.json").exists())
            self.assertTrue((Path(tmp) / "manifest.json").exists())
            saved = json.loads((Path(tmp) / "stores.json").read_text())
            self.assertEqual(saved, [{"id": 1}])


if __name__ == "__main__":
    unittest.main()
