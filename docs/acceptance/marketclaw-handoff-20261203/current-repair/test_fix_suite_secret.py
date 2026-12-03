"""Offline regression for current-repair/fix-suite-secret.py.

The script's own functions and its real main body are executed, but only
against an in-memory fake Docker engine, a fake terminal and a temporary
directory. Nothing here talks to Docker, the network, /opt/marketclaw, a
database or a real terminal, and every value is synthetic.

    python3 -I docs/acceptance/marketclaw-handoff-20261203/current-repair/test_fix_suite_secret.py

Run the behaviour tests against another copy of the script (for example the
handed-over snapshot from commit 9b866e7) with:

    FIX_SUITE_SECRET_PATH=/tmp/copy/fix-suite-secret.py python3 -I <this file> GateTests FlowTests
"""
import ast
import copy
import getpass
import hashlib
import json
import os
import pathlib
import re
import signal
import subprocess
import sys
import tempfile
import types
import unittest
import base64
import gzip

HERE = pathlib.Path(__file__).resolve().parent
SCRIPT = pathlib.Path(os.environ.get("FIX_SUITE_SECRET_PATH") or HERE / "fix-suite-secret.py").resolve()
SOURCE = SCRIPT.read_bytes()
SIBLING = SCRIPT.parent == HERE

ORIGINAL_ID = "a9a8baf23164afcc6c431cb38a4bcf6b517360ea28e2eaa90677bfc107e05daf"
NEW_ID = "b" * 64
FOREIGN_ID = "e" * 64
OTHER_ID = "c" * 64
NAME = "marketclaw-v145-7dd942a-app-1"
PROJECT = "marketclaw-v145-7dd942a"
NETWORK = "marketclaw_net"
VOLUME = "marketclaw_storage"
OLD_SECRET = "old-" * 6  # synthetic, deliberately low entropy
NEW_SECRET = "new-" * 6  # synthetic, deliberately low entropy
SIGNALS = (signal.SIGHUP, signal.SIGTERM, signal.SIGINT)
# Host paths the script hard-codes. Only these exact literals are redirected
# into the temporary directory; every other line runs unchanged.
HOST_LITERALS = (
    "/opt/marketclaw",
    "/opt/marketclaw/release-runner/production.env",
    "/opt/marketclaw/release-runner/current-active.env",
    "/proc/meminfo",
)


class RootOwned:
    """stat() result that reports root ownership, as on the real host."""

    st_uid = 0
    st_gid = 0

    def __init__(self, real):
        self._real = real

    def __getattr__(self, key):
        return getattr(self._real, key)


class FakePath(pathlib.PosixPath):
    def stat(self, *, follow_symlinks=True):
        return RootOwned(super().stat(follow_symlinks=follow_symlinks))


class FakeOS:
    def __init__(self, world):
        self.world = world

    def __getattr__(self, key):
        return getattr(os, key)

    def fsync(self, fd):
        if self.world.on_fsync:
            self.world.on_fsync()
        return os.fsync(fd)

    def geteuid(self):
        return 0

    def umask(self, mask):
        return 0o022

    def statvfs(self, target):
        return types.SimpleNamespace(f_bavail=10 ** 7, f_frsize=4096, f_favail=10 ** 6)

    def isatty(self, fd):
        return True

    def fchown(self, fd, uid, gid):
        return None


class Redirect(ast.NodeTransformer):
    def __init__(self, mapping):
        self.mapping = mapping
        self.seen = set()

    def visit_Constant(self, node):
        if isinstance(node.value, str) and node.value in self.mapping:
            self.seen.add(node.value)
            return ast.copy_location(ast.Constant(self.mapping[node.value]), node)
        return node


