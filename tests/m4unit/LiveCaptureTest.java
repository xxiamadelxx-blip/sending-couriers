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

    private static YandexScreenParser.Candidate fields(String... pairs) {
        java.util.List<YandexScreenParser.Field> values = new java.util.ArrayList<>();
        for (int i=0;i<pairs.length;i+=2)
            values.add(new YandexScreenParser.Field(pairs[i],"text",pairs[i+1]));
        return new YandexScreenParser.Candidate("ORDER_DETAIL",.92f,values);
    }

    private static YandexScreenParser.Candidate strongFocus() {
        return fields("order_number","123456-10001","order_number_confidence","91",
                "status","COMPLETED","started_at","2026-10-29T12:00",
                "completed_at","2026-10-29T12:20","time_pair_confidence","87");
    }

    @Test public void rereadTargetsOneCardEvenIfFullScreenMissesItsFields() {
        assertTrue(LiveOrderReading.shouldFocus("Заказ\nИтого 100 ₽",null,"2026-10-29"));
        assertFalse(LiveOrderReading.shouldFocus("Заказы\nИтого 100 ₽",null,"2026-10-29"));
        assertFalse(LiveOrderReading.shouldFocus("Заказ",strongFocus(),"2026-10-29"));
        YandexScreenParser.Candidate missingId=fields("total_kopecks","10000",
                "status","COMPLETED","started_at","2026-10-29T12:00",
                "completed_at","2026-10-29T12:20","time_pair_confidence","91");
        assertTrue(LiveOrderReading.shouldFocus("Заказ",missingId,"2026-10-29"));
        YandexScreenParser.Candidate focused=strongFocus();
        assertSame(focused,LiveOrderReading.prefer(null,focused,"2026-10-29"));
    }

    @Test public void targetedPassRecoversSameCardAndCarriesOnlyItsPayments() {
        YandexScreenParser.Candidate primary=fields("order_number","123456-10001",
                "order_number_confidence","90","total_kopecks","10000");
        YandexScreenParser.Candidate ready=LiveOrderReading.prefer(primary,strongFocus(),"2026-10-29");
        assertNotSame(primary,ready);
        Map<String,String> evidence=LiveOrderCards.readFields(ready);
        assertEquals("10000",evidence.get("total_kopecks"));
        assertEquals("2026-10-29T12:20",evidence.get("completed_at"));
        YandexScreenParser.Candidate anotherId=fields("order_number","123456-10002",
                "order_number_confidence","90","total_kopecks","10000");
        assertSame(anotherId,LiveOrderReading.prefer(anotherId,strongFocus(),"2026-10-29"));
    }

    @Test public void focusedReadingDoesNotInventTimesOrBypassThresholdAndDate() {
        YandexScreenParser.Candidate primary=fields("total_kopecks","10000");
        YandexScreenParser.Candidate uncertain=fields("order_number","123456-10001",
                "order_number_confidence","91","status","COMPLETED","started_at","2026-10-29T12:00",
                "completed_at","2026-10-29T12:20","time_pair_confidence","79");
        assertSame(primary,LiveOrderReading.prefer(primary,uncertain,"2026-10-29"));
        assertSame(primary,LiveOrderReading.prefer(primary,strongFocus(),"2026-10-30"));
        YandexScreenParser.Candidate cancelled=fields("status","CANCELLED");
        assertSame(cancelled,LiveOrderReading.prefer(cancelled,strongFocus(),"2026-10-29"));
        YandexScreenParser.Candidate differentTime=fields("started_at","2026-10-29T11:00",
                "completed_at","2026-10-29T12:20","time_pair_confidence","94");
        assertSame(differentTime,LiveOrderReading.prefer(differentTime,strongFocus(),"2026-10-29"));
    }

    @Test public void persistentBadgeMovesOnlyAfterVerifyingSavedCards() {
        LiveCaptureAck ack=new LiveCaptureAck();
        assertEquals(0,ack.savedCount());
        assertFalse(ack.needsVerification(0)); // incomplete result
        assertTrue(ack.needsVerification(1));
        assertFalse(ack.confirm(1,false)); // failed write or readback
        assertEquals(0,ack.savedCount());
        assertTrue(ack.confirm(1,true));
        assertFalse(ack.confirm(1,true)); // duplicate frame
        assertEquals(1,ack.savedCount());  // still visible through changes of screen and ticks
        assertTrue(ack.confirm(2,true));
        assertEquals(2,ack.savedCount());
        assertFalse(ack.confirm(1,true)); // verified conflict invalidated a previously complete card
        assertEquals(1,ack.savedCount());
    }

    @Test public void detectsDarkBackgroundWithoutRequiringEverySampleToBeBlack() {
        assertTrue(LiveOrderReading.darkBackground(0,8,2,245,0,1,25,250));
        assertFalse(LiveOrderReading.darkBackground(0,250,255,255,180,245,230,30));
        assertFalse(LiveOrderReading.darkBackground());
    }

    @Test public void darkFastPassNeedsIdentityAndTimesButNotAPayment() {
        YandexScreenParser.Candidate noPayment=strongFocus();
        assertSame(noPayment,LiveOrderReading.fastDarkCard(noPayment,"2026-10-29"));
        assertNull(LiveOrderReading.fastDarkCard(noPayment,"2026-10-30"));
        assertNull(LiveOrderReading.fastDarkCard(fields("total_kopecks","12500"),"2026-10-29"));
        YandexScreenParser.Candidate complete=fields("order_number","123456-10001",
                "order_number_confidence","91","status","COMPLETED","started_at","2026-10-29T12:00",
                "completed_at","2026-10-29T12:20","time_pair_confidence","87","total_kopecks","12500");
        assertSame(complete,LiveOrderReading.fastDarkCard(complete,"2026-10-29"));
        assertNull(LiveOrderReading.fastDarkCard(complete,"2026-10-30"));
    }
}
