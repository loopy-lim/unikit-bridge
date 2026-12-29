import os
import subprocess
import sys
from pathlib import Path
from uuid import UUID


MIGRATION = b"Waiting on Data Migration Reason:Running plugin com.apple.addressbook.migrator (AddressBookLegacy.migrator)"


def stalled_migration(output):
    samples = output.split(b"Status=")[1:]
    if samples and samples[-1].startswith(b"2,"):
        _, _, tail = samples[-1].partition(b"\n")
        pending = b" ".join(tail.split())
        if pending != MIGRATION and MIGRATION.startswith(pending):
            samples.pop()
    return len(samples) >= 10 and all(
        sample.startswith(b"2,") and MIGRATION in b" ".join(sample.split())
        for sample in samples[-10:]
    )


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
            result = subprocess.run(
                [*simctl, "bootstatus", device, "-b"],
                stdout=subprocess.PIPE,
                stderr=subprocess.STDOUT,
                timeout=180,
            )
        except subprocess.TimeoutExpired as error:
            output = error.output or b""
            sys.stderr.buffer.write(output[-2048:])
            if attempt or not stalled_migration(output):
                sys.exit("::error::Simulator boot timed out")
            print(
                "::warning::AddressBook migration stalled; restarting the isolated simulator once",
                flush=True,
            )
            subprocess.run([*simctl, "shutdown", device], check=True, timeout=30)
            continue
        sys.stdout.buffer.write(result.stdout)
        result.check_returncode()
        return


if __name__ == "__main__":
    boot(sys.argv[1])
