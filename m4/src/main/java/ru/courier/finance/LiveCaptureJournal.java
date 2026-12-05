package ru.courier.finance;

import android.content.Context;
import android.util.AtomicFile;
import org.json.JSONObject;
import java.io.File;
import java.io.FileOutputStream;
import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.util.Arrays;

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

    static void write(Context context, JSONObject snapshot) throws IOException {
        write(context,snapshot,false);
    }

    static synchronized void write(Context context, JSONObject snapshot, boolean verify) throws IOException {
        AtomicFile file = file(context);
        byte[] expected=snapshot.toString().getBytes(StandardCharsets.UTF_8);
        FileOutputStream stream = file.startWrite();
        try {
            stream.write(expected);
            if (verify) stream.getFD().sync();
            file.finishWrite(stream);
        } catch (IOException failure) {
            file.failWrite(stream);
            throw failure;
        }
        // AtomicFile.finishWrite does not report every rename/sync failure.
        // Confirm this snapshot before showing the success indicator.
        if (verify && !Arrays.equals(expected,file.readFully()))
            throw new IOException("Capture journal did not persist the verified snapshot");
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
