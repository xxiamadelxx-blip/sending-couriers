"""Accessibility tree parsing helpers used by the Android UI audit."""
import unittest
import xml.etree.ElementTree as ET

from qa.a11y_layout_matrix import edit_text_value


class EditTextValueTests(unittest.TestCase):
    def value(self, text):
        return edit_text_value(ET.Element('node', {'text': text}))

    def test_strips_android_localized_hint_after_number(self):
        self.assertEqual(self.value('0, Дополнительные заказы'), '0')
        self.assertEqual(self.value('1, Дополнительные заказы'), '1')

    def test_preserves_time_and_decimal_comma(self):
        self.assertEqual(self.value('0:30'), '0:30')
        self.assertEqual(self.value('2,5'), '2,5')

    def test_empty_edit_text_is_empty(self):
        self.assertEqual(self.value(''), '')


if __name__ == '__main__':
    unittest.main()