class World:
    """Temporary host layout plus an in-memory Docker engine."""

    def __init__(self, tmp, *, info_oom=False, info_cgroup="2", engine=None, started=None, secret=NEW_SECRET,
                 tty="NEW_OAUTH_PASS\n", validation=None, new_start="healthy"):
        self.root = pathlib.Path(os.path.realpath(tmp)) / "opt-marketclaw"
        self.out = self.root / "release-runner" / "secret-fix.TEST00"
        self.sources = [self.root / "shared" / "1.4.40-5e210618" / "runtime.env",
                        self.root / "candidate-shared" / "1.4.40-5e210618" / "runtime.env"]
        active, candidate = self.root / "releases" / "active", self.root / "releases" / "candidate"
        for directory in (self.out, active, candidate, self.sources[0].parent, self.sources[1].parent):
            directory.mkdir(parents=True)
        os.chmod(self.out, 0o700)
        runner = self.root / "release-runner"
        (runner / "production.env").write_text("".join(f"{k}={v}\n" for k, v in {
            "MC_ACTIVE_APP": NAME, "MC_STORAGE_VOLUME": VOLUME, "MC_ACTIVE_PORT": "3254",
            "MC_ACTIVE_ENV": runner / "active.env", "MC_CANDIDATE_ENV": runner / "candidate.env",
            "MC_ACTIVE_ROOT": active, "MC_CANDIDATE_ROOT": candidate}.items()))
        (runner / "active.env").write_text(f"MARKETCLAW_ENV_FILE={self.sources[0]}\n")
        (runner / "candidate.env").write_text(f"MARKETCLAW_ENV_FILE={self.sources[1]}\n")
        (runner / "current-active.env").write_text(f"MARKETCLAW_ENV_FILE={self.sources[0]}\n")
        for directory in (active, candidate):
            (directory / "compose.yml").write_text("services: {}\n")
            (directory / "compose.network.yml").write_text("networks: {}\n")
        (self.root / "meminfo").write_text("MemTotal: 8000000 kB\nMemAvailable:    2048000 kB\n")
        for source in self.sources:
            source.write_text("# synthetic\nWECOM_SUITE_ID=synthetic-suite-id\n"
                              f"WECOM_SUITE_SECRET={OLD_SECRET}\nDATABASE_URL=postgresql://synthetic.invalid/db\n")
            os.chmod(source, 0o600)
        self.before = {p: p.read_bytes() for p in self.sources}

        self.secret, self.tty, self.new_start = secret, tty, new_start
        self.validation = validation or {"http": 200, "errcodePresent": False, "errcode": None, "expiresIn": 7200,
                                         "tokenObtained": True, "ticketAgeSeconds": 60}
        self.info = {"DockerRootDir": str(self.root / "docker-root")}
        if info_oom != "missing":
            self.info["OomKillDisable"] = info_oom
        if info_cgroup != "missing":
            self.info["CgroupVersion"] = info_cgroup
        self.engine = engine or self.moby
        self.started, self.seen = started, []
        self.explicit = {"MARKETCLAW_PRISMA_CONNECTION_LIMIT": "2"}
        self.image_env = ["PATH=/usr/local/bin:/usr/bin", "NODE_ENV=production"]
        self.calls, self.deleted, self.commands, self.output = [], [], [], []
        self.fault = self.on_print = self.on_fsync = self.reply_id = None
        self.secret_prompts = self.sleeps = 0
        self.exit = None
        self.ns = None

    # ---- data the script inspects -------------------------------------
    def original(self, image, sha, oom_old=False):
        live = dict(x.split("=", 1) for x in self.image_env)
        live.update(self.explicit)
        live.update(self.envfile(self.sources[0]))
        root = self.root / "releases" / "active"
        host = {"AutoRemove": False, "ContainerIDFile": "", "Links": None, "Privileged": False,
                "NetworkMode": NETWORK, "RestartPolicy": {"Name": "unless-stopped", "MaximumRetryCount": 0},
                "Memory": 0, "PidsLimit": None, "ReadonlyRootfs": True}
        if oom_old != "missing":
            host["OomKillDisable"] = oom_old
        return {
            "Id": ORIGINAL_ID, "Name": "/" + NAME, "Image": image,
            "Config": {"Image": "registry.invalid/marketclaw:v1.4.40", "Env": [f"{k}={v}" for k, v in live.items()],
                       "Cmd": ["node", "server.js"], "User": "node", "Tty": False,
                       "Labels": {"org.opencontainers.image.revision": sha,
                                  "org.opencontainers.image.version": "v1.4.40",
                                  "com.docker.compose.project": PROJECT, "com.docker.compose.service": "app",
                                  "com.docker.compose.project.config_files":
                                      f"{root / 'compose.yml'},{root / 'compose.network.yml'}"}},
            "HostConfig": host,
            "Mounts": [{"Type": "volume", "Name": VOLUME, "Source": f"/var/lib/docker/volumes/{VOLUME}/_data",
                        "Destination": "/opt/marketclaw/storage", "RW": True, "Propagation": ""}],
            "NetworkSettings": {"Networks": {NETWORK: {"NetworkID": "d" * 64, "Aliases": ["app"], "IPAMConfig": None,
                                                       "Links": None, "DriverOpts": None}}},
            "State": {"Status": "running", "Running": True, "Health": {"Status": "healthy"}},
        }

    def moby(self, host):
        # Moby drops the field to null when the host cannot disable the OOM killer.
        if host.get("OomKillDisable") is not None and self.info.get("OomKillDisable") is not True:
            host["OomKillDisable"] = None
        return host

    @staticmethod
    def envfile(source):
        rows = [line.split("=", 1) for line in source.read_text().splitlines() if "=" in line and not line.startswith("#")]
        return {k: v for k, v in rows}

    # ---- fake Docker engine -------------------------------------------
    def by_ref(self, ref):
        for container in self.containers.values():
            if ref in (container["Id"], container["Name"].lstrip("/")):
                return container
        return None

    def docker(self, method, url, body):
        self.calls.append((method, url))
        if self.fault:
            self.fault(method, url)
        match = re.match(r"^/v\d+\.\d+(/.*)$", url)
        target, _, query = (match.group(1) if match else url).partition("?")
        parts = target.strip("/").split("/")
        if (method, target) == ("GET", "/version"):
            return 200, {"ApiVersion": "1.47"}
        if (method, target) == ("GET", "/info"):
            return 200, copy.deepcopy(self.info)
        if method == "GET" and parts[0] == "images":
            return 200, copy.deepcopy(self.image)
        if method == "GET" and parts[0] == "volumes":
            return 200, {"Name": VOLUME, "Mountpoint": f"/var/lib/docker/volumes/{VOLUME}/_data"}
        if method == "GET" and parts[0] == "networks":
            return 200, {"Id": "d" * 64, "Name": parts[1], "Labels": {}}
        if (method, target) == ("GET", "/containers/json"):
            return 200, [{"Id": c["Id"], "State": c["State"]["Status"]} for c in self.containers.values()]
        if (method, target) == ("POST", "/containers/create"):
            name = query.split("name=", 1)[1]
            if self.by_ref(name):
                return 409, None
            spec = json.loads(body)
            self.containers[NEW_ID] = {
                "Id": NEW_ID, "Name": "/" + name, "Image": spec["Image"],
                "Config": {k: v for k, v in spec.items() if k not in ("HostConfig", "NetworkingConfig")},
                "HostConfig": self.engine(copy.deepcopy(spec["HostConfig"])),
                "Mounts": copy.deepcopy(self.containers[ORIGINAL_ID]["Mounts"]),
                "NetworkSettings": {"Networks": {k: {"NetworkID": "d" * 64, "Aliases": v.get("Aliases"),
                                                     "IPAMConfig": None, "Links": None, "DriverOpts": None}
                                                 for k, v in spec["NetworkingConfig"]["EndpointsConfig"].items()}},
                "State": {"Status": "created", "Running": False},
            }
            return 201, {"Id": self.reply_id or NEW_ID}
        container = self.by_ref(parts[1]) if parts[0] == "containers" and len(parts) > 1 else None
        if container is None:
            return 404, None
        if method == "GET" and parts[2:] == ["json"]:
            if container["Id"] == NEW_ID:
                # what the script was shown, in which phase, and whether the original was still running then
                self.seen.append((self.ns.get("phase"), container["State"]["Status"],
                                  container["HostConfig"].get("OomKillDisable", "missing"),
                                  self.containers[ORIGINAL_ID]["State"]["Running"]))
            return 200, copy.deepcopy(container)
        if method == "DELETE":
            if container["State"]["Running"]:
                return 409, None
            self.deleted.append(container["Id"])
            del self.containers[container["Id"]]
            return 204, None
        if method == "POST" and parts[2] == "stop":
            container["State"].update(Status="exited", Running=False)
            return 204, None
        if method == "POST" and parts[2] == "rename":
            name = query.split("name=", 1)[1]
            if self.by_ref(name):
                return 409, None
            container["Name"] = "/" + name
            return 204, None
        if method == "POST" and parts[2] == "start":
            if container["Id"] == NEW_ID and self.new_start == "crash":
                container["State"].update(Status="exited", Running=False, Health={"Status": "unhealthy"})
            else:
                if container["Id"] == NEW_ID and self.started:
                    container["HostConfig"] = self.started(container["HostConfig"])
                container["State"].update(Status="running", Running=True, Health={"Status": "healthy"})
            return 204, None
        raise AssertionError(f"unexpected Docker request {method} {url}")

    def connection(self):
        world = self

        class Connection:
            def __init__(self, host, timeout=60):
                self.reply = None

            def request(self, method, url, body=None, headers=None):
                self.reply = world.docker(method, url, body)

            def getresponse(self):
                status, payload = self.reply
                return types.SimpleNamespace(status=status, read=lambda: b"" if payload is None else json.dumps(payload).encode())

            def close(self):
                return None

        return Connection

    # ---- fake compose, validation, health endpoint and terminal --------
    def run(self, args, **options):
        self.commands.append([str(a) for a in args])
        assert not any(NEW_SECRET in str(a) for a in args), "secret must never be passed as an argument"
        if "compose" in args:
            source = pathlib.Path(self.envfile(pathlib.Path(args[args.index("--env-file") + 1]))["MARKETCLAW_ENV_FILE"])
            if "--no-env-resolution" in args:
                model = {"services": {"app": {"environment": dict(self.explicit), "env_file": [str(source)]}}}
            else:
                model = {"name": PROJECT, "networks": {"default": {"name": NETWORK, "external": True}},
                         "services": {"app": {"environment": {**self.explicit, **self.envfile(source)},
                                              "networks": {"default": None}}}}
            return types.SimpleNamespace(returncode=0, stdout=json.dumps(model).encode(), stderr=b"")
        if "exec" in args:
            assert options["input"] == self.secret.encode()
            return types.SimpleNamespace(returncode=0, stdout=json.dumps(self.validation).encode(), stderr=b"")
        raise AssertionError(f"unexpected command {args}")

    def healthy(self):
        app = self.by_ref(NAME)
        return bool(app and app["State"]["Running"] and app["State"].get("Health", {}).get("Status") == "healthy")

    def opener(self, *handlers):
        world = self

        class Reply:
            status = 200

            def __enter__(self):
                if not world.healthy():
                    raise OSError("connection refused")
                return self

            def __exit__(self, *failure):
                return False

            def read(self):
                return b'{"status":"ok"}'

        return types.SimpleNamespace(open=lambda request, timeout=None: Reply())

    def open(self, target, *args, **options):
        if str(target) != "/dev/tty":
            return open(target, *args, **options)
        world = self

        class Terminal:
            def __enter__(self):
                return self

            def __exit__(self, *failure):
                return False

            def fileno(self):
                return -1

            def write(self, text):
                return len(text)

            def flush(self):
                return None

            def readline(self):
                return world.tty() if callable(world.tty) else world.tty

        return Terminal()

    def read_secret(self, prompt, stream=None):
        self.secret_prompts += 1
        if isinstance(self.secret, BaseException):
            raise self.secret
        return self.secret

    def print(self, *values, **options):
        text = " ".join(str(v) for v in values)
        self.output.append(text)
        if self.on_print:
            self.on_print(text)

    def sleep(self, seconds):
        self.sleeps += 1

    # ---- loading and running the real script --------------------------
    def load(self, oom_old=False):
        tree = ast.parse(SOURCE, filename=str(SCRIPT))
        mapping = dict(zip(HOST_LITERALS, (str(self.root), str(self.root / "release-runner" / "production.env"),
                                           str(self.root / "release-runner" / "current-active.env"),
                                           str(self.root / "meminfo"))))
        redirect = Redirect(mapping)
        tree = ast.fix_missing_locations(redirect.visit(tree))
        assert redirect.seen == set(HOST_LITERALS), "host path literals changed; review the harness"
        assert isinstance(tree.body[-1], ast.Try), "the main body must stay one top-level try statement"
        imports = [n for n in tree.body if isinstance(n, ast.Import)]
        definitions = [n for n in tree.body[:-1] if not isinstance(n, ast.Import)]
        compiled = lambda nodes: compile(ast.Module(body=nodes, type_ignores=[]), str(SCRIPT), "exec")
        ns = {"__name__": "fix_suite_secret_under_test", "__file__": str(self.out / "fix-suite-secret.py")}
        exec(compiled(imports), ns)
        ns.update(
            os=FakeOS(self), pathlib=types.SimpleNamespace(Path=FakePath), open=self.open, print=self.print,
            socket=types.SimpleNamespace(gethostname=lambda: "ecs-197424"),
            subprocess=types.SimpleNamespace(run=self.run, CalledProcessError=subprocess.CalledProcessError),
            time=types.SimpleNamespace(sleep=self.sleep),
            getpass=types.SimpleNamespace(getpass=self.read_secret, GetPassWarning=getpass.GetPassWarning),
            urllib=types.SimpleNamespace(request=types.SimpleNamespace(
                Request=lambda url, headers=None: url, ProxyHandler=lambda proxies: None, build_opener=self.opener)),
        )
        exec(compiled(definitions), ns)
        ns["LocalDocker"] = self.connection()
        self.image = {"Id": ns["IMAGE"], "Config": {"Labels": {"org.opencontainers.image.revision": ns["SHA"]},
                                                    "Env": list(self.image_env)}}
        self.containers = {ORIGINAL_ID: self.original(ns["IMAGE"], ns["SHA"], oom_old),
                           OTHER_ID: {"Id": OTHER_ID, "Name": "/unrelated-service", "State": {"Status": "running", "Running": True}}}
        self.ns, self.main = ns, compiled([tree.body[-1]])
        return ns

    def run_main(self):
        handlers = {s: signal.getsignal(s) for s in SIGNALS}

        def unprotected(number, frame):
            # The real process would simply die here; fail loudly instead of killing the test run.
            raise AssertionError("signal arrived while the script had no handler installed")

        try:
            for number in (signal.SIGHUP, signal.SIGTERM):
                signal.signal(number, unprotected)
            exec(self.main, self.ns)
            self.exit = 0
        except SystemExit as stop:
            self.exit = stop.code
        except BaseException as failure:  # a failure the script itself did not handle
            self.exit = "UNHANDLED:" + type(failure).__name__
        finally:
            for number, handler in handlers.items():
                signal.signal(number, handler)
            lock = self.ns.get("lock")
            if lock:
                lock.close()
        return self

    # ---- observations -------------------------------------------------
    def text(self):
        return "\n".join(self.output)

    def requests(self, method, fragment):
        return [url for verb, url in self.calls if verb == method and fragment in url]

    def leftovers(self):
        return [p for p in self.root.rglob("*.tmp")]


