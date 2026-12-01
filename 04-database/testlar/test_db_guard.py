"""
Checks that integratsiya-test.py refuses to run against a non-test database.

The script is executed with HTTP and `subprocess` replaced by fakes, so this
check never reaches port 3000 or any database, even if the guard is broken.

    python3 04-database/testlar/test_db_guard.py
"""
import contextlib, io, os, runpy, subprocess, unittest, urllib.request
from pathlib import Path
from unittest import mock

SCRIPT = str(Path(__file__).with_name("integratsiya-test.py"))


class FirstQuery(Exception):
    """Raised at the first psql call to stop the script there."""


class Rejected:
    """HTTP response that makes the script skip login and move on."""
    status = 401

    def read(self):
        return b"{}"

    def __enter__(self):
        return self

    def __exit__(self, *exc):
        return False


def run_script(pg_db):
    """Runs the script until it exits or issues its first query.

    Returns (exit message or None, HTTP request count, psql commands).
    """
    requests, commands = [], []

    def fake_urlopen(req, *args, **kwargs):
        requests.append(req.full_url)
        return Rejected()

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
    return message, len(requests), commands


def queried_database(commands):
    command = commands[0]
    return command[command.index("-d") + 1]


class DatabaseGuardTest(unittest.TestCase):
    def test_defaults_to_the_test_database(self):
        message, _, commands = run_script(None)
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
                self.assertEqual(requests, 0)
                self.assertEqual(commands, [])
                self.assertIsNotNone(message)
                self.assertIn("PG_DB", message)
                self.assertIn("binokor_test", message)


if __name__ == "__main__":
    unittest.main()
