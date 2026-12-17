"""Isolated controller tests: no launchctl call, real workbench, port binding or database write."""
import argparse
import importlib.util
import io
import logging
import os
from pathlib import Path
import plistlib
import shutil
import signal
import subprocess
import sys
import tempfile
import time
import types
import unittest
from unittest import mock

ROOT = Path(__file__).resolve().parents[2]
SCRIPT = ROOT / "scripts/macos-workbench/service.py"
TEMPLATE = ROOT / "scripts/macos-workbench/com.heping.workbench.production.plist.in"
spec = importlib.util.spec_from_file_location("workbench_service_test", SCRIPT)
svc = importlib.util.module_from_spec(spec)
spec.loader.exec_module(svc)


class ServiceTests(unittest.TestCase):
    def setUp(self):
        self.temp = tempfile.TemporaryDirectory(prefix="workbench-controller-test-")
        self.addCleanup(self.temp.cleanup)
        self.root = Path(self.temp.name).resolve()
        self.project = self.root / "医院 project & 'quoted'"
        (self.project / ".next").mkdir(parents=True)
        (self.project / ".next/BUILD_ID").write_text("isolated-build")
        self.controller = self.root / "support & 'space'" / "service.py"
        self.controller.parent.mkdir()
        shutil.copyfile(SCRIPT, self.controller)
        self.runtime = self.root / "runtimes & 'space'"
        self.runtime.mkdir()
        for name in ("bun", "node"):
            item = self.runtime / name
            item.write_text("#!/bin/sh\nexit 0\n")
            item.chmod(0o700)
        self.plist = self.root / "service.plist"
        self.logs = self.root / "private-logs"
        for key, value in (("PLIST", self.plist), ("LOG_DIR", self.logs),
                           ("__file__", str(self.controller))):
            patch = mock.patch.object(svc, key, value)
            patch.start()
            self.addCleanup(patch.stop)
        self.args = argparse.Namespace(project=self.project, bun=self.runtime / "bun",
                                       node=self.runtime / "node", template=TEMPLATE,
                                       launchers=self.root / "launchers")

    def configure(self):
        output = io.BytesIO()
        with mock.patch.object(svc.sys, "stdout", types.SimpleNamespace(buffer=output)):
            svc.configure(self.args)
        self.plist.write_bytes(output.getvalue())
        return plistlib.loads(output.getvalue())

    def test_configuration_escapes_paths_and_launchers_without_installing(self):
        config = self.configure()
        self.assertEqual(config["Label"], svc.LABEL)
        self.assertEqual(config["WorkingDirectory"], str(self.project))
        self.assertEqual(config["ProgramArguments"], [sys.executable, str(self.controller), "serve", str(self.runtime / "bun")])
        self.assertEqual(config["EnvironmentVariables"]["ACTIVITY_AUTO_SYNC"], "false")
        self.assertEqual(config["ThrottleInterval"], 15)
        self.assertEqual(config["ExitTimeOut"], 15)
        self.assertTrue(config["KeepAlive"])
        self.assertEqual(set(config["EnvironmentVariables"]), {"PATH", "ACTIVITY_AUTO_SYNC"})
        self.assertEqual(subprocess.run(["plutil", "-lint", str(self.plist)], capture_output=True).returncode, 0)
        for launcher in self.args.launchers.glob("*.command"):
            self.assertEqual(launcher.stat().st_mode & 0o777, 0o700)
            self.assertEqual(subprocess.run(["/bin/zsh", "-n", str(launcher)], capture_output=True).returncode, 0)
        self.assertEqual(len(list(self.args.launchers.glob("*.command"))), 3)

    def test_missing_build_refuses_configuration(self):
        (self.project / ".next/BUILD_ID").unlink()
        with self.assertRaisesRegex(RuntimeError, "production"):
            self.configure()
        self.assertFalse(self.args.launchers.exists())

    def test_invalid_runtime_refused(self):
        self.args.bun.chmod(0o600)
        with self.assertRaisesRegex(RuntimeError, "executable"):
            self.configure()

    def test_existing_launcher_preserved(self):
        self.args.launchers.mkdir()
        existing = self.args.launchers / "启动工作台.command"
        existing.write_text("existing private launcher")
        with self.assertRaisesRegex(RuntimeError, "already exist"):
            self.configure()
        self.assertEqual(existing.read_text(), "existing private launcher")

    def test_wrong_service_identity_refuses_control(self):
        config = self.configure()
        config["ProgramArguments"][1] = "/unrelated/service.py"
        self.plist.write_bytes(plistlib.dumps(config))
        with mock.patch.object(svc, "launchctl") as calls:
            with self.assertRaisesRegex(RuntimeError, "不属于"):
                svc.stop()
        calls.assert_not_called()

    def test_duplicate_start_only_checks_own_job_and_health(self):
        self.configure()
        with mock.patch.object(svc, "loaded", return_value=True), mock.patch.object(svc, "ready", return_value=True), mock.patch.object(svc, "launchctl") as calls:
            svc.start()
        calls.assert_not_called()

    def test_foreign_port_refuses_start_without_process_signals(self):
        self.configure()
        with mock.patch.object(svc, "loaded", return_value=False), mock.patch.object(svc, "port_busy", return_value=True), mock.patch.object(svc, "launchctl") as calls, mock.patch.object(svc.os, "killpg") as signals:
            with self.assertRaisesRegex(RuntimeError, "其他进程"):
                svc.start()
        calls.assert_not_called()
        signals.assert_not_called()

    def test_start_bootstraps_only_expected_user_label(self):
        self.configure()
        with mock.patch.object(svc, "loaded", side_effect=[False, True]), mock.patch.object(svc, "port_busy", return_value=False), mock.patch.object(svc, "ready", return_value=True), mock.patch.object(svc, "launchctl") as calls:
            svc.start()
        self.assertEqual(calls.call_args_list, [mock.call("enable", svc.TARGET), mock.call("bootstrap", svc.DOMAIN, str(self.plist))])

    def test_stop_disables_and_unloads_only_own_job(self):
        self.configure()
        with mock.patch.object(svc, "loaded", side_effect=[True, False]), mock.patch.object(svc, "port_busy", return_value=False), mock.patch.object(svc, "launchctl", return_value=types.SimpleNamespace(returncode=0)) as calls:
            svc.stop()
        self.assertEqual(calls.call_args_list, [mock.call("disable", svc.TARGET), mock.call("bootout", svc.TARGET, check=False)])

    def test_stop_reports_foreign_listener_without_killing_it(self):
        self.configure()
        with mock.patch.object(svc, "loaded", return_value=False), mock.patch.object(svc, "port_busy", return_value=True), mock.patch.object(svc, "launchctl") as calls, mock.patch.object(svc.os, "killpg") as signals:
            with self.assertRaisesRegex(RuntimeError, "其他进程"):
                svc.stop()
        calls.assert_called_once_with("disable", svc.TARGET)
        signals.assert_not_called()

    def test_port_inspection_failure_fails_closed(self):
        with mock.patch.object(svc.subprocess, "run", return_value=types.SimpleNamespace(returncode=2, stdout="")):
            with self.assertRaisesRegex(RuntimeError, "无法确认"):
                svc.port_busy()

    def test_readiness_wait_is_bounded(self):
        with mock.patch.object(svc.time, "monotonic", side_effect=[0, 0, 26]), mock.patch.object(svc.time, "sleep"):
            with self.assertRaisesRegex(RuntimeError, "timeout"):
                svc.wait_for(lambda: False, "timeout")

    def run_fake_service(self, body, terminate=False):
        runtime = self.root / "fake-bun"
        runtime.write_text(f"#!{sys.executable}\n" + body)
        runtime.chmod(0o700)
        harness = self.root / "isolated-harness.py"
        harness.write_text(
            "import importlib.util\nfrom pathlib import Path\n"
            f"spec=importlib.util.spec_from_file_location('service', {str(SCRIPT)!r})\n"
            "m=importlib.util.module_from_spec(spec);spec.loader.exec_module(m)\n"
            f"m.LOG_DIR=Path({str(self.logs)!r});m.port_busy=lambda:False;m.SHUTDOWN_SECONDS=0.25\n"
            f"raise SystemExit(m.serve({str(runtime)!r}))\n")
        child = subprocess.Popen([sys.executable, str(harness)], cwd=self.project,
                                 stdout=subprocess.PIPE, stderr=subprocess.PIPE, start_new_session=True)
        try:
            if terminate:
                pidfile = self.project / "test-pids.txt"
                deadline = time.monotonic() + 5
                while not pidfile.exists() and time.monotonic() < deadline:
                    time.sleep(0.02)
                self.assertTrue(pidfile.exists(), "test process did not start")
                child.terminate()
            output = child.communicate(timeout=6)
            return child.returncode, output
        finally:
            if child.poll() is None:
                os.killpg(child.pid, signal.SIGKILL)
                child.communicate(timeout=2)

    def test_bounded_shutdown_terminates_own_launcher_and_grandchild(self):
        code = """import os,signal,subprocess,sys,time
signal.signal(signal.SIGTERM, signal.SIG_IGN)
p=subprocess.Popen([sys.executable,'-c','import signal,time;signal.signal(signal.SIGTERM,signal.SIG_IGN);time.sleep(30)'])
open('test-pids.txt','w').write(str(os.getpid())+' '+str(p.pid))
while True:time.sleep(.1)
"""
        status, output = self.run_fake_service(code, terminate=True)
        self.assertEqual(status, 137, output)
        pids = (self.project / "test-pids.txt").read_text().split()
        for pid in pids:
            result = subprocess.run(["ps", "-p", pid, "-o", "stat="], capture_output=True, text=True)
            self.assertTrue(not result.stdout.strip() or result.stdout.strip().startswith("Z"), result.stdout)

    def test_rotation_has_bounded_log_count_and_exit_code(self):
        status, output = self.run_fake_service("import sys\nfor _ in range(2300): print('x'*10000)\nsys.exit(3)\n")
        self.assertEqual(status, 3, output)
        logs = list(self.logs.glob("workbench.log*"))
        self.assertEqual(len(logs), 4)
        self.assertTrue(all(p.stat().st_size <= 5 * 1024 * 1024 + 16400 for p in logs))
        self.assertIn("status 3", (self.logs / "workbench.log").read_text())


if __name__ == "__main__":
    unittest.main()
