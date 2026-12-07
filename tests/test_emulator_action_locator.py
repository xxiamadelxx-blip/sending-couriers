import unittest
import xml.etree.ElementTree as ET

from qa.emulator_smoke import find_action_node


class EmulatorActionLocatorTest(unittest.TestCase):
    def tree(self, nodes):
        return ET.fromstring("<hierarchy>" + "".join(nodes) + "</hierarchy>")

    def test_matches_visible_button_title_when_android_flattens_subtitle(self):
        root = self.tree([
            '<node text="Импорт JSON Восстановить записи из копии" '
            'content-desc="" clickable="true" bounds="[0,0][300,120]" />'
        ])
        self.assertEqual(find_action_node(root, "Импорт JSON").get("text"),
                         "Импорт JSON Восстановить записи из копии")

    def test_exact_action_label_wins_over_compound_candidate(self):
        root = self.tree([
            '<node text="Прогноз заказов" content-desc="" clickable="true" />',
            '<node text="Прогноз" content-desc="" clickable="true" />',
        ])
        self.assertEqual(find_action_node(root, "Прогноз").get("text"), "Прогноз")

    def test_title_prefix_requires_a_word_boundary(self):
        root = self.tree([
            '<node text="Прогнозирование" content-desc="" clickable="true" />',
        ])
        self.assertIsNone(find_action_node(root, "Прогноз"))

    def test_non_actionable_text_is_not_selected(self):
        root = self.tree([
            '<node text="Резервная копия JSON Все записи для восстановления" '
            'content-desc="" clickable="false" />',
        ])
        self.assertIsNone(find_action_node(root, "Резервная копия JSON"))


if __name__ == "__main__":
    unittest.main()
