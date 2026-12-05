package ru.courier.finance;

/** The visible count reflects the last verified journal write, not OCR frame changes. */
final class LiveCaptureAck {
    private volatile int savedCount;

    int savedCount() { return savedCount; }

    boolean needsVerification(int readyCount) { return readyCount != savedCount; }

    boolean confirm(int readyCount, boolean verifiedWrite) {
        if (!verifiedWrite || readyCount<0) return false;
        int previous=savedCount;
        savedCount=readyCount;
        return readyCount>previous;
    }
}
