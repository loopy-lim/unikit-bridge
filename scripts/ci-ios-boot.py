import os
import re
import subprocess
import sys
from collections import Counter
from pathlib import Path
from tempfile import TemporaryFile
from uuid import UUID


BOOT_TIMEOUT = 300
RECOVERABLE_MIGRATIONS = (
    b"Waiting on Data Migration Reason:Running plugin com.apple.addressbook.migrator (AddressBookLegacy.migrator)",
    b"Waiting on Data Migration Reason:Running plugin com.apple.locationd.migrator (CoreLocationMigrator.migrator)",
)


def stalled_migration(output):
    samples = output.split(b"Status=")[1:]
    if len(samples) < 10 or not samples[-1].startswith(b"2,"):
        return False
    pending = b" ".join(samples[-1].partition(b"\n")[2].split())
    for migration in RECOVERABLE_MIGRATIONS:
        partial = pending != migration and migration.startswith(pending)
        window = samples[-11:-1] if partial else samples[-10:]
        if len(window) == 10 and all(
            sample.startswith(b"2,") and migration in b" ".join(sample.split())
            for sample in window
        ):
            return True
    return False


def late_system_app(output):
    samples = output.split(b"Status=")[1:]
    message = b"Waiting on System App"
    if samples and samples[-1].startswith(b"4,"):
        pending = samples[-1].partition(b"\n")[2].strip()
        if pending != message and message.startswith(pending):
            samples.pop()
    return bool(samples) and samples[-1].startswith(b"4,") and message in samples[-1] and any(
        sample.startswith(b"2,") and b"Waiting on Data Migration" in sample
        for sample in samples[-60:-1]
    )


def wait_for_boot(simctl, device, *, first):
    command = [*simctl, "bootstatus", device]
    try:
        return subprocess.run(
            [*command, "-b"], stdout=subprocess.PIPE, stderr=subprocess.STDOUT, timeout=BOOT_TIMEOUT,
        )
    except subprocess.TimeoutExpired as error:
        if not first or not late_system_app(error.output or b""):
            raise
        print("smoke: migration just finished; waiting up to 120s for the system app", flush=True)
        return subprocess.run(
            command, stdout=subprocess.PIPE, stderr=subprocess.STDOUT, timeout=120,
        )


def report_boot_errors(simctl, device):
    processes = ("SpringBoard", "backboardd", "DataMigrator", "contactsd", "launchd_sim")
    names = ' OR '.join(f'process == "{name}"' for name in processes)
    predicate = f'({names}) AND (messageType == error OR messageType == fault)'
    try:
        with TemporaryFile() as log:
            subprocess.run(
                [*simctl, "spawn", device, "log", "show", "--last", "1m",
                 "--style", "compact", "--predicate", predicate],
                stdout=log, stderr=subprocess.DEVNULL, check=True, timeout=10,
            )
            log.seek(0)
            limit = 2 * 1024 * 1024
            data = log.read(limit + 1)
            if len(data) > limit:
                data = data[:data.rfind(b"\n", 0, limit) + 1]
    except (OSError, subprocess.SubprocessError):
        print("smoke: simulator boot diagnostics unavailable", flush=True)
        return
    counts = {name: data.count(name.encode() + b"[") for name in processes}
    codes = re.findall(
        rb"Domain=(NS(?:OSStatus|Cocoa|POSIX|Mach|URL|XPC|SQLite)ErrorDomain|CNErrorDomain) Code=(-?\d{1,12})\b",
        data,
    )
    common = Counter(f"{domain.decode()}:{code.decode()}" for domain, code in codes)
    print("smoke: simulator error sample:", counts, common.most_common(10), flush=True)


def boot(device):
    devices = Path(os.environ["RUNNER_TEMP"]) / "devices"
    if (
        not devices.is_absolute()
        or not devices.is_dir()
        or devices.is_symlink()
        or str(devices) != os.environ["UNIKIT_CI_SIM_SET"]
        or device != os.environ["UNIKIT_CI_SIM_UDID"]
        or str(UUID(device)) != device.lower()
    ):
        raise ValueError("Expected this job's isolated simulator")
    simctl = ["xcrun", "simctl", "--set", str(devices)]
    for attempt in range(2):
        try:
            result = wait_for_boot(simctl, device, first=attempt == 0)
        except subprocess.TimeoutExpired as error:
            output = error.output or b""
            sys.stderr.buffer.write(output[-2048:])
            report_boot_errors(simctl, device)
            if attempt or error.timeout != BOOT_TIMEOUT or not stalled_migration(output):
                sys.exit("::error::Simulator boot timed out")
            print(
                "::warning::Data migration stalled; restarting the isolated simulator once",
                flush=True,
            )
            subprocess.run([*simctl, "shutdown", device], check=True, timeout=30)
            continue
        sys.stdout.buffer.write(result.stdout)
        result.check_returncode()
        return


if __name__ == "__main__":
    boot(sys.argv[1])
