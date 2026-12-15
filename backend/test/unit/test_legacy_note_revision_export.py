"""Read-only, synthetic note_revisions export contract and fail-closed cases."""

import base64
import hashlib
import json
import subprocess
import sys
import unittest

from pathlib import Path
from unittest.mock import patch

import zstandard as zstd

from topix.store import legacy_note_revision_export as exporter

_FIXTURES = Path(__file__).parent / "fixtures"
_RAW = (_FIXTURES / "legacy-note-revisions.rows.json").read_bytes()
_EXPECTED = (_FIXTURES / "legacy-note-revisions.manifest.json").read_bytes()


def _replace_snapshot(row: dict, original: bytes) -> None:
    """Emulate the original SHA-256 before level-3 zstd and BYTEA transport."""
    frame = zstd.ZstdCompressor(level=3).compress(original)
    row["snapshot_hash"] = hashlib.sha256(original).hexdigest()
    row["snapshot_compressed"] = base64.b64encode(frame).decode("ascii")


def _run_cli(payload: bytes) -> subprocess.CompletedProcess:
    """Run the actual offline stdin/stdout filter without a database."""
    return subprocess.run([sys.executable, exporter.__file__], input=payload, capture_output=True, timeout=5, check=False)


class TestRevisionExport(unittest.TestCase):
    """Exercise raw rows serialized from two synthetic Note models and a golden manifest."""

    def setUp(self) -> None:
        """Load an independent pair for every check."""
        self.dump = json.loads(_RAW)
        self.first, self.second = self.dump["rows"]
        self.raw_note = json.loads(_EXPECTED)["revisions"][1]["snapshotJson"].encode("utf-8")

    def _export(self) -> dict:
        """Validate the current in-memory fixture."""
        return exporter.export_manifest(json.dumps(self.dump).encode("utf-8"))

    def test_exact_golden_output(self) -> None:
        """Compare every byte, including non-ASCII text, subsecond timestamps and provenance."""
        result = _run_cli(_RAW)
        self.assertEqual((result.returncode, result.stderr, result.stdout), (0, b"", _EXPECTED))

    def test_original_utf8_identity(self) -> None:
        """Never recompute identity from a normalized JSON object."""
        text = self.raw_note + b"\n"
        _replace_snapshot(self.second, text)
        self.first["created_at"] = "2026-01-03T03:04:05.123455+00:00"
        first, second = self._export()["revisions"]
        self.assertEqual(first["createdAt"], "2026-01-03T03:04:05.123455Z")
        self.assertEqual(second["snapshotJson"].encode("utf-8"), text)
        self.assertEqual(second["snapshotHash"], hashlib.sha256(text).hexdigest())

    def test_bad_rows(self) -> None:
        """Reject ambiguous identity, authors, timestamps, transport and hash values."""
        for overrides in (
            {"id": self.first["id"]},
            {"user_uid": None},
            {"user_uid": ""},
            {"note_id": "different"},
            {"created_at": self.first["created_at"]},
            {"created_at": "2026-01-03T00:00:00"},
            {"created_at": "2026-02-31T12:00:00Z"},
            {"created_at": "2026-01-03T00:00:00.1234567Z"},
            {"created_at": "2026-01-01T00:00:00Z"},
            {"snapshot_hash": "0" * 64},
            {"snapshot_hash": self.second["snapshot_hash"].upper()},
            {"compression": "gzip"},
            {"snapshot_compressed": "!"},
            {"unexpected": True},
        ):
            with self.subTest(field=next(iter(overrides))), patch.dict(self.second, overrides), self.assertRaises(ValueError):
                self._export()

    def test_strict_envelope(self) -> None:
        """Reject wrong counts, version, duplicate keys and oversized input."""
        for payload in (
            _RAW.replace(b".v1", b".v2"),
            _RAW.replace(b'"rows":', b'"rows":[],"rows":'),
            b" " * (exporter.MAX_DUMP_BYTES + 1),
        ):
            with self.assertRaises(ValueError):
                exporter.export_manifest(payload)
        for rows in ([self.first], [self.first, self.second, self.second]):
            with patch.dict(self.dump, {"rows": rows}), self.assertRaises(ValueError):
                self._export()

    def test_wrong_subject_even_with_recomputed_hash(self) -> None:
        """Bind both rows to a single active root text note."""
        for field in (
            {"graph_uid": "other"},
            {"id": "other"},
            {"type": "document"},
            {"style": {"type": "image"}},
            {"parent_id": "other"},
            {"deleted_at": "2026-01-02"},
            {"content": {"markdown": 4}},
        ):
            _replace_snapshot(self.second, json.dumps({**json.loads(self.raw_note), **field}).encode("utf-8"))
            with self.assertRaises(ValueError):
                self._export()

    def test_bad_snapshot_json(self) -> None:
        """Reject corrupt or ambiguous snapshots after checking their original hash."""
        for raw in (
            b"\xff",
            self.raw_note.replace(b"{", b'{"id":"other",', 1),
            self.raw_note.replace(b'"x":20.0', b'"x":1e9999'),
            self.raw_note.replace(b"Second note", b"\\ud800"),
        ):
            _replace_snapshot(self.second, raw)
            with self.assertRaises(ValueError):
                self._export()

    def test_invalid_frame(self) -> None:
        """Reject truncated, trailing and concatenated zstd frames."""
        frame = base64.b64decode(self.second["snapshot_compressed"])
        for blob in (frame[:-1], frame + b"x", frame + frame):
            self.second["snapshot_compressed"] = base64.b64encode(blob).decode("ascii")
            with self.assertRaises((ValueError, zstd.ZstdError)):
                self._export()

    def test_bounds_checked_before_decode(self) -> None:
        """A missing or oversized frame length must not trigger decompression."""
        for blob in (
            zstd.ZstdCompressor().compress(b"x" * (exporter.MAX_SNAPSHOT_BYTES + 1)),
            zstd.ZstdCompressor(write_content_size=False).compress(self.raw_note),
            b"x" * (exporter.MAX_COMPRESSED_BYTES + 1),
        ):
            self.first["snapshot_compressed"] = base64.b64encode(blob).decode("ascii")
            with patch.object(zstd, "ZstdDecompressor") as decoder, self.assertRaises(ValueError):
                self._export()
            decoder.assert_not_called()

    def test_failure_is_atomic_and_redacted(self) -> None:
        """The second row failing must leave no partial manifest or sensitive diagnostics."""
        payload = _RAW.replace(self.second["snapshot_hash"].encode(), b"private data")
        result = _run_cli(payload)
        self.assertEqual((result.returncode, result.stdout, result.stderr), (1, b"", b"Invalid legacy note revision export\n"))
