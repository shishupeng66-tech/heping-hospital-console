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
import threading
import urllib.request

LABEL = "com.heping.workbench.production"
DOMAIN = f"gui/{os.getuid()}"
TARGET = f"{DOMAIN}/{LABEL}"
PLIST = Path.home() / "Library/LaunchAgents" / f"{LABEL}.plist"
LOG_DIR = Path.home() / "Library/Logs/Heping Workbench"
PORT = 3000
SHUTDOWN_SECONDS = 10


def launchctl(*args, check=True):
    return subprocess.run(["/bin/launchctl", *args], text=True,
                          capture_output=True, check=check, timeout=25)


def loaded():
    return launchctl("print", TARGET, check=False).returncode == 0


def port_busy():
    result = subprocess.run(
        ["/usr/sbin/lsof", "-nP", f"-iTCP:{PORT}", "-sTCP:LISTEN", "-t"],
        text=True, capture_output=True, timeout=5)
    if result.returncode not in (0, 1):
        raise RuntimeError("无法确认端口占用状态，未操作服务。")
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


def validate_service(require_build=False):
    with PLIST.open("rb") as file:
        config = plistlib.load(file)
    arguments = config.get("ProgramArguments", [])
    if (config.get("Label") != LABEL or not isinstance(arguments, list)
            or len(arguments) != 4 or not all(isinstance(v, str) for v in arguments)
            or Path(arguments[1]).resolve() != Path(__file__).resolve()
            or arguments[2] != "serve"):
        raise RuntimeError("已安装的服务配置不属于此控制器，未操作服务。")
    if require_build and not (Path(config.get("WorkingDirectory", "")) / ".next/BUILD_ID").is_file():
        raise RuntimeError("生产构建不存在，未启动服务。")


def start():
    validate_service(require_build=True)
    if not loaded():
        if port_busy():
            raise RuntimeError("3000 已由其他进程监听，未启动工作台。")
        launchctl("enable", TARGET)
        launchctl("bootstrap", DOMAIN, str(PLIST))
    wait_for(lambda: loaded() and ready(), "工作台未在预期时间内就绪，请检查运行日志。")
    print("正式工作台已运行：http://localhost:3000")


def stop():
    validate_service()
    launchctl("disable", TARGET)
    if loaded():
        result = launchctl("bootout", TARGET, check=False)
        if result.returncode and loaded():
            raise RuntimeError(result.stderr.strip() or "无法卸载工作台服务。")
        wait_for(lambda: not loaded() and not port_busy(), "工作台仍在退出，请检查 3000 端口。")
    if port_busy():
        raise RuntimeError("3000 仍由其他进程监听；本控制器未停止该进程。")
    print("工作台已停止，自动恢复已暂停。")


def serve(bun):
    if not bun or not Path(bun).is_file() or not os.access(bun, os.X_OK):
        raise RuntimeError("serve 需要有效的 Bun 可执行文件。")
    LOG_DIR.mkdir(mode=0o700, parents=True, exist_ok=True)
    logger = logging.getLogger(LABEL)
    logger.setLevel(logging.INFO)
    handler = RotatingFileHandler(LOG_DIR / "workbench.log", maxBytes=5 * 1024 * 1024,
                                  backupCount=3, encoding="utf-8")
    handler.setFormatter(logging.Formatter("%(asctime)s %(message)s"))
    logger.addHandler(handler)
    child = None
    reader = None
    shutdown = None
    previous_handlers = {}
    exit_status = None

    def signal_group(signum):
        if child is not None:
            try:
                # Only the new session created below belongs to this controller.
                os.killpg(child.pid, signum)
            except ProcessLookupError:
                pass

    def terminate(_signum, _frame):
        nonlocal shutdown
        if shutdown is None:
            signal_group(signal.SIGTERM)
            shutdown = threading.Timer(SHUTDOWN_SECONDS, signal_group, args=(signal.SIGKILL,))
            shutdown.daemon = True
            shutdown.start()

    def collect_output():
        with child.stdout:
            for segment in iter(lambda: child.stdout.readline(16384), b""):
                logger.info("%s", segment.decode("utf-8", errors="replace").rstrip())

    try:
        if port_busy():
            logger.error("Port %s is already in use. Startup skipped.", PORT)
            return 1
        if not Path(".next/BUILD_ID").is_file():
            logger.error("Production build is missing.")
            return 1
        signals = {signal.SIGTERM, signal.SIGINT}
        blocked = signal.pthread_sigmask(signal.SIG_BLOCK, signals)
        try:
            child = subprocess.Popen([bun, "run", "start", "--", "--port", str(PORT)],
                                     stdin=subprocess.DEVNULL, stdout=subprocess.PIPE,
                                     stderr=subprocess.STDOUT, start_new_session=True)
            for signum in signals:
                previous_handlers[signum] = signal.signal(signum, terminate)
        finally:
            signal.pthread_sigmask(signal.SIG_SETMASK, blocked)
        logger.info("Production startup. Bun PID %s", child.pid)
        reader = threading.Thread(target=collect_output, daemon=True)
        reader.start()
        status = child.wait()
        exit_status = status
        return status if status >= 0 else 128 - status
    except OSError as error:
        logger.error("Cannot start production server: %s", error)
        return 1
    finally:
        if shutdown is not None:
            shutdown.cancel()
        # A launcher exiting must not leave a Node grandchild holding the port/pipe.
        signal_group(signal.SIGKILL)
        if child is not None and child.poll() is None:
            child.wait(timeout=2)
        if reader is not None:
            reader.join(timeout=2)
        if exit_status is not None:
            logger.info("Production process exited (status %s).", exit_status)
        for signum, previous in previous_handlers.items():
            signal.signal(signum, previous)
        logger.removeHandler(handler)
        handler.close()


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
    if configuration.get("Label") != LABEL:
        raise RuntimeError("模板服务标识不匹配。")
    configuration["EnvironmentVariables"]["ACTIVITY_AUTO_SYNC"] = "false"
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
    except (OSError, RuntimeError, ValueError, subprocess.TimeoutExpired) as error:
        print(error, file=sys.stderr)
        sys.exit(1)
