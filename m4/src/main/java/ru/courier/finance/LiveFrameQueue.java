package ru.courier.finance;

import java.util.ArrayDeque;

/** Bounded handoff from the capture thread to a single OCR reader. */
final class LiveFrameQueue<T> {
    static final class Offer<T> {
        final boolean start;
        final T dropped;
        Offer(boolean start,T dropped) {
            this.start=start;
            this.dropped=dropped;
        }
    }

    private final int limit;
    private final ArrayDeque<T> pending=new ArrayDeque<>();
    private boolean reading;

    LiveFrameQueue(int limit) {
        if (limit<1) throw new IllegalArgumentException("Positive queue limit required");
        this.limit=limit;
    }

    synchronized Offer<T> offer(T frame) {
        T dropped=pending.size()==limit?pending.removeFirst():null;
        pending.addLast(frame);
        boolean start=!reading;
        reading=true;
        return new Offer<>(start,dropped);
    }

    synchronized T take() {
        T frame=pending.pollFirst();
        if (frame==null) reading=false;
        return frame;
    }
}