class Base(unittest.TestCase):
    def world(self, **options):
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        oom_old = options.pop("oom_old", False)
        world = World(tmp.name, **options)
        world.load(oom_old)
        return world

    def assertRolledBack(self, world):
        original = world.containers[ORIGINAL_ID]
        self.assertEqual(world.exit, 1)
        self.assertIn("ROLLBACK=PASS; OAUTH_REMAINS_UNFIXED", world.text())
        self.assertEqual((original["Name"], original["State"]["Running"]), ("/" + NAME, True))
        self.assertNotIn(NEW_ID, world.containers, "the replacement must be gone after rollback")
        self.assertEqual({p: p.read_bytes() for p in world.sources}, world.before, "configuration must be restored byte for byte")
        self.assertEqual(world.leftovers(), [])
        self.assertNotIn(ORIGINAL_ID, world.deleted)
        self.assertTrue(world.healthy())

    def assertNoSecretInOutput(self, world):
        self.assertNotIn(NEW_SECRET, world.text())
        self.assertNotIn(OLD_SECRET, world.text())
        for name in ("sources.json", "complete.json"):
            if (world.out / name).exists():
                self.assertNotIn(NEW_SECRET.encode(), (world.out / name).read_bytes())


# old value, new value, what /info reports, extra edit, expected result
MISSING = "missing"
CREATED = {"Status": "created", "Running": False}
GATE_CASES = [
    ("explicit_false_to_explicit_null_when_unsupported_is_accepted", False, None, False, None, True),
    ("identical_false_needs_no_exception", False, False, False, None, True),
    ("identical_null_needs_no_exception", None, None, False, None, True),
    ("new_key_missing_is_rejected", False, MISSING, False, None, False),
    ("host_reports_support_is_rejected", False, None, True, None, False),
    ("host_capability_missing_is_rejected", False, None, MISSING, None, False),
    ("host_capability_null_is_rejected", False, None, None, None, False),
    ("host_capability_integer_zero_is_rejected", False, None, 0, None, False),
    ("new_true_is_rejected", False, True, False, None, False),
    ("true_on_both_sides_is_rejected", True, True, True, None, False),
    ("old_true_new_null_is_rejected", True, None, False, None, False),
    ("explicit_null_to_explicit_false_when_unsupported_is_accepted", None, False, False, None, True),
    ("old_key_missing_new_null_is_rejected", MISSING, None, False, None, False),
    ("new_integer_zero_is_rejected", False, 0, False, None, False),
    ("old_integer_zero_is_rejected", 0, None, False, None, False),
    ("new_string_false_is_rejected", False, "false", False, None, False),
    ("other_host_field_changed_is_rejected", False, None, False, ("HostConfig", "Memory", 1), False),
    ("other_host_field_bool_as_int_is_rejected", False, False, False, ("HostConfig", "Privileged", 0), False),
    ("config_field_bool_as_int_is_rejected", False, False, False, ("Config", "Tty", 0), False),
    ("mount_flag_bool_as_int_is_rejected", False, False, False, ("Mounts", "RW", 1), False),
    ("key_missing_on_both_sides_is_rejected", MISSING, MISSING, False, None, False),
    ("null_to_false_host_reports_support_is_rejected", None, False, True, None, False),
    ("null_to_false_host_capability_missing_is_rejected", None, False, MISSING, None, False),
    ("null_to_false_host_capability_null_is_rejected", None, False, None, None, False),
    ("null_to_false_host_capability_integer_zero_is_rejected", None, False, 0, None, False),
    ("null_to_false_host_capability_string_false_is_rejected", None, False, "false", None, False),
    ("old_null_new_key_missing_is_rejected", None, MISSING, False, None, False),
    ("old_null_new_true_is_rejected", None, True, False, None, False),
    ("old_null_new_integer_zero_is_rejected", None, 0, False, None, False),
    ("old_null_new_string_false_is_rejected", None, "false", False, None, False),
    ("old_key_missing_new_false_is_rejected", MISSING, False, False, None, False),
    ("null_to_false_other_host_field_changed_is_rejected", None, False, False, ("HostConfig", "Memory", 1), False),
    ("null_to_false_other_host_field_bool_as_int_is_rejected", None, False, False, ("HostConfig", "Privileged", 0), False),
    ("null_to_false_config_field_bool_as_int_is_rejected", None, False, False, ("Config", "Tty", 0), False),
    ("null_to_false_mount_flag_bool_as_int_is_rejected", None, False, False, ("Mounts", "RW", 1), False),
    # the new direction additionally needs /info CgroupVersion to be exactly the string "2"
    ("null_to_false_cgroup_version_missing_is_rejected", None, False, False, None, False, MISSING),
    ("null_to_false_cgroup_version_integer_two_is_rejected", None, False, False, None, False, 2),
    ("null_to_false_cgroup_version_one_is_rejected", None, False, False, None, False, "1"),
    ("null_to_false_cgroup_version_null_is_rejected", None, False, False, None, False, None),
    ("null_to_false_cgroup_version_true_is_rejected", None, False, False, None, False, True),
    ("null_to_false_cgroup_version_padded_two_is_rejected", None, False, False, None, False, "2 "),
    ("null_to_false_cgroup_version_v2_is_rejected", None, False, False, None, False, "v2"),
    ("null_to_false_cgroup_version_list_is_rejected", None, False, False, None, False, ["2"]),
    ("null_to_false_cgroup_two_but_host_reports_support_is_rejected", None, False, True, None, False, "2"),
    # the earlier direction keeps its original condition and does not look at the cgroup version
    ("false_to_null_cgroup_version_missing_is_still_accepted", False, None, False, None, True, MISSING),
    ("false_to_null_cgroup_version_one_is_still_accepted", False, None, False, None, True, "1"),
    ("false_to_null_cgroup_version_integer_two_is_still_accepted", False, None, False, None, True, 2),
    ("identical_null_cgroup_version_missing_needs_no_exception", None, None, False, None, True, MISSING),
    ("identical_false_cgroup_version_one_needs_no_exception", False, False, False, None, True, "1"),
    # the new direction is only valid for a freshly created candidate that has not been started
    ("null_to_false_running_check_is_rejected", None, False, False, None, False, "2", CREATED, True),
    ("null_to_false_state_missing_is_rejected", None, False, False, None, False, "2", MISSING),
    ("null_to_false_state_null_is_rejected", None, False, False, None, False, "2", None),
    ("null_to_false_state_empty_is_rejected", None, False, False, None, False, "2", {}),
    ("null_to_false_state_running_is_rejected", None, False, False, None, False, "2", {"Status": "running", "Running": True}),
    ("null_to_false_state_running_in_running_check_is_rejected", None, False, False, None, False, "2", {"Status": "running", "Running": True}, True),
    ("null_to_false_status_created_but_running_true_is_rejected", None, False, False, None, False, "2", {"Status": "created", "Running": True}),
    ("null_to_false_status_running_but_running_false_is_rejected", None, False, False, None, False, "2", {"Status": "running", "Running": False}),
    ("null_to_false_status_exited_is_rejected", None, False, False, None, False, "2", {"Status": "exited", "Running": False}),
    ("null_to_false_running_flag_integer_zero_is_rejected", None, False, False, None, False, "2", {"Status": "created", "Running": 0}),
    ("null_to_false_running_flag_missing_is_rejected", None, False, False, None, False, "2", {"Status": "created"}),
    ("null_to_false_status_missing_is_rejected", None, False, False, None, False, "2", {"Running": False}),
    # the earlier direction never looked at the container state and still does not
    ("false_to_null_running_state_in_running_check_is_still_accepted", False, None, False, None, True, "2", {"Status": "running", "Running": True}, True),
    ("false_to_null_state_missing_is_still_accepted", False, None, False, None, True, "2", MISSING),
    ("identical_null_running_state_needs_no_exception", None, None, False, None, True, "2", {"Status": "running", "Running": True}, True),
    ("identical_false_running_state_needs_no_exception", False, False, False, None, True, "2", {"Status": "running", "Running": True}, True),
]


