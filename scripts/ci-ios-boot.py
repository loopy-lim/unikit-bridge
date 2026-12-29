import os
import subprocess
import sys
from pathlib import Path
from uuid import UUID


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


def wait_for_boot(command, *, allow_recovery):
    with subprocess.Popen(command, stdout=subprocess.PIPE, stderr=subprocess.STDOUT) as monitor:
        try:
            output, _ = monitor.communicate(timeout=180 if allow_recovery else 300)
        except subprocess.TimeoutExpired as error:
            if not allow_recovery:
                raise
            if stalled_migration(error.output or b""):
                sys.stderr.buffer.write(error.output[-4096:])
                return False
            output, _ = monitor.communicate(timeout=120)
        finally:
            if monitor.poll() is None:
                monitor.kill()
        sys.stdout.buffer.write(output)
        if monitor.returncode:
            raise subprocess.CalledProcessError(monitor.returncode, command)
        return True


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
    command = [*simctl, "bootstatus", device, "-b"]
    try:
        if wait_for_boot(command, allow_recovery=True):
            return
        print("::warning::Data migration stalled; restarting the isolated simulator once", flush=True)
        subprocess.run([*simctl, "shutdown", device], check=True, timeout=30)
        wait_for_boot(command, allow_recovery=False)
    except subprocess.TimeoutExpired as error:
        sys.stderr.buffer.write((error.output or b"")[-4096:])
        sys.exit("::error::Simulator boot or recovery timed out")


if __name__ == "__main__":
    boot(sys.argv[1])
