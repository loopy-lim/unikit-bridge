import os
import runpy
import subprocess
import unittest
from pathlib import Path
from tempfile import TemporaryDirectory
from unittest.mock import MagicMock, call, patch


helper = runpy.run_path(str(Path(__file__).with_name('ci-ios-boot.py')))
boot = helper['boot']
stalled_migration = helper['stalled_migration']
DEVICE = 'B076110A-F435-4846-A560-BBB0FB201503'
MIGRATION = b'Status=2, isTerminal=NO\nWaiting on Data Migration\nReason:Running plugin com.apple.addressbook.migrator (AddressBookLegacy.migrator)\n'
LOCATION = b'Status=2, isTerminal=NO, Elapsed=02:58.\n\tWaiting on Data Migration\n\t\tReason:Running plugin com.apple.locationd.migrator (CoreLocationMigrator.migrator)\n\t\tMigration Elapsed:02:53 seconds\n'
SUCCESS = (b'Finished\n', None)


def timeout(seconds, output):
    return subprocess.TimeoutExpired('bootstatus', seconds, output=output)


def monitor(*responses):
    process = MagicMock(returncode=0)
    process.__enter__.return_value = process
    process.communicate.side_effect = responses
    process.poll.return_value = None if isinstance(responses[-1], subprocess.TimeoutExpired) else 0
    return process


class BootTests(unittest.TestCase):
    def setUp(self):
        temp = TemporaryDirectory()
        self.addCleanup(temp.cleanup)
        devices = Path(temp.name) / 'devices'
        devices.mkdir()
        env = patch.dict(os.environ, RUNNER_TEMP=temp.name, UNIKIT_CI_SIM_SET=str(devices), UNIKIT_CI_SIM_UDID=DEVICE)
        env.start()
        self.addCleanup(env.stop)
        self.simctl = ['xcrun', 'simctl', '--set', str(devices)]
        self.ready = call([*self.simctl, 'bootstatus', DEVICE, '-b'], stdout=subprocess.PIPE, stderr=subprocess.STDOUT)
        for name in ('Popen', 'run'):
            mock = patch('subprocess.' + name)
            setattr(self, 'start' if name == 'Popen' else 'shutdown', mock.start())
            self.addCleanup(mock.stop)

    def test_recover(self):
        for migration in (MIGRATION, LOCATION):
            with self.subTest(migration=migration):
                self.start.reset_mock()
                self.shutdown.reset_mock()
                first = monitor(timeout(180, migration * 12))
                second = monitor(SUCCESS)
                self.start.side_effect = [first, second]
                boot(DEVICE)
                self.assertEqual(self.start.call_args_list, [self.ready, self.ready])
                first.communicate.assert_called_once_with(timeout=180)
                first.kill.assert_called_once_with()
                self.shutdown.assert_called_once_with([*self.simctl, 'shutdown', DEVICE], check=True, timeout=30)
                second.communicate.assert_called_once_with(timeout=300)
                second.kill.assert_not_called()

    def test_migration_must_stay_on_the_same_plugin(self):
        self.assertFalse(stalled_migration(MIGRATION * 9 + LOCATION))
        self.assertFalse(stalled_migration(LOCATION * 10 + MIGRATION))
        self.assertFalse(stalled_migration(LOCATION * 10 + b'Status=4, isTerminal=NO\n'))
        self.assertFalse(stalled_migration(LOCATION * 10 + MIGRATION.split(b'Legacy')[0]))
        self.assertTrue(stalled_migration(LOCATION * 10 + LOCATION.split(b'CoreLocation')[0]))

    def test_slow_system_app_start_finishes_without_restart(self):
        process = monitor(timeout(180, b'Status=4, isTerminal=NO\nWaiting on System App\n'), SUCCESS)
        self.start.return_value = process
        boot(DEVICE)
        self.assertEqual(self.start.call_args_list, [self.ready])
        self.assertEqual(process.communicate.call_args_list, [call(timeout=180), call(timeout=120)])
        process.kill.assert_not_called()
        self.shutdown.assert_not_called()

    def test_partial_last_sample(self):
        partial = b'Status=2, isTerminal=NO\nWaiting on Data Migration\n'
        for tail in (partial, partial + b'Reason:Running plugin com.apple.addressbook.'):
            self.assertTrue(stalled_migration(MIGRATION * 10 + tail))
            self.assertFalse(stalled_migration(MIGRATION * 9 + tail))
        for tail in (b'Status=4,', partial + b'Reason:Running plugin com.apple.other'):
            self.assertFalse(stalled_migration(MIGRATION * 12 + tail))

    def test_exhausted(self):
        self.start.side_effect = [monitor(timeout(180, MIGRATION * 12)), monitor(timeout(300, LOCATION * 12))]
        with self.assertRaises(SystemExit):
            boot(DEVICE)
        self.assertEqual(self.start.call_args_list, [self.ready, self.ready])
        self.shutdown.assert_called_once()

    def test_other_timeout(self):
        for output in (None, MIGRATION, MIGRATION * 12 + b'Status=4,\nStatus=4,'):
            self.start.return_value = monitor(timeout(180, output), timeout(120, output))
            with self.assertRaises(SystemExit):
                boot(DEVICE)
            self.start.return_value.kill.assert_called_once_with()
            self.shutdown.assert_not_called()

    def test_foreign_device(self):
        with self.assertRaises(ValueError):
            boot('booted')
        with patch.dict(os.environ, UNIKIT_CI_SIM_SET='/other/devices'):
            with self.assertRaises(ValueError):
                boot(DEVICE)
        self.start.assert_not_called()
        self.shutdown.assert_not_called()


if __name__ == '__main__':
    unittest.main()