def STORES_FALSE(host):
    """Engine behaviour recorded on a real local Docker engine: null and false requests both come back as explicit false."""
    return {**host, "OomKillDisable": False if host.get("OomKillDisable") in (None, False) else host["OomKillDisable"]}


class GateTests(Base):
    """Calls the script's real verified() with synthetic inspect documents."""

    def check(self, old, new, info, edit, accepted, cgroup="2", state=CREATED, running=False):
        world = self.world(oom_old=old, info_oom=info, info_cgroup=cgroup)
        ns, original = world.ns, world.containers[ORIGINAL_ID]
        created = copy.deepcopy(original)
        created["Id"] = NEW_ID
        if new == MISSING:
            created["HostConfig"].pop("OomKillDisable", None)
        else:
            created["HostConfig"]["OomKillDisable"] = new
        if state == MISSING:
            del created["State"]
        else:
            created["State"] = copy.deepcopy(state)
        if edit:
            section, key, value = edit
            (created["Mounts"][0] if section == "Mounts" else created[section])[key] = value
        ns.update(original=original, hc=original["HostConfig"], nets=original["NetworkSettings"]["Networks"],
                  expected=ns["env"](original), oldconf=copy.deepcopy(original["Config"]))
        untouched = copy.deepcopy(created)
        if accepted:
            ns["verified"](created, running)
        else:
            with self.assertRaises(RuntimeError):
                ns["verified"](created, running)
        self.assertEqual(created, untouched, "the inspected document must not be modified")
        queries = len(world.requests("GET", "/info"))
        self.assertLessEqual(queries, 1)
        if accepted:
            differs = (old, new) in ((False, None), (None, False))
            self.assertEqual(queries, 1 if differs else 0)
            token = {(False, None): "UNSUPPORTED_DISABLE_NULL_EQUALS_FALSE", (None, False): "UNSET_NULL_STORED_AS_FALSE"}.get((old, new))
            self.assertEqual([line for line in world.output if "OOM_GUARD" in line],
                             [f"OOM_GUARD=ENABLED; {token}"] if differs else [])


