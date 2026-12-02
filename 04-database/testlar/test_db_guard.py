"""
Checks that integratsiya-test.py refuses to run against a non-test database,
or against a server that is connected to a different database than PG_DB.

The script is executed with HTTP and `subprocess` replaced by fakes, so this
check never reaches port 3000 or any database, even if a guard is broken.

    python3 04-database/testlar/test_db_guard.py
"""
import contextlib, io, json, os, runpy, subprocess, unittest, urllib.error, urllib.request
from pathlib import Path
from unittest import mock

SCRIPT = str(Path(__file__).with_name("integratsiya-test.py"))


class FirstQuery(Exception):
    """Raised at the first psql call to stop the script there."""


HEALTH = "/api/v1/health/database"
SAME = "same"  # the server reports the database named in PG_DB


class Response:
    def __init__(self, status, body):
        self.status = status
        self._body = json.dumps(body).encode()

    def read(self):
        return self._body

    def __enter__(self):
        return self

    def __exit__(self, *exc):
        return False


def run_script(pg_db, server=SAME):
    """Runs the script until it exits or issues its first query.

    `server` is the database the fake server reports, an HTTP status (int) for
    a failing health route, or None when nothing listens on the port.
    Returns (exit message or None, requests as (method, path), psql commands).
    """
    requests, commands = [], []

    def fake_urlopen(req, *args, **kwargs):
        if isinstance(req, str):
            req = urllib.request.Request(req)
        requests.append((req.get_method(), req.full_url.split("3000", 1)[1]))
        if req.full_url.endswith(HEALTH):
            if server is None:
                raise urllib.error.URLError("Connection refused")
            if isinstance(server, int):
                raise urllib.error.HTTPError(req.full_url, server, "x", {}, io.BytesIO(b"{}"))
            name = pg_db if server == SAME else server
            return Response(200, {"data": {"database": name}})
        return Response(401, {})  # login fails, the script moves on to its queries

    def fake_run(command, *args, **kwargs):
        commands.append(command)
        raise FirstQuery

    env = {k: v for k, v in os.environ.items() if k != "PG_DB"}
    if pg_db is not None:
        env["PG_DB"] = pg_db

    message = None
    with mock.patch.dict(os.environ, env, clear=True), \
            mock.patch.object(urllib.request, "urlopen", fake_urlopen), \
            mock.patch.object(subprocess, "run", fake_run), \
            contextlib.redirect_stdout(io.StringIO()):
        try:
            runpy.run_path(SCRIPT, run_name="__main__")
        except FirstQuery:
            pass
        except SystemExit as e:
            message = str(e.code)
    return message, requests, commands


def queried_database(commands):
    command = commands[0]
    return command[command.index("-d") + 1]


class DatabaseGuardTest(unittest.TestCase):
    def test_defaults_to_the_test_database(self):
        message, _, commands = run_script(None, server="binokor_test")
        self.assertIsNone(message)
        self.assertEqual(queried_database(commands), "binokor_test")

    def test_accepts_a_test_database(self):
        for name in ("binokor_test", "binokor_TEST_2", "test-binokor"):
            with self.subTest(name=name):
                message, _, commands = run_script(name)
                self.assertIsNone(message)
                self.assertEqual(queried_database(commands), name)

    def test_refuses_other_names_before_any_request_or_query(self):
        names = (
            "binokor_db",
            "postgres",
            "",
            # psql reads these as connection settings, not as a database name.
            "dbname=binokor_db application_name=test",
            "postgresql:///binokor_db?application_name=test",
        )
        for name in names:
            with self.subTest(name=name):
                message, requests, commands = run_script(name)
                self.assertEqual(requests, [])
                self.assertEqual(commands, [])
                self.assertIsNotNone(message)
                self.assertIn("PG_DB", message)
                self.assertIn("binokor_test", message)

    def test_asks_the_server_for_its_database_before_anything_else(self):
        _, requests, _ = run_script("binokor_test")
        self.assertEqual(requests[0], ("GET", HEALTH))

    def test_refuses_when_the_server_uses_another_database(self):
        message, requests, commands = run_script("binokor_test", server="binokor_db")
        self.assertEqual(requests, [("GET", HEALTH)])
        self.assertEqual(commands, [])
        self.assertIn("binokor_db", message)
        self.assertIn("binokor_test", message)

    def test_refuses_when_the_server_cannot_be_checked(self):
        for server in (None, 404, 500):
            with self.subTest(server=server):
                message, requests, commands = run_script("binokor_test", server=server)
                self.assertEqual(requests, [("GET", HEALTH)])
                self.assertEqual(commands, [])
                self.assertIsNotNone(message)


if __name__ == "__main__":
    unittest.main()
