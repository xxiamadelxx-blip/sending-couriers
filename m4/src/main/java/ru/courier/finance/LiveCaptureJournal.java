package ru.courier.finance;

import android.content.Context;
import android.util.AtomicFile;
import org.json.JSONObject;
import java.io.File;
import java.io.FileOutputStream;
import java.io.IOException;
import java.nio.charset.StandardCharsets;

final class LiveCaptureJournal {
    private LiveCaptureJournal() { }

    private static AtomicFile file(Context context) {
        return new AtomicFile(new File(context.getNoBackupFilesDir(), "live-order-capture.json"));
    }

    static synchronized JSONObject read(Context context) throws Exception {
        AtomicFile file = file(context);
        try {
            byte[] data = file.readFully();
            if (data.length > 512_000) throw new IOException("Capture journal exceeds its limit");
            return new JSONObject(new String(data, StandardCharsets.UTF_8));
        } catch (java.io.FileNotFoundException missing) { return null; }
    }

    static synchronized void write(Context context, JSONObject snapshot) throws IOException {
        AtomicFile file = file(context);
        FileOutputStream stream = file.startWrite();
        try {
            stream.write(snapshot.toString().getBytes(StandardCharsets.UTF_8));
            file.finishWrite(stream);
        } catch (IOException failure) {
            file.failWrite(stream);
            throw failure;
        }
    }

    static synchronized boolean clear(Context context, String id) throws Exception {
        JSONObject snapshot = read(context);
        if (snapshot == null) return true;
        if (!id.equals(snapshot.optString("id"))) return false;
        AtomicFile file = file(context);
        file.delete();
        return !file.getBaseFile().exists();
    }
}
