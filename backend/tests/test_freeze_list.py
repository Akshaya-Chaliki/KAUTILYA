"""Tests for freeze-list priority scoring and recovery computation."""

import pytest

from kautilya.recovery.balances import compute_balances, recovery_summary
from kautilya.recovery.freeze_list import compute_freeze_list, what_if


class TestRecovery:
    """Recovery-amount tests."""

    def test_total_recoverable(self, demo_transactions, victims, offramps):
        """Expected M = 1 300 000."""
        result = recovery_summary(demo_transactions, victims, offramps)
        assert result.total_recoverable == 1_300_000

    def test_recovery_share(self, demo_transactions, victims, offramps):
        """Expected share ≈ 0.419."""
        result = recovery_summary(demo_transactions, victims, offramps)
        assert result.recovery_share == pytest.approx(0.419, abs=0.001)

    def test_victim_loss(self, demo_transactions, victims, offramps):
        """Total victim loss should be 3 100 000."""
        result = recovery_summary(demo_transactions, victims, offramps)
        assert result.total_victim_loss == 3_100_000


class TestFreezeList:
    """Freeze-list ordering and priority tests."""

    @pytest.fixture()
    def freeze_entries(self, demo_transactions):
        """Build the freeze list with the specified risk map."""
        balances = compute_balances(demo_transactions)
        risk_map = {
            "Z": 94, "CO_Y": 82, "CO_X": 85,
            "A1": 96, "A3": 88, "A4": 84,
        }
        return compute_freeze_list(balances, risk_map)

    def test_entry_count(self, freeze_entries):
        """6 accounts with positive balance and a risk entry."""
        assert len(freeze_entries) == 6

    def test_order(self, freeze_entries):
        """Expected order: Z, CO_Y, CO_X, A1, A3, A4."""
        order = [e.account_id for e in freeze_entries]
        assert order == ["Z", "CO_Y", "CO_X", "A1", "A3", "A4"]

    def test_z_priority(self, freeze_entries):
        """Z: 450 000 × 94 / 100 = 423 000."""
        assert freeze_entries[0].priority == pytest.approx(423_000)

    def test_co_y_priority(self, freeze_entries):
        """CO_Y: 400 000 × 82 / 100 = 328 000."""
        assert freeze_entries[1].priority == pytest.approx(328_000)

    def test_co_x_priority(self, freeze_entries):
        """CO_X: 300 000 × 85 / 100 = 255 000."""
        assert freeze_entries[2].priority == pytest.approx(255_000)

    def test_a1_priority(self, freeze_entries):
        """A1: 50 000 × 96 / 100 = 48 000."""
        assert freeze_entries[3].priority == pytest.approx(48_000)

    def test_a3_priority(self, freeze_entries):
        """A3: 50 000 × 88 / 100 = 44 000."""
        assert freeze_entries[4].priority == pytest.approx(44_000)

    def test_a4_priority(self, freeze_entries):
        """A4: 50 000 × 84 / 100 = 42 000."""
        assert freeze_entries[5].priority == pytest.approx(42_000)


class TestWhatIfStub:
    """The what_if simulator is a TODO stub."""

    def test_raises(self):
        with pytest.raises(NotImplementedError):
            what_if("Z", 10.0)


class TestWhatIfSimulator:
    """Verify what-if freeze propagation and balance decay simulator."""

    def test_immediate_freeze_saves_maximum(self, demo_transactions):
        """Freezing mules immediately at T0 traps all funds before forwarding."""
        rec = what_if(demo_transactions, ["A1", "A2", "A3", "A4"], minutes_delay=0.0)
        assert rec == 3_100_000
        assert isinstance(rec, int)

    def test_balance_decays_with_delay(self, demo_transactions):
        """Delayed freeze allows funds to forward downstream, reducing recoverable balance."""
        rec_imm = what_if(demo_transactions, "A1", minutes_delay=0.0)
        rec_delayed = what_if(demo_transactions, "A1", minutes_delay=45.0)
        rec_late = what_if(demo_transactions, "A1", minutes_delay=360.0)

        assert rec_imm > rec_delayed
        assert rec_delayed >= rec_late

    def test_freeze_control_blocks_offramp(self, demo_transactions):
        """Freezing Z before 16:30 blocks the 1.8M off-ramp transaction."""
        rec = what_if(demo_transactions, "Z", minutes_delay=0.0)
        # Z outflow of 1.8M is blocked; full 3.1M remains in intermediaries
        assert rec == 3_100_000

