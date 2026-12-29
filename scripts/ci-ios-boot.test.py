import os
import runpy
import subprocess
import unittest
from pathlib import Path
from tempfile import TemporaryDirectory
from unittest.mock import call, patch


helper = runpy.run_path(str(Path(__file__).with_name('ci-ios-boot.py')))
boot = helper['boot']
stalled_migration = helper['stalled_migration']
DEVICE = 'B076110A-F435-4846-A560-BBB0FB201503'
MIGRATION = b'Status=2, isTerminal=NO\nWaiting on Data Migration\nReason:Running plugin com.apple.addressbook.migrator (AddressBookLegacy.migrator)\n'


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
        self.ready = call([*self.simctl, 'bootstatus', DEVICE, '-b'], stdout=subprocess.PIPE, stderr=subprocess.STDOUT, timeout=300)
        self.shutdown = call([*self.simctl, 'shutdown', DEVICE], check=True, timeout=30)
        self.stall = subprocess.TimeoutExpired('bootstatus', 300, output=MIGRATION * 12)
        self.success = subprocess.CompletedProcess('bootstatus', 0, stdout=b'Finished\n')

    def test_recover(self):
        with patch('subprocess.run', side_effect=[self.stall, None, self.success]) as run:
            boot(DEVICE)
            self.assertEqual(run.call_args_list, [self.ready, self.shutdown, self.ready])

    def test_slow_system_app_start_finishes_without_restart(self):
        def slow_boot(command, *, timeout, **kwargs):
            if timeout < 265:
                raise subprocess.TimeoutExpired(command, timeout, output=b'Status=4, isTerminal=NO\nWaiting on System App\n')
            return self.success

        with patch('subprocess.run', side_effect=slow_boot) as run:
            boot(DEVICE)
            self.assertEqual(run.call_args_list, [self.ready])

    def test_partial_last_sample(self):
        partial = b'Status=2, isTerminal=NO\nWaiting on Data Migration\n'
        for tail in (partial, partial + b'Reason:Running plugin com.apple.addressbook.'):
            self.assertTrue(stalled_migration(MIGRATION * 10 + tail))
            self.assertFalse(stalled_migration(MIGRATION * 9 + tail))
        for tail in (b'Status=4,', partial + b'Reason:Running plugin com.apple.other'):
            self.assertFalse(stalled_migration(MIGRATION * 12 + tail))

    def test_exhausted(self):
        with patch('subprocess.run', side_effect=[self.stall, None, self.stall]) as run:
            with self.assertRaises(SystemExit):
                boot(DEVICE)
            self.assertEqual(run.call_args_list, [self.ready, self.shutdown, self.ready])

    def test_other_timeout(self):
        for output in (None, MIGRATION, MIGRATION * 12 + b'Status=4,\nStatus=4,'):
            with patch('subprocess.run', side_effect=subprocess.TimeoutExpired('bootstatus', 300, output=output)) as run:
                with self.assertRaises(SystemExit):
                    boot(DEVICE)
                self.assertEqual(run.call_args_list, [self.ready])

    def test_foreign_device(self):
        with patch('subprocess.run') as run:
            with self.assertRaises(ValueError):
                boot('booted')
            with patch.dict(os.environ, UNIKIT_CI_SIM_SET='/other/devices'):
                with self.assertRaises(ValueError):
                    boot(DEVICE)
            run.assert_not_called()


if __name__ == '__main__':
    unittest.main()
