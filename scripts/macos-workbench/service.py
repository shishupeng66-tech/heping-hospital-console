import argparse
import fcntl
import logging
from logging.handlers import RotatingFileHandler
import os
import plistlib
from pathlib import Path
import shlex
import signal
import subprocess
import sys
import time
import urllib.request

LABEL = "com.heping.workbench.production"
DOMAIN = f"gui/{os.getuid()}"
TARGET = f"{DOMAIN}/{LABEL}"
PLIST = Path.home() / "Library/LaunchAgents" / f"{LABEL}.plist"
LOG_DIR = Path.home() / "Library/Logs/Heping Workbench"
PORT = 3000


def launchctl(*args, check=True):
    return subprocess.run(["/bin/launchctl", *args], text=True,
                          capture_output=True, check=check, timeout=25)


def loaded():
    return launchctl("print", TARGET, check=False).returncode == 0


def port_busy():
    result = subprocess.run(
        ["/usr/sbin/lsof", "-nP", f"-iTCP:{PORT}", "-sTCP:LISTEN", "-t"],
        text=True, capture_output=True, timeout=5)
    return bool(result.stdout.strip())


def ready():
    opener = urllib.request.build_opener(urllib.request.ProxyHandler({}))
    try:
        with opener.open(f"http://localhost:{PORT}/auth/sign-in", timeout=1) as response:
            return response.status == 200
    except OSError:
        return False


def wait_for(predicate, message, seconds=25):
    deadline = time.monotonic() + seconds
    while time.monotonic() < deadline:
        if predicate():
            return
        time.sleep(0.5)
    raise RuntimeError(message)


def start():
    if not loaded():
        if port_busy():
            raise RuntimeError("3000 已由其他进程监听，未启动工作台。")
        launchctl("enable", TARGET)
        launchctl("bootstrap", DOMAIN, str(PLIST))
    wait_for(ready, "工作台未在预期时间内就绪，请检查运行日志。")
    print("正式工作台已运行：http://localhost:3000")


def stop():
    launchctl("disable", TARGET)
    if loaded():
        result = launchctl("bootout", TARGET, check=False)
        if result.returncode and loaded():
            raise RuntimeError(result.stderr.strip() or "无法卸载工作台服务。")
        wait_for(lambda: not loaded() and not port_busy(), "工作台仍在退出，请检查 3000 端口。")
    print("工作台已停止，自动恢复已暂停。")


def serve(bun):
    logger = logging.getLogger(LABEL)
    logger.setLevel(logging.INFO)
    handler = RotatingFileHandler(LOG_DIR / "workbench.log", maxBytes=5 * 1024 * 1024,
                                  backupCount=3, encoding="utf-8")
    handler.setFormatter(logging.Formatter("%(asctime)s %(message)s"))
    logger.addHandler(handler)
    if port_busy():
        logger.error("Port %s is already in use. Startup skipped.", PORT)
        return 1
    if not Path(".next/BUILD_ID").is_file():
        logger.error("Production build is missing.")
        return 1
    try:
        child = subprocess.Popen([bun, "run", "start", "--", "--port", str(PORT)],
                                 stdin=subprocess.DEVNULL, stdout=subprocess.PIPE,
                                 stderr=subprocess.STDOUT)
    except OSError as error:
        logger.error("Cannot start production server: %s", error)
        return 1

    def terminate(_signum, _frame):
        if child.poll() is None:
            child.terminate()

    signal.signal(signal.SIGTERM, terminate)
    signal.signal(signal.SIGINT, terminate)
    logger.info("Production startup. Bun PID %s", child.pid)
    with child.stdout:
        for segment in iter(lambda: child.stdout.readline(16384), b""):
            logger.info("%s", segment.decode("utf-8", errors="replace").rstrip())
    status = child.wait()
    logger.info("Production process exited (status %s).", status)
    return status if status >= 0 else 128 - status


def configure(args):
    if not all([args.project, args.bun, args.node, args.template]):
        raise RuntimeError("configure requires --project, --bun, --node and --template.")
    project, bun, node = (value.expanduser().resolve(strict=True)
                          for value in (args.project, args.bun, args.node))
    if not (project / ".next/BUILD_ID").is_file():
        raise RuntimeError("Build the production application before configuring the service.")
    for executable in (bun, node):
        if not executable.is_file() or not os.access(executable, os.X_OK):
            raise RuntimeError(f"Invalid executable: {executable}")
    with args.template.open("rb") as file:
        configuration = plistlib.load(file)
    controller = Path(__file__).resolve()
    configuration["ProgramArguments"] = [sys.executable, str(controller), "serve", str(bun)]
    configuration["WorkingDirectory"] = str(project)
    configuration["EnvironmentVariables"]["PATH"] = os.pathsep.join(
        [str(node.parent), str(bun.parent), "/usr/bin", "/bin", "/usr/sbin", "/sbin"])
    LOG_DIR.mkdir(mode=0o700, parents=True, exist_ok=True)
    if args.launchers:
        args.launchers.mkdir(parents=True, exist_ok=True)
        command = shlex.join([sys.executable, str(controller)])
        launchers = {"启动": "start", "停止": "stop", "重启": "restart"}
        outputs = [args.launchers / f"{name}工作台.command" for name in launchers]
        if any(path.exists() or path.is_symlink() for path in outputs):
            raise RuntimeError("Launcher files already exist. Use an empty staging directory.")
        for path, action in zip(outputs, launchers.values()):
            with path.open("x", encoding="utf-8") as file:
                file.write(f"#!/bin/zsh\nexec {command} {action}\n")
            path.chmod(0o700)
    plistlib.dump(configuration, sys.stdout.buffer)


def main():
    os.umask(0o077)
    parser = argparse.ArgumentParser(description="Manage the macOS production workbench")
    parser.add_argument("command", choices=["configure", "start", "stop", "restart", "serve"])
    parser.add_argument("bun_runtime", nargs="?")
    parser.add_argument("--project", type=Path)
    parser.add_argument("--bun", type=Path)
    parser.add_argument("--node", type=Path)
    parser.add_argument("--template", type=Path)
    parser.add_argument("--launchers", type=Path)
    args = parser.parse_args()
    command = args.command
    if command == "configure":
        configure(args)
        return 0
    if command == "serve":
        return serve(args.bun_runtime)
    with (Path(__file__).parent / "control.lock").open("a") as lock:
        fcntl.flock(lock, fcntl.LOCK_EX)
        if command in ("stop", "restart"):
            stop()
        if command in ("start", "restart"):
            start()
    return 0


if __name__ == "__main__":
    try:
        sys.exit(main())
    except subprocess.CalledProcessError as error:
        print(error.stderr.strip() or str(error), file=sys.stderr)
        sys.exit(1)
    except (OSError, RuntimeError, subprocess.TimeoutExpired) as error:
        print(error, file=sys.stderr)
        sys.exit(1)
