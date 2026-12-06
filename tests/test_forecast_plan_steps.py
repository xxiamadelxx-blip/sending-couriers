import unittest

from qa.forecast_plan_steps import adjustment_controls


class ForecastPlanAdjustmentTests(unittest.TestCase):
    def test_sets_target_from_a_lower_displayed_value(self):
        self.assertEqual(adjustment_controls(4, 6.5), [
            'Активные часы: плюс 30 минут',
        ] * 5)

    def test_sets_target_from_a_higher_displayed_value(self):
        self.assertEqual(adjustment_controls(8, 6.5), [
            'Активные часы: минус 30 минут',
        ] * 3)

    def test_rejects_values_not_reachable_by_half_hour_controls(self):
        with self.assertRaises(ValueError):
            adjustment_controls(4.25, 6.5)


if __name__ == '__main__':
    unittest.main()
