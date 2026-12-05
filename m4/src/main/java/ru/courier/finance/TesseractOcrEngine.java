package ru.courier.finance;

import android.content.Context;
import android.graphics.Bitmap;
import android.content.res.AssetManager;

import com.googlecode.tesseract.android.TessBaseAPI;

import java.io.File;
import java.io.FileOutputStream;
import java.io.InputStream;

/** Bundled, network-free Russian + English OCR. All methods run off the UI thread. */
public final class TesseractOcrEngine implements AutoCloseable {
    public static final String VERSION = "tesseract4android-4.9.0-tessdata-fast-87416418-native-1608-hocr-focus-all7";
    private final TessBaseAPI engine;

    public TesseractOcrEngine(Context context) throws Exception {
        File dataRoot = new File(context.getFilesDir(), "m4-ocr");
        File tessdata = new File(dataRoot, "tessdata");
        if (!tessdata.isDirectory() && !tessdata.mkdirs()) throw new IllegalStateException("Cannot create OCR data directory");
        AssetManager assets = context.getAssets();
        copyModelIfMissing(assets, "tessdata/rus.traineddata", new File(tessdata, "rus.traineddata"));
        copyModelIfMissing(assets, "tessdata/eng.traineddata", new File(tessdata, "eng.traineddata"));
        engine = new TessBaseAPI();
        if (!engine.init(dataRoot.getAbsolutePath() + File.separator, "rus+eng", TessBaseAPI.OEM_LSTM_ONLY)) {
            engine.recycle();
            throw new IllegalStateException("Bundled Russian/English OCR models could not be loaded");
        }
        engine.setPageSegMode(TessBaseAPI.PageSegMode.PSM_AUTO);
    }

    private static void copyModelIfMissing(AssetManager assets, String asset, File target) throws Exception {
        if (target.isFile() && target.length() > 1_000_000L) return;
        File temp = new File(target.getParentFile(), target.getName() + ".tmp");
        try (InputStream input = assets.open(asset); FileOutputStream output = new FileOutputStream(temp)) {
            byte[] buffer = new byte[64 * 1024];
            int count;
            while ((count = input.read(buffer)) != -1) output.write(buffer, 0, count);
            output.getFD().sync();
        }
        if (temp.length() < 1_000_000L) {
            long copiedBytes = temp.length();
            temp.delete();
            throw new IllegalStateException("Bundled OCR model is incomplete: " + asset + " (" + copiedBytes + " bytes copied)");
        }
        if(target.exists() && !target.delete()) { temp.delete(); throw new IllegalStateException("Cannot replace incomplete OCR model: " + asset); }
        if(!temp.renameTo(target)) { temp.delete(); throw new IllegalStateException("Cannot install OCR model: " + asset); }
    }

    public synchronized Recognition recognize(Bitmap bitmap) {
        engine.setImage(bitmap);
        String text = engine.getUTF8Text();
        String hocr = engine.getHOCRText(0);
        float confidence = Math.max(0f, Math.min(1f, engine.meanConfidence() / 100f));
        return new Recognition(text == null ? "" : text.trim(), confidence, hocr == null ? "" : hocr);
    }

    /** A detail card is a compact two-column block; this segmentation keeps its labels beside the values. */
    public synchronized Recognition recognizeFocused(Bitmap bitmap) {
        engine.setPageSegMode(TessBaseAPI.PageSegMode.PSM_SINGLE_BLOCK);
        try { return recognize(bitmap); }
        finally { engine.setPageSegMode(TessBaseAPI.PageSegMode.PSM_AUTO); }
    }

    /** Retry only a plausible detail card and keep every pass on its original frame. */
    synchronized YandexScreenParser.Candidate recognizeLiveOrder(Bitmap frame, String date) {
        Recognition entire=recognize(frame);
        YandexScreenParser.Candidate primary=YandexScreenParser.liveOrderDetail(entire.text,entire.hocrText);
        if (!LiveOrderReading.shouldFocus(entire.text,primary,date)) return primary;

        // First pass removes the address, navigation and sticky footer. An
        // upper-card variant covers details moved by scrolling. Each retry
        // is capped by pixel count; no frame is retained for a delayed job.
        YandexScreenParser.Candidate chosen=focusedLiveOrder(frame,date,primary,.32f,.82f,2f);
        if (chosen!=primary) return chosen;
        return focusedLiveOrder(frame,date,primary,.08f,.87f,1.5f);
    }

    private YandexScreenParser.Candidate focusedLiveOrder(Bitmap frame, String date,
            YandexScreenParser.Candidate primary, float from, float to, float scale) {
        int y=Math.round(frame.getHeight()*from), bottom=Math.round(frame.getHeight()*to);
        if (bottom<=y) return primary;
        Bitmap region=Bitmap.createBitmap(frame,0,y,frame.getWidth(),bottom-y);
        Bitmap scaled=region;
        try {
            float bounded=Math.min(scale,(float)Math.sqrt(2_400_000d/((double)region.getWidth()*region.getHeight())));
            int width=Math.max(1,Math.round(region.getWidth()*bounded));
            int height=Math.max(1,Math.round(region.getHeight()*bounded));
            if (width!=region.getWidth() || height!=region.getHeight())
                scaled=Bitmap.createScaledBitmap(region,width,height,true);
            Recognition focus=recognizeFocused(scaled);
            return LiveOrderReading.prefer(primary,YandexScreenParser.liveOrderDetail(focus.text,focus.hocrText),date);
        } finally {
            if (scaled!=region) scaled.recycle();
            if (region!=frame) region.recycle();
        }
    }

    @Override public void close() { engine.recycle(); }

    public static final class Recognition {
        public final String text;
        public final float confidence;
        public final String hocrText;
        Recognition(String text, float confidence, String hocrText) {
            this.text = text; this.confidence = confidence; this.hocrText = hocrText;
        }
    }
}
