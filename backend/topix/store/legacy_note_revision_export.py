"""Validate two exported Postgres note_revisions rows without opening a service.

Use stdin for the oldest-first JSON envelope (BYTEA as standard base64) and
stdout for the manifest. The downstream planner checks geometry, target and
author mappings. Neither raw nor normalized files belong in ordinary logs.
"""

from __future__ import annotations

import base64
import hashlib
import json
import re
import sys

from datetime import UTC, datetime

import zstandard as zstd

MAX_DUMP_BYTES = 192 * 1024
MAX_COMPRESSED_BYTES = 65 * 1024
MAX_SNAPSHOT_BYTES = 64 * 1024
_ROW = {"id", "note_id", "user_uid", "created_at", "snapshot_hash", "compression", "snapshot_compressed"}
_ID = re.compile(r"[a-zA-Z0-9][a-zA-Z0-9._:-]{0,127}")
_UTC = re.compile(r"[0-9]{4}-[0-9]{2}-[0-9]{2}T[0-9]{2}:[0-9]{2}:[0-9]{2}(?:\.[0-9]{1,6})?(?:Z|\+00:00)")


def _unique_object(pairs: list[tuple[str, object]]) -> dict:
    """Reject duplicate keys at every depth instead of silently choosing a value."""
    result = dict(pairs)
    if len(result) != len(pairs):
        raise ValueError("duplicate key")
    return result


def _object(text: str) -> dict:
    """Accept only a JSON object with finite numbers and valid Unicode."""
    data = json.loads(text, object_pairs_hook=_unique_object)
    if not isinstance(data, dict):
        raise ValueError("expected object")
    # Reject JS-incompatible NaN/Infinity and escaped unpaired surrogates.
    # This representation is never used for identity or for the output.
    json.dumps(data, ensure_ascii=False, allow_nan=False).encode("utf-8")
    return data


def _decode(encoded: str, expected_hash: str) -> str:
    """Bound a single original zstd frame before decoding and verify the original bytes."""
    frame = base64.b64decode(encoded, validate=True)
    if len(frame) > MAX_COMPRESSED_BYTES or base64.b64encode(frame).decode("ascii") != encoded:
        raise ValueError("invalid BYTEA")
    # note_revision.compress_snapshot uses a single frame with a known size.
    # max_output_size alone is not a bound when a frame advertises its size.
    params = zstd.get_frame_parameters(frame)
    if not 0 < params.content_size <= MAX_SNAPSHOT_BYTES or params.window_size > MAX_SNAPSHOT_BYTES or params.dict_id:
        raise ValueError("unsupported frame")
    raw = zstd.ZstdDecompressor(max_window_size=MAX_SNAPSHOT_BYTES).decompress(frame, max_output_size=MAX_SNAPSHOT_BYTES, allow_extra_data=False)
    if len(raw) != params.content_size or hashlib.sha256(raw).hexdigest() != expected_hash:
        raise ValueError("snapshot mismatch")
    return raw.decode("utf-8")


def _row(source: object) -> tuple[str, str, dict]:
    """Bind the normalized row to its original note and graph, retaining the exact snapshot text."""
    if not isinstance(source, dict) or set(source) != _ROW or not all(isinstance(v, str) for v in source.values()):
        raise ValueError("invalid row")
    if not all(_ID.fullmatch(source[k]) for k in ("id", "user_uid", "note_id")):
        raise ValueError("invalid identity")
    if source["compression"] != "zstd" or not _UTC.fullmatch(source["created_at"]):
        raise ValueError("invalid metadata")
    created_at = datetime.fromisoformat(source["created_at"]).astimezone(UTC)
    original = _decode(source["snapshot_compressed"], source["snapshot_hash"])
    note = _object(original)
    graph_id = note.get("graph_uid")
    if not isinstance(graph_id, str) or not _ID.fullmatch(graph_id) or note.get("id") != source["note_id"]:
        raise ValueError("unbound snapshot")
    if note.get("type") != "note" or "parent_id" in note or "deleted_at" in note:
        raise ValueError("expected active root note")
    style, content = note.get("style"), note.get("content")
    if not isinstance(style, dict) or style.get("type") != "text" or not isinstance(content, dict) or not isinstance(content.get("markdown"), str):
        raise ValueError("expected text")
    return (
        graph_id,
        source["note_id"],
        {
            "id": source["id"],
            "userUid": source["user_uid"],
            "createdAt": created_at.isoformat(timespec="microseconds").replace("+00:00", "Z"),
            "snapshotHash": source["snapshot_hash"],
            "snapshotJson": original,
        },
    )


def export_manifest(payload: bytes) -> dict:
    """Validate a bounded export as a unit and return one manifest, or fail without partial output."""
    if len(payload) > MAX_DUMP_BYTES:
        raise ValueError("oversized input")
    dump = _object(payload.decode("utf-8"))
    if set(dump) != {"format", "rows"} or dump["format"] != "dim0.note-revisions-rows.v1":
        raise ValueError("unknown export format")
    rows = dump["rows"]
    if not isinstance(rows, list) or len(rows) != 2:
        raise ValueError("expected two rows")
    graph, note, first = _row(rows[0])
    other_graph, other_note, second = _row(rows[1])
    if (graph, note) != (other_graph, other_note) or first["id"] == second["id"] or first["createdAt"] >= second["createdAt"]:
        raise ValueError("ambiguous revision pair")
    return {"format": "dim0.legacy-note-revisions.v1", "graphId": graph, "noteId": note, "revisions": [first, second]}


def main() -> int:
    """Convert stdin to UTF-8 once; never echo row contents on failure."""
    try:
        manifest = export_manifest(sys.stdin.buffer.read(MAX_DUMP_BYTES + 1))
        output = json.dumps(manifest, ensure_ascii=False, indent=2).encode("utf-8")
    except (OSError, ValueError, RecursionError, zstd.ZstdError):
        print("Invalid legacy note revision export", file=sys.stderr)
        return 1
    sys.stdout.buffer.write(output + b"\n")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
