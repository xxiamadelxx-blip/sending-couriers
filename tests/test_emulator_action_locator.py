import unittest
import xml.etree.ElementTree as ET
from unittest.mock import patch

from qa.emulator_smoke import find_action_node, wait_node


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
            '<node text="Прогноз заказов" content-desc="" clickable="true" bounds="[0,0][100,50]" />',
            '<node text="Прогноз" content-desc="" clickable="true" bounds="[0,0][100,50]" />',
        ])
        self.assertEqual(find_action_node(root, "Прогноз").get("text"), "Прогноз")

    def test_title_prefix_requires_a_word_boundary(self):
        root = self.tree([
            '<node text="Прогнозирование" content-desc="" clickable="true" bounds="[0,0][100,50]" />',
        ])
        self.assertIsNone(find_action_node(root, "Прогноз"))

    def test_matches_visible_period_button_with_colon_appended_selection(self):
        root = self.tree([
            '<node text="Выбрать расчётный период: 27 нояб. — 10 дек. 2026" '
            'content-desc="" clickable="true" bounds="[12,20][312,68]" />',
        ])
        self.assertEqual(find_action_node(root, "Выбрать расчётный период").get("bounds"),
                         "[12,20][312,68]")

    def test_non_actionable_text_is_not_selected(self):
        root = self.tree([
            '<node text="Резервная копия JSON Все записи для восстановления" '
            'content-desc="" clickable="false" />',
        ])
        self.assertIsNone(find_action_node(root, "Резервная копия JSON"))

    def test_matches_visible_text_child_when_android_flattens_title_and_subtitle(self):
        root = self.tree([
            '<node text="Резервная копия JSON Все записи для восстановления" '
            'content-desc="" clickable="false" bounds="[12,20][312,88]" />',
        ])
        self.assertEqual(find_action_node(root, "Резервная копия JSON").get("bounds"),
                         "[12,20][312,88]")

    def test_ignores_zero_bounds_flattened_text(self):
        root = self.tree([
            '<node text="Резервная копия JSON Все записи для восстановления" '
            'content-desc="" clickable="false" bounds="[0,0][0,0]" />',
        ])
        self.assertIsNone(find_action_node(root, "Резервная копия JSON"))

    def test_skips_hidden_exact_clickable_when_visible_action_is_available(self):
        root = self.tree([
            '<node text="Резервная копия JSON" clickable="true" bounds="[0,0][0,0]" />',
            '<node text="Резервная копия JSON Все записи для восстановления" '
            'clickable="true" bounds="[12,20][312,88]" />',
        ])
        self.assertEqual(find_action_node(root, "Резервная копия JSON").get("bounds"),
                         "[12,20][312,88]")

    def test_wait_node_matches_flattened_visible_action_name(self):
        root = self.tree([
            '<node text="Резервная копия JSON Все записи для восстановления ›" '
            'clickable="true" bounds="[12,20][312,88]" />',
        ])
        with patch("qa.emulator_smoke.dump", return_value=root), \
                patch("qa.emulator_smoke.time.monotonic", return_value=0):
            result, node = wait_node("Резервная копия JSON", seconds=1)

        self.assertIs(result, root)
        self.assertIn("Все записи для восстановления", node.get("text"))


if __name__ == "__main__":
    unittest.main()
