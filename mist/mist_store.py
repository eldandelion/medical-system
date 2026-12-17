"""SQLite storage for Mist sessions and successful request retries."""

import json
import sqlite3
from contextlib import closing
from dataclasses import dataclass
from pathlib import Path

from mist_runtime import dumps


class WriteConflict(Exception):
    pass


class IdempotencyConflict(Exception):
    pass


@dataclass(frozen=True)
class Session:
    conversation_id: str
    user: str
    revision: int | None
    state: dict
    history: list[dict]


class SessionStore:
    def __init__(self, path: Path):
        path = path.expanduser().resolve()
        path.parent.mkdir(mode=0o700, parents=True, exist_ok=True)
        self.path = path
        with closing(self.connect()) as db, db:
            db.execute("PRAGMA journal_mode = WAL")
            db.executescript("""
                CREATE TABLE IF NOT EXISTS sessions (
                    conversation_id TEXT PRIMARY KEY,
                    user TEXT NOT NULL,
                    revision INTEGER NOT NULL,
                    state TEXT NOT NULL,
                    history TEXT NOT NULL
                );
                CREATE TABLE IF NOT EXISTS completed_requests (
                    user TEXT NOT NULL,
                    request_key TEXT NOT NULL,
                    fingerprint TEXT NOT NULL,
                    response TEXT NOT NULL,
                    PRIMARY KEY (user, request_key)
                );
            """)

    def connect(self):
        return sqlite3.connect(self.path, timeout=5)

    def load(self, conversation_id, user):
        with closing(self.connect()) as db:
            row = db.execute(
                "SELECT revision, state, history FROM sessions WHERE conversation_id = ? AND user = ?",
                (conversation_id, user),
            ).fetchone()
        if row is None:
            return None
        revision, state, history = row
        return Session(conversation_id, user, revision, json.loads(state), json.loads(history))

    @staticmethod
    def _find_request(db, user, request_key, fingerprint):
        row = db.execute(
            "SELECT fingerprint, response FROM completed_requests WHERE user = ? AND request_key = ?",
            (user, request_key),
        ).fetchone()
        if row is None:
            return None
        if row[0] != fingerprint:
            raise IdempotencyConflict
        return json.loads(row[1])

    def replay(self, user, request_key, fingerprint):
        with closing(self.connect()) as db:
            return self._find_request(db, user, request_key, fingerprint)

    def save(self, session, state, history, response, request_key, fingerprint):
        with closing(self.connect()) as db, db:
            db.execute("BEGIN IMMEDIATE")
            if request_key:
                previous = self._find_request(db, session.user, request_key, fingerprint)
                if previous is not None:
                    return previous

            if session.revision is None:
                db.execute(
                    "INSERT INTO sessions (conversation_id, user, revision, state, history) VALUES (?, ?, 1, ?, ?)",
                    (session.conversation_id, session.user, dumps(state), dumps(history)),
                )
            else:
                # Match the state used to generate the reply. The network call runs outside the transaction.
                changed = db.execute(
                    """
                    UPDATE sessions SET revision = revision + 1, state = ?, history = ?
                    WHERE conversation_id = ? AND user = ? AND revision = ?
                    """,
                    (dumps(state), dumps(history), session.conversation_id, session.user, session.revision),
                )
                if changed.rowcount != 1:
                    raise WriteConflict

            if request_key:
                db.execute(
                    "INSERT INTO completed_requests (user, request_key, fingerprint, response) VALUES (?, ?, ?, ?)",
                    (session.user, request_key, fingerprint, dumps(response)),
                )
        return response
