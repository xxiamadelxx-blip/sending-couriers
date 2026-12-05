package ru.courier.finance;

/** One OCR job at a time; the latest screen must settle before being recognized. */
final class LiveFrameGate {
    static final long SETTLE_MS = 400, RETRY_MS = 1800;
    private int[] scene;

    boolean newScene(int[] sample) {
        if (scene != null && !changed(scene,sample)) return false;
        scene=sample;
        return true;
    }

    void reset() { scene=null; }

    private static boolean changed(int[] prior, int[] sample) {
        int count=0;
        for (int i=0; i<sample.length; i++) {
            if (Math.abs(prior[i]-sample[i])>18 && ++count>=8) return true;
        }
        return false;
    }
}