for _number, (_title, *_case) in enumerate(GATE_CASES, 1):
    setattr(GateTests, f"test_{_number:02d}_{_title}", lambda self, case=tuple(_case): self.check(*case))


class FlowTests(Base):
    """Runs the script's real main body end to end against the fake engine."""

    def test_success_keeps_the_stopped_original_container(self):
        world = self.world().run_main()
        self.assertEqual(world.exit, 0, world.text())
        original, replacement = world.containers.get(ORIGINAL_ID), world.containers[NEW_ID]
        self.assertIsNotNone(original, "the original container must survive a successful run")
        self.assertEqual(world.deleted, [])
        self.assertEqual(world.requests("DELETE", "/containers/"), [])
        self.assertFalse(original["State"]["Running"])
        self.assertEqual(original["Name"], f"/{NAME}-rollback-{world.out.name}")
        self.assertEqual((replacement["Name"], replacement["State"]["Running"]), ("/" + NAME, True))
        self.assertIn(f"WECOM_SUITE_SECRET={NEW_SECRET}", replacement["Config"]["Env"])
        for source in world.sources:
            self.assertEqual(source.read_bytes(), world.before[source].replace(OLD_SECRET.encode(), NEW_SECRET.encode()))
        self.assertIn("OLD_CONTAINER_RETAINED=true", world.output[-3])
        self.assertIn(original["Name"].lstrip("/"), world.output[-3])
        self.assertIn("DO_NOT_RUN_COMPOSE", world.output[-3])
        self.assertNotIn("OLD_CONTAINER_REMOVED", world.text())
        self.assertIn("OOM_GUARD=ENABLED", world.text())
        self.assertTrue((world.out / "complete.json").exists())
        self.assertEqual(world.leftovers(), [])
        self.assertNoSecretInOutput(world)

    def test_original_null_still_false_after_start_rolls_back(self):
        # Allowed by the previous candidate; the recorded engine only reports false before start, so this must roll back.
        world = self.world(oom_old=None, engine=STORES_FALSE).run_main()
        self.assertIn("FIX_STOPPED_PHASE=VERIFY_APP", world.text())
        self.assertIn(("VERIFY_CREATED_APP", "created", False, True), world.seen)
        self.assertIn(("VERIFY_APP", "running", False, False), world.seen)
        self.assertRolledBack(world)
        self.assertIsNone(world.containers[ORIGINAL_ID]["HostConfig"]["OomKillDisable"])
        self.assertEqual(world.deleted, [NEW_ID])
        self.assertEqual(world.secret_prompts, 1)
        self.assertFalse((world.out / "complete.json").exists())
        self.assertNoSecretInOutput(world)

    def test_candidate_already_running_at_the_created_check_never_stops_the_original(self):
        world = self.world(oom_old=None, engine=STORES_FALSE)
        real = world.docker

        def docker(method, url, body):
            status, payload = real(method, url, body)
            if method == "GET" and url.endswith(f"/containers/{NEW_ID}/json") and world.ns.get("phase") == "VERIFY_CREATED_APP":
                payload["State"] = {"Status": "running", "Running": True}
            return status, payload

        world.docker = docker
        world.run_main()
        self.assertIn("FIX_STOPPED_PHASE=VERIFY_CREATED_APP", world.text())
        self.assertNotIn("OOM_GUARD", world.text())
        # the candidate is reported as running in this scenario, so cleanup may stop the candidate; the original is never touched
        self.assertEqual(world.requests("POST", f"{ORIGINAL_ID}/"), [])
        self.assertEqual(world.requests("POST", "/rename"), [])
        self.assertEqual(world.containers[ORIGINAL_ID]["State"]["Running"], True)
        self.assertEqual({p: p.read_bytes() for p in world.sources}, world.before)
        self.assertFalse((world.out / "complete.json").exists())

    def test_candidate_state_missing_at_the_created_check_never_stops_the_original(self):
        world = self.world(oom_old=None, engine=STORES_FALSE)
        real = world.docker

        def docker(method, url, body):
            status, payload = real(method, url, body)
            if method == "GET" and url.endswith(f"/containers/{NEW_ID}/json") and world.ns.get("phase") == "VERIFY_CREATED_APP":
                del payload["State"]
            return status, payload

        world.docker = docker
        world.run_main()
        self.assertIn("FIX_STOPPED_PHASE=VERIFY_CREATED_APP", world.text())
        self.assertNotIn("OOM_GUARD", world.text())
        self.assertEqual(world.requests("POST", "/stop") + world.requests("POST", "/rename"), [])
        self.assertEqual(world.containers[ORIGINAL_ID]["State"]["Running"], True)
        self.assertEqual({p: p.read_bytes() for p in world.sources}, world.before)

    # Lifecycle recorded on a non-production Docker 29.7.2 engine (cgroup v2, capability false):
    # the created container reports explicit false, the started container reports explicit null.
    LIFECYCLE = dict(oom_old=None, engine=STORES_FALSE, started=lambda host: {**host, "OomKillDisable": None})

    def test_observed_lifecycle_null_created_false_started_null_succeeds(self):
        world = self.world(**self.LIFECYCLE).run_main()
        self.assertEqual(world.exit, 0, world.text())
        created = [row for row in world.seen if row[0] == "VERIFY_CREATED_APP"]
        self.assertEqual(created, [("VERIFY_CREATED_APP", "created", False, True)],
                         "the created candidate reports false while the original is still running")
        running = [row for row in world.seen if row[1] == "running"]
        self.assertTrue(running)
        self.assertEqual({row[2:] for row in running}, {(None, False)}, "after start the candidate reports null and the original is stopped")
        self.assertIn("VERIFY_APP", [row[0] for row in running], "health verification after start was reached")
        self.assertIn("OWNER_OAUTH_ACCEPTANCE", [row[0] for row in running], "the final check after the login confirmation was reached")
        self.assertEqual(world.ns["phase"], "COMPLETE")
        # the original is only stopped after the created candidate was verified
        check = world.calls.index(("GET", "/v1.47/info"), world.calls.index(("POST", [u for u in world.requests("POST", "/containers/create")][0])))
        self.assertLess(check, world.calls.index(("POST", f"/v1.47/containers/{ORIGINAL_ID}/stop?t=20")))
        self.assertEqual([line for line in world.output if "OOM_GUARD" in line], ["OOM_GUARD=ENABLED; UNSET_NULL_STORED_AS_FALSE"],
                         "the exception is used once, for the created state only")
        original, replacement = world.containers[ORIGINAL_ID], world.containers[NEW_ID]
        self.assertIsNone(original["HostConfig"]["OomKillDisable"], "the original container is never rewritten")
        self.assertIsNone(replacement["HostConfig"]["OomKillDisable"])
        self.assertEqual((original["Name"], original["State"]["Running"]), (f"/{NAME}-rollback-{world.out.name}", False))
        self.assertEqual((replacement["Name"], replacement["State"]["Running"]), ("/" + NAME, True))
        self.assertEqual(world.deleted, [])
        self.assertEqual(world.requests("DELETE", "/containers/"), [])
        self.assertIn("OLD_CONTAINER_RETAINED=true", world.text())
        self.assertTrue((world.out / "complete.json").exists())
        self.assertTrue(world.healthy())
        self.assertNoSecretInOutput(world)

    def test_observed_lifecycle_then_login_declined_rolls_back(self):
        world = self.world(**self.LIFECYCLE, tty="\n").run_main()
        self.assertIn("FIX_STOPPED_PHASE=OWNER_OAUTH_ACCEPTANCE", world.text())
        self.assertIn(("VERIFY_APP", "running", None, False), world.seen)
        self.assertFalse((world.out / "complete.json").exists())
        self.assertRolledBack(world)
        self.assertIsNone(world.containers[ORIGINAL_ID]["HostConfig"]["OomKillDisable"])
        self.assertEqual(world.deleted, [NEW_ID])
        self.assertNoSecretInOutput(world)

    def test_created_false_but_started_true_rolls_back_after_the_swap(self):
        world = self.world(oom_old=None, engine=STORES_FALSE, started=lambda host: {**host, "OomKillDisable": True}).run_main()
        self.assertIn("FIX_STOPPED_PHASE=VERIFY_APP", world.text())
        self.assertRolledBack(world)
        self.assertEqual(world.deleted, [NEW_ID])

    def test_original_null_stored_back_as_null_succeeds_without_exception(self):
        world = self.world(oom_old=None).run_main()
        self.assertEqual(world.exit, 0, world.text())
        self.assertIsNone(world.containers[NEW_ID]["HostConfig"]["OomKillDisable"])
        self.assertNotIn("OOM_GUARD", world.text())
        self.assertEqual(world.requests("GET", "/info")[1:], [], "no capability query beyond the preflight one, if any")

    def test_observed_lifecycle_drifting_back_to_false_at_the_final_check_rolls_back(self):
        world = self.world(**self.LIFECYCLE)

        def confirm_then_drift():
            self.assertFalse((world.out / "complete.json").exists())
            world.containers[NEW_ID]["HostConfig"]["OomKillDisable"] = False
            return "NEW_OAUTH_PASS\n"

        world.tty = confirm_then_drift
        world.run_main()
        self.assertIn("FIX_STOPPED_PHASE=OWNER_OAUTH_ACCEPTANCE", world.text())
        self.assertIn(("OWNER_OAUTH_ACCEPTANCE", "running", False, False), world.seen)
        self.assertFalse((world.out / "complete.json").exists(), "no completion record without a passing final check")
        self.assertRolledBack(world)
        self.assertEqual(world.deleted, [NEW_ID])
        self.assertNoSecretInOutput(world)

    def test_completion_record_is_written_only_after_the_typed_confirmation(self):
        world = self.world(**self.LIFECYCLE)
        present = []

        def confirm():
            present.append((world.out / "complete.json").exists())
            return "NEW_OAUTH_PASS\n"

        world.tty = confirm
        world.run_main()
        self.assertEqual(world.exit, 0, world.text())
        self.assertEqual(present, [False], "asked exactly once, and nothing was recorded before the answer")
        self.assertTrue((world.out / "complete.json").exists())
        for answer in ("\n", "new_oauth_pass\n", "yes\n", ""):
            with self.subTest(answer=answer):
                declined = self.world(**self.LIFECYCLE, tty=answer).run_main()
                self.assertFalse((declined.out / "complete.json").exists())
                self.assertRolledBack(declined)

    def test_original_null_stored_as_false_on_a_supporting_host_never_stops_the_original(self):
        world = self.world(oom_old=None, info_oom=True, engine=STORES_FALSE).run_main()
        self.assertIn("FIX_STOPPED_PHASE=VERIFY_CREATED_APP", world.text())
        self.assertEqual(world.requests("POST", "/stop") + world.requests("POST", "/rename"), [])
        self.assertRolledBack(world)

    def test_original_null_with_host_capability_missing_never_stops_the_original(self):
        world = self.world(oom_old=None, info_oom=MISSING, engine=STORES_FALSE).run_main()
        self.assertIn("FIX_STOPPED_PHASE=VERIFY_CREATED_APP", world.text())
        self.assertEqual(world.requests("POST", "/stop") + world.requests("POST", "/rename"), [])
        self.assertRolledBack(world)

    def test_original_null_stored_as_false_without_cgroup_v2_never_stops_the_original(self):
        for cgroup in ("1", 2, MISSING):
            with self.subTest(cgroup=cgroup):
                world = self.world(oom_old=None, info_cgroup=cgroup, engine=STORES_FALSE).run_main()
                self.assertIn("FIX_STOPPED_PHASE=VERIFY_CREATED_APP", world.text())
                self.assertNotIn("OOM_GUARD", world.text())
                self.assertEqual(world.requests("POST", "/stop") + world.requests("POST", "/rename"), [])
                self.assertRolledBack(world)

    def test_original_false_stored_as_null_without_cgroup_v2_still_succeeds(self):
        world = self.world(info_cgroup="1").run_main()
        self.assertEqual(world.exit, 0, world.text())
        self.assertIn("OOM_GUARD=ENABLED; UNSUPPORTED_DISABLE_NULL_EQUALS_FALSE", world.text())

    def test_original_null_but_engine_drops_the_key_never_stops_the_original(self):
        world = self.world(oom_old=None, engine=lambda host: {k: v for k, v in host.items() if k != "OomKillDisable"}).run_main()
        self.assertIn("FIX_STOPPED_PHASE=VERIFY_CREATED_APP", world.text())
        self.assertEqual(world.requests("POST", "/stop") + world.requests("POST", "/rename"), [])
        self.assertRolledBack(world)

    def test_original_null_but_engine_returns_true_never_stops_the_original(self):
        world = self.world(oom_old=None, engine=lambda host: {**host, "OomKillDisable": True}).run_main()
        self.assertIn("FIX_STOPPED_PHASE=VERIFY_CREATED_APP", world.text())
        self.assertEqual(world.requests("POST", "/stop") + world.requests("POST", "/rename"), [])
        self.assertRolledBack(world)

    def test_enter_at_the_login_prompt_rolls_back(self):
        world = self.world(tty="\n").run_main()
        self.assertIn("FIX_STOPPED_PHASE=OWNER_OAUTH_ACCEPTANCE", world.text())
        self.assertRolledBack(world)
        self.assertEqual(world.deleted, [NEW_ID])
        self.assertNoSecretInOutput(world)

    def test_gate_rejection_never_stops_the_original(self):
        world = self.world(info_oom=True, engine=lambda host: {**host, "OomKillDisable": None}).run_main()
        self.assertIn("FIX_STOPPED_PHASE=VERIFY_CREATED_APP", world.text())
        self.assertEqual(world.requests("POST", "/stop"), [])
        self.assertEqual(world.requests("POST", "/rename"), [])
        self.assertRolledBack(world)

    def test_unhealthy_replacement_rolls_back(self):
        world = self.world(new_start="crash").run_main()
        self.assertIn("FIX_STOPPED_PHASE=VERIFY_APP", world.text())
        self.assertRolledBack(world)

    def test_hangup_during_replacement_rolls_back(self):
        world = self.world()

        def hangup(method, url):
            if method == "POST" and url.endswith(f"/{NEW_ID}/rename?name={NAME}"):
                world.fault = None
                signal.raise_signal(signal.SIGHUP)

        world.fault = hangup
        world.run_main()
        self.assertIn("FIX_ERROR_TYPE=KeyboardInterrupt", world.text())
        self.assertIn("FIX_STOPPED_PHASE=REPLACE_APP", world.text())
        self.assertRolledBack(world)

    def test_hangup_while_writing_configuration_rolls_back(self):
        world = self.world()
        writes = []

        def hangup():
            if world.ns["phase"] == "WRITE_SECRET":
                writes.append(1)
                if len(writes) == 3:  # second file: temporary copy written, not yet moved into place
                    signal.raise_signal(signal.SIGHUP)

        world.on_fsync = hangup
        world.run_main()
        self.assertIn("FIX_STOPPED_PHASE=WRITE_SECRET", world.text())
        self.assertEqual(world.requests("POST", "/stop"), [])
        self.assertRolledBack(world)

    def test_second_signal_while_reporting_still_rolls_back(self):
        world = self.world(tty="\n")

        def second_signal(text):
            if text.startswith("FIX_ERROR_TYPE="):
                world.on_print = None
                signal.raise_signal(signal.SIGTERM)

        world.on_print = second_signal
        world.run_main()
        self.assertRolledBack(world)

    def test_missing_original_never_removes_the_working_replacement(self):
        world = self.world()

        def pruned_while_waiting():
            del world.containers[ORIGINAL_ID]
            return "\n"

        world.tty = pruned_while_waiting
        world.run_main()
        self.assertEqual(world.exit, 1)
        self.assertIn("ROLLBACK=FAILED", world.text())
        self.assertEqual(world.deleted, [], "rollback must not remove the only remaining application container")
        self.assertTrue(world.healthy())
        for source in world.sources:
            self.assertIn(NEW_SECRET.encode(), source.read_bytes(), "configuration must stay consistent with the running container")

    # ---- ownership of the replacement: only a verified ID from this run's create reply may be cleaned up ----
    def foreign(self, world, name, running=True):
        """A container this run did not create, carrying exactly the original's labels."""
        original = world.containers[ORIGINAL_ID]
        world.containers[FOREIGN_ID] = {
            "Id": FOREIGN_ID, "Name": "/" + name, "Image": original["Image"], "Config": copy.deepcopy(original["Config"]),
            "HostConfig": copy.deepcopy(original["HostConfig"]), "Mounts": [], "NetworkSettings": {"Networks": {}},
            "State": {"Status": "running" if running else "created", "Running": running}}

    def assertUntouchedAndUnclaimed(self, world, container_id):
        self.assertEqual(world.exit, 1)
        self.assertIn(container_id, world.containers, "a container of unknown ownership must survive")
        self.assertEqual(world.deleted, [], "zero deletions")
        self.assertEqual(world.requests("DELETE", "/"), [])
        for action in ("/stop", "/rename", "/start"):
            self.assertEqual(world.requests("POST", action), [], action)
        self.assertNotIn("ROLLBACK=PASS", world.text(), "no false success")
        self.assertIn("ROLLBACK=INCOMPLETE", world.text())
        self.assertIn("OWNERSHIP_UNKNOWN", world.text())
        self.assertIn(world.containers[container_id]["Name"].lstrip("/"), world.text())
        original = world.containers[ORIGINAL_ID]
        self.assertEqual((original["Name"], original["State"]["Running"]), ("/" + NAME, True))
        self.assertEqual({p: p.read_bytes() for p in world.sources}, world.before)
        self.assertTrue(world.healthy())
        self.assertNoSecretInOutput(world)

    def test_name_conflict_with_same_labels_is_never_claimed(self):
        world = self.world()

        def appear(method, url):
            if method == "POST" and "/containers/create?name=" in url:
                world.fault = None
                self.foreign(world, url.split("name=", 1)[1])

        world.fault = appear
        world.run_main()
        self.assertIn("FIX_STOPPED_PHASE=CREATE_STOPPED_APP", world.text())
        self.assertNotIn(NEW_ID, world.containers)
        self.assertUntouchedAndUnclaimed(world, FOREIGN_ID)

    def test_lost_create_reply_leaves_the_candidate_unclaimed(self):
        world = self.world()
        engine = world.docker

        def lose_reply(method, url, body):
            reply = engine(method, url, body)
            if method == "POST" and "/containers/create?name=" in url:
                raise ConnectionResetError("reply lost after the engine created the container")
            return reply

        world.docker = lose_reply
        world.run_main()
        self.assertIn("FIX_STOPPED_PHASE=CREATE_STOPPED_APP", world.text())
        self.assertUntouchedAndUnclaimed(world, NEW_ID)

    def test_create_reply_naming_the_original_is_rejected(self):
        world = self.world()
        world.reply_id = ORIGINAL_ID
        world.run_main()
        self.assertIn("FIX_STOPPED_PHASE=CREATE_STOPPED_APP", world.text())
        self.assertUntouchedAndUnclaimed(world, NEW_ID)

    def test_verified_id_is_cleaned_up_and_lookalikes_are_left_alone(self):
        world = self.world(tty="\n")
        self.foreign(world, "someone-elses-container", running=False)
        world.run_main()
        self.assertRolledBack(world)
        self.assertEqual(world.deleted, [NEW_ID], "exactly the container this run created")
        self.assertEqual(world.requests("DELETE", "/"), [f"/v1.47/containers/{NEW_ID}?v=0&force=0"])
        self.assertIn(FOREIGN_ID, world.containers)
        self.assertNotIn("ROLLBACK=INCOMPLETE", world.text())

    # ---- business first: restore the original, then clean up the candidate this run owns ----
    def refuse_delete(self, world, lose_reply=False):
        engine = world.docker

        def docker(method, url, body):
            if method == "DELETE" and not lose_reply:
                world.calls.append((method, url))
                return 409, None
            reply = engine(method, url, body)
            if method == "DELETE":
                raise ConnectionResetError("reply lost")
            return reply

        world.docker = docker

    def assertRestoredWithCleanupPending(self, world):
        original, candidate = world.containers[ORIGINAL_ID], world.containers[NEW_ID]
        temp = f"{NAME}-{world.out.name}"
        self.assertEqual(world.exit, 1)
        self.assertEqual((original["Name"], original["State"]["Running"]), ("/" + NAME, True), "the original must be back in service")
        self.assertTrue(world.healthy())
        self.assertEqual({p: p.read_bytes() for p in world.sources}, world.before)
        self.assertEqual((candidate["Name"], candidate["State"]["Running"]), ("/" + temp, False))
        self.assertEqual(world.deleted, [])
        self.assertNotIn("ROLLBACK=PASS", world.text(), "no false success")
        self.assertNotIn("ROLLBACK=FAILED", world.text())
        last = world.output[-1]
        for expected in ("ROLLBACK=INCOMPLETE", "ORIGINAL_STATE=RESTORED", f"CLEANUP_PENDING={temp}", f"CANDIDATE_ID={NEW_ID}", "RUNNING=false"):
            self.assertIn(expected, last)
        self.assertEqual([u for u in world.requests("DELETE", "/") if ORIGINAL_ID in u], [])
        self.assertNoSecretInOutput(world)

    def test_candidate_delete_failure_after_swap_still_restores_the_original(self):
        world = self.world(tty="\n")
        self.refuse_delete(world)
        world.run_main()
        self.assertIn("FIX_STOPPED_PHASE=OWNER_OAUTH_ACCEPTANCE", world.text())
        self.assertRestoredWithCleanupPending(world)
        posts = [u.split("/containers/")[1] for u in world.requests("POST", "/containers/") if "create" not in u]
        tail = posts[posts.index(f"{NEW_ID}/stop?t=20"):]
        self.assertEqual(tail, [f"{NEW_ID}/stop?t=20", f"{NEW_ID}/rename?name={NAME}-{world.out.name}",
                                f"{ORIGINAL_ID}/rename?name={NAME}", f"{ORIGINAL_ID}/start"])
        self.assertLess(world.calls.index(("POST", f"/v1.47/containers/{ORIGINAL_ID}/start")),
                        world.calls.index(("DELETE", f"/v1.47/containers/{NEW_ID}?v=0&force=0")), "service before cleanup")

    def test_candidate_delete_failure_before_swap_leaves_the_original_running(self):
        world = self.world(info_oom=True, engine=lambda host: {**host, "OomKillDisable": None})
        self.refuse_delete(world)
        world.run_main()
        self.assertEqual(world.requests("POST", "/stop") + world.requests("POST", "/rename") + world.requests("POST", "/start"), [])
        self.assertRestoredWithCleanupPending(world)

    def test_delete_reply_lost_but_candidate_gone_is_a_full_rollback(self):
        world = self.world(tty="\n")
        self.refuse_delete(world, lose_reply=True)
        world.run_main()
        self.assertRolledBack(world)

    def test_temporary_name_taken_by_someone_else_changes_nothing(self):
        world = self.world()

        def taken_while_waiting():
            self.foreign(world, f"{NAME}-{world.out.name}")
            return "\n"

        world.tty = taken_while_waiting
        world.run_main()
        self.assertEqual(world.exit, 1)
        self.assertIn("ROLLBACK=FAILED", world.text())
        self.assertNotIn("ROLLBACK=PASS", world.text())
        self.assertEqual(world.deleted, [])
        self.assertEqual(world.requests("DELETE", "/"), [])
        self.assertEqual(world.requests("POST", f"{NEW_ID}/stop"), [])
        self.assertEqual(len(world.requests("POST", "/rename")), 2, "only the two renames of the forward swap")
        self.assertEqual(world.containers[FOREIGN_ID]["State"]["Running"], True)
        self.assertEqual((world.containers[NEW_ID]["Name"], world.containers[NEW_ID]["State"]["Running"]), ("/" + NAME, True))
        self.assertTrue(world.healthy())
        for source in world.sources:
            self.assertIn(NEW_SECRET.encode(), source.read_bytes())

    def test_rejected_secret_changes_nothing(self):
        world = self.world(validation={"http": 200, "errcodePresent": True, "errcode": 40001, "expiresIn": None,
                                       "tokenObtained": False, "ticketAgeSeconds": 60}).run_main()
        self.assertEqual(world.exit, 1)
        self.assertIn("FIX_STOPPED_PHASE=SECRET_VALIDATION", world.text())
        self.assertIn("PRODUCTION_CHANGED=false", world.text())
        self.assertEqual(world.requests("POST", "/"), [])
        self.assertEqual(world.requests("DELETE", "/"), [])
        self.assertEqual({p: p.read_bytes() for p in world.sources}, world.before)
        self.assertNoSecretInOutput(world)

    def test_original_with_oom_disable_true_stops_before_asking_for_the_secret(self):
        world = self.world(oom_old=True, info_oom=True).run_main()
        self.assertEqual(world.exit, 1)
        self.assertIn("FIX_STOPPED_PHASE=PREFLIGHT", world.text())
        self.assertIn("PRODUCTION_CHANGED=false", world.text())
        self.assertEqual(world.secret_prompts, 0)
        self.assertEqual(world.requests("POST", "/"), [])
        self.assertEqual({p: p.read_bytes() for p in world.sources}, world.before)


    def test_original_without_the_oom_key_stops_before_asking_for_the_secret(self):
        world = self.world(oom_old=MISSING).run_main()
        self.assertEqual(world.exit, 1)
        self.assertIn("FIX_STOPPED_PHASE=PREFLIGHT", world.text())
        self.assertIn("PRODUCTION_CHANGED=false", world.text())
        self.assertEqual(world.secret_prompts, 0)
        self.assertEqual(world.requests("POST", "/"), [])
        self.assertEqual(world.requests("DELETE", "/"), [])
        self.assertEqual({p: p.read_bytes() for p in world.sources}, world.before)


