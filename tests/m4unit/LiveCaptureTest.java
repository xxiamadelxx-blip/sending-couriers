package ru.courier.finance;

import org.junit.Test;
import java.util.Arrays;
import java.util.Map;
import static org.junit.Assert.*;

public class LiveCaptureTest {
    @Test public void repeatedFramesAndSmallOverlayChangesDoNotRestartRecognition() {
        LiveFrameGate gate = new LiveFrameGate();
        int[] sample = new int[24];
        Arrays.fill(sample, 80);
        assertTrue(gate.newScene(sample));
        assertFalse(gate.newScene(sample.clone()));
        int[] clock = sample.clone();
        Arrays.fill(clock, 0, 3, 180);
        assertFalse(gate.newScene(clock));
        int[] moved = sample.clone();
        Arrays.fill(moved, 0, 8, 180);
        assertTrue(gate.newScene(moved));
        assertFalse(gate.newScene(moved.clone()));
        gate.reset();
        assertTrue(gate.newScene(moved));
    }

    @Test public void strictParserDoesNotInferAcceptanceFromUnlabelledDate() {
        String text = "Номер заказа: 123456-10001\nСтатус: Завершён\n29.10.2026 12:00\nЗавершение: 29.10.2026 12:20";
        Map<String,String> values = LiveOrderCards.readFields(YandexScreenParser.liveOrderDetail(text, ""));
        assertEquals("123456-10001", values.get("order_number"));
        assertFalse(values.containsKey("started_at"));
        assertEquals("2026-10-29T12:20", values.get("completed_at"));
    }
    @Test public void liveStatusIsExplicitAndCanCarryDisplayedPayments() {
        String card = "Номер заказа: 123456-10001\nНачало: 29.10.2026 12:00\nЗавершение: 29.10.2026 12:20"
                + "\nИтого: 250 ₽\nЧаевые: 25 ₽\nДоплата: 50 ₽";
        Map<String,String> waiting = LiveOrderCards.readFields(YandexScreenParser.liveOrderDetail(card+"\nСтатус: Не завершён", ""));
        assertNull(waiting.get("status"));
        Map<String,String> completed = LiveOrderCards.readFields(YandexScreenParser.liveOrderDetail(card+"\nСтатус: Завершён", ""));
        assertEquals("COMPLETED", completed.get("status"));
        assertEquals("25000", completed.get("total_kopecks"));
        assertEquals("2500", completed.get("tips_kopecks"));
        assertEquals("5000", completed.get("bonus_kopecks"));
    }
}
