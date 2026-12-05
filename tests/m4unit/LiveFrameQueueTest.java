package ru.courier.finance;

import org.junit.Test;
import static org.junit.Assert.*;

public final class LiveFrameQueueTest {
    @Test public void capturesNextSettledCardWhilePreviousFrameIsBeingRead() {
        LiveFrameQueue<String> queue=new LiveFrameQueue<>(3);
        assertTrue(queue.offer("first").start);
        assertEquals("first",queue.take());
        assertFalse(queue.offer("second").start);
        assertFalse(queue.offer("third").start);
        assertEquals("second",queue.take());
        assertEquals("third",queue.take());
        assertNull(queue.take());
        assertTrue(queue.offer("after idle").start);
    }

    @Test public void overflowDiscardsOnlyOldestWaitingFrameAndKeepsLastCard() {
        LiveFrameQueue<String> queue=new LiveFrameQueue<>(2);
        queue.offer("running");
        assertEquals("running",queue.take());
        assertNull(queue.offer("oldest waiting").dropped);
        queue.offer("next");
        LiveFrameQueue.Offer<String> latest=queue.offer("last");
        assertEquals("oldest waiting",latest.dropped);
        assertFalse(latest.start);
        assertEquals("next",queue.take());
        assertEquals("last",queue.take());
        assertNull(queue.take());
    }
}