class ScriptTests(unittest.TestCase):
    def test_python_syntax(self):
        ast.parse(SOURCE, feature_version=(3, 9))
        compile(SOURCE, str(SCRIPT), "exec")  # compiles only; nothing is executed


@unittest.skipUnless(SIBLING, "transfer files are only checked for the script stored beside this test")
class TransferTests(unittest.TestCase):
    digest = hashlib.sha256(SOURCE).hexdigest()

    def blocks(self):
        text = (HERE / "fix-suite-secret-commands.md").read_text()
        return re.findall(r"Block (\d+) \((\d+) characters\)\n```bash\n(.*?)\n```", text, flags=re.S)

    def test_blocks_rebuild_the_script_byte_for_byte(self):
        blocks = self.blocks()
        self.assertEqual([int(n) for n, _, _ in blocks], list(range(1, len(blocks) + 1)))
        payload = ""
        for number, size, body in blocks:
            self.assertEqual(int(size), len(body))
            self.assertLess(len(body), 2000)
            part = re.search(r"<<'B64'\n(.*?)\nB64$", body, flags=re.S)
            payload += part.group(1).replace("\n", "") if part else ""
        rebuilt = gzip.decompress(base64.b64decode(payload, validate=True))
        self.assertEqual(hashlib.sha256(rebuilt).hexdigest(), self.digest)
        self.assertEqual(rebuilt, SOURCE)
        self.assertEqual(re.findall(r"'([0-9a-f]{64})'", blocks[-1][2]), [self.digest])

    def test_readme_and_manifest_name_the_current_files(self):
        self.assertIn(self.digest, (HERE.parent / "README.md").read_text())
        manifest = json.loads((HERE.parent / "SOURCE-MANIFEST.json").read_text())
        for entry in (e for e in manifest["files"] if e["workspace"] == "current-repair"):
            self.assertEqual(entry["sha256"], hashlib.sha256((HERE / entry["path"]).read_bytes()).hexdigest(), entry["path"])


if __name__ == "__main__":
    unittest.main()
