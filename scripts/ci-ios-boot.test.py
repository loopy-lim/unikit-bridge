import io
import os
import runpy
import subprocess
import unittest
from pathlib import Path
from tempfile import TemporaryDirectory
from unittest.mock import ANY, call, patch


helper = runpy.run_path(str(Path(__file__).with_name('ci-ios-boot.py')))
boot = helper['boot']
stalled_migration = helper['stalled_migration']
DEVICE = 'B076110A-F435-4846-A560-BBB0FB201503'
MIGRATION = b'Status=2, isTerminal=NO\nWaiting on Data Migration\nReason:Running plugin com.apple.addressbook.migrator (AddressBookLegacy.migrator)\n'
LOCATION = b'Status=2, isTerminal=NO, Elapsed=02:58.\n\tWaiting on Data Migration\n\t\tReason:Running plugin com.apple.locationd.migrator (CoreLocationMigrator.migrator)\n\t\tMigration Elapsed:02:53 seconds\n'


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
        self.diagnostic = call(
            [*self.simctl, 'spawn', DEVICE, 'log', 'show', '--last', '1m',
             '--style', 'compact', '--predicate', ANY],
            stdout=ANY, stderr=subprocess.DEVNULL, check=True, timeout=10,
        )
        self.stall = subprocess.TimeoutExpired('bootstatus', 300, output=MIGRATION * 12)
        self.success = subprocess.CompletedProcess('bootstatus', 0, stdout=b'Finished\n')

    def test_recover(self):
        with patch('subprocess.run', side_effect=[self.stall, OSError(), None, self.success]) as run:
            boot(DEVICE)
            self.assertEqual(run.call_args_list, [self.ready, self.diagnostic, self.shutdown, self.ready])

    def test_migration_must_stay_on_the_same_plugin(self):
        self.assertFalse(stalled_migration(MIGRATION * 9 + LOCATION))
        self.assertFalse(stalled_migration(LOCATION * 10 + MIGRATION))
        self.assertFalse(stalled_migration(LOCATION * 10 + b'Status=4, isTerminal=NO\n'))
        self.assertFalse(stalled_migration(LOCATION * 10 + MIGRATION.split(b'Legacy')[0]))
        self.assertTrue(stalled_migration(LOCATION * 10 + LOCATION.split(b'CoreLocation')[0]))
        self.assertTrue(stalled_migration(LOCATION * 10))

    def test_diagnostic_prints_only_aggregate_counts(self):
        def log_show(command, *, stdout, **kwargs):
            stdout.write(b'SpringBoard[40:80] secret Domain=NSOSStatusErrorDomain Code=-25308\n')
            stdout.write(b'contactsd[41:81] Domain=private Code=555\n')

        with patch('subprocess.run', side_effect=log_show) as run, patch('sys.stdout', new=io.StringIO()) as output:
            helper['report_boot_errors'](self.simctl, DEVICE)
            self.assertEqual(run.call_args_list, [self.diagnostic])
            self.assertIn("'SpringBoard': 1", output.getvalue())
            self.assertIn('NSOSStatusErrorDomain:-25308', output.getvalue())
            self.assertNotRegex(output.getvalue(), 'secret|private|555|40:80')

    def test_diagnostic_discards_incomplete_final_line_at_sample_limit(self):
        def log_show(command, *, stdout, **kwargs):
            prefix = b'SpringBoard[1:2] Domain=NSOSStatusErrorDomain Code=-253'
            stdout.write(b'contactsd[3:4] Domain=CNErrorDomain Code=12\n')
            stdout.seek(2 * 1024 * 1024 - len(prefix) - 1)
            stdout.write(b'\n' + prefix + b'08\n')

        with patch('subprocess.run', side_effect=log_show), patch('sys.stdout', new=io.StringIO()) as output:
            helper['report_boot_errors'](self.simctl, DEVICE)
            self.assertIn('CNErrorDomain:12', output.getvalue())
            self.assertIn("'SpringBoard': 0", output.getvalue())
            self.assertNotIn('NSOSStatusErrorDomain', output.getvalue())

    def test_slow_system_app_start_finishes_without_restart(self):
        def slow_boot(command, *, timeout, **kwargs):
            if timeout < 265:
                raise subprocess.TimeoutExpired(command, timeout, output=b'Status=4, isTerminal=NO\nWaiting on System App\n')
            return self.success

        with patch('subprocess.run', side_effect=slow_boot) as run:
            boot(DEVICE)
            self.assertEqual(run.call_args_list, [self.ready])

    def test_late_system_app_transition_keeps_the_same_boot(self):
        system_app = b'Status=4, isTerminal=NO, Elapsed=04:59.\n\tWaiting on System App\n'
        late = subprocess.TimeoutExpired('bootstatus', 300, output=MIGRATION * 12 + system_app * 11)
        follow = call([*self.simctl, 'bootstatus', DEVICE], stdout=subprocess.PIPE, stderr=subprocess.STDOUT, timeout=120)
        with patch('subprocess.run', side_effect=[late, self.success]) as run:
            boot(DEVICE)
            self.assertEqual(run.call_args_list, [self.ready, follow])
        expired = subprocess.TimeoutExpired('bootstatus', 120, output=MIGRATION * 12)
        with patch('subprocess.run', side_effect=[late, expired, None]) as run:
            with self.assertRaises(SystemExit):
                boot(DEVICE)
            self.assertEqual(run.call_args_list, [self.ready, follow, self.diagnostic])
        with patch('subprocess.run', side_effect=[late, subprocess.CompletedProcess('bootstatus', 1, stdout=b'')]) as run:
            with self.assertRaises(subprocess.CalledProcessError):
                boot(DEVICE)
            self.assertEqual(run.call_args_list, [self.ready, follow])

    def test_late_transition_with_partial_final_status(self):
        ready = MIGRATION + b'Status=4, isTerminal=NO\nWaiting on System App\n' * 10
        for tail in (b'Status=4, isTerminal=NO\n', b'Status=4, isTerminal=NO\n\tWaiting on Sy'):
            late = subprocess.TimeoutExpired('bootstatus', 300, output=ready + tail)
            with patch('subprocess.run', side_effect=[late, self.success]) as run:
                boot(DEVICE)
                self.assertEqual(run.call_count, 2)
                self.assertEqual(run.call_args.args[0], [*self.simctl, 'bootstatus', DEVICE])
        for tail in (b'Status=3,', b'Status=4, isTerminal=NO\nWaiting on Other Service'):
            other = subprocess.TimeoutExpired('bootstatus', 300, output=ready + tail)
            with patch('subprocess.run', side_effect=[other, None]) as run:
                with self.assertRaises(SystemExit):
                    boot(DEVICE)
                self.assertEqual(run.call_args_list, [self.ready, self.diagnostic])

    def test_no_extension_for_stuck_system_app_or_second_boot(self):
        system_app = b'Status=4, isTerminal=NO\nWaiting on System App\n'
        stuck = subprocess.TimeoutExpired('bootstatus', 300, output=MIGRATION + system_app * 90)
        late = subprocess.TimeoutExpired('bootstatus', 300, output=MIGRATION + system_app * 11)
        with patch('subprocess.run', side_effect=[stuck, None]) as run:
            with self.assertRaises(SystemExit):
                boot(DEVICE)
            self.assertEqual(run.call_args_list, [self.ready, self.diagnostic])
        with patch('subprocess.run', side_effect=[self.stall, None, None, late, None]) as run:
            with self.assertRaises(SystemExit):
                boot(DEVICE)
            self.assertEqual(run.call_args_list, [self.ready, self.diagnostic, self.shutdown, self.ready, self.diagnostic])

    def test_partial_last_sample(self):
        partial = b'Status=2, isTerminal=NO\nWaiting on Data Migration\n'
        for tail in (partial, partial + b'Reason:Running plugin com.apple.addressbook.'):
            self.assertTrue(stalled_migration(MIGRATION * 10 + tail))
            self.assertFalse(stalled_migration(MIGRATION * 9 + tail))
        for tail in (b'Status=4,', partial + b'Reason:Running plugin com.apple.other'):
            self.assertFalse(stalled_migration(MIGRATION * 12 + tail))

    def test_exhausted(self):
        with patch('subprocess.run', side_effect=[self.stall, None, None, self.stall, None]) as run:
            with self.assertRaises(SystemExit):
                boot(DEVICE)
            self.assertEqual(run.call_args_list, [self.ready, self.diagnostic, self.shutdown, self.ready, self.diagnostic])

    def test_other_timeout(self):
        for output in (None, MIGRATION, MIGRATION * 12 + b'Status=4,\nStatus=4,'):
            with patch('subprocess.run', side_effect=subprocess.TimeoutExpired('bootstatus', 300, output=output)) as run:
                with self.assertRaises(SystemExit):
                    boot(DEVICE)
                self.assertEqual(run.call_args_list, [self.ready, self.diagnostic])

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
