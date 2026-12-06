"""Translate a displayed forecast plan into deterministic slider controls."""
from decimal import Decimal, InvalidOperation


def adjustment_controls(current, target, step=Decimal('0.5')):
    """Return 30-minute button labels needed to reach target from current.

    Read current from the Android accessibility tree before using this helper;
    the app's saved/default plan can vary between clean installs and updates.
    """
    try:
        current = Decimal(str(current))
        target = Decimal(str(target))
        step = Decimal(str(step))
    except (InvalidOperation, ValueError) as error:
        raise ValueError('Forecast plan hours must be numeric') from error
    if not current.is_finite() or not target.is_finite() or not step.is_finite() or step <= 0:
        raise ValueError('Forecast plan hours must be finite and step must be positive')
    delta = target - current
    count = delta / step
    if count != count.to_integral_value():
        raise ValueError('Target cannot be reached with the forecast slider step')
    control = 'Активные часы: плюс 30 минут' if delta > 0 else 'Активные часы: минус 30 минут'
    return [control] * abs(int(count))
