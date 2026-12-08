package ru.courier.finance;

import android.content.Context;
import android.util.AtomicFile;
import org.json.JSONArray;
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

    static synchronized boolean correct(Context context,String id,int index,String number,String start,String end)
            throws Exception {
        JSONObject snapshot=read(context);
        if (snapshot==null || !id.equals(snapshot.optString("id")) ||
                (LiveCaptureService.busy && !snapshot.optBoolean("finished"))) return false;
        if (!correctSnapshot(snapshot,index,number,start,end)) return false;
        write(context,snapshot,true);
        return true;
    }

    static boolean correctSnapshot(JSONObject snapshot,int index,String number,String start,String end) throws Exception {
        JSONArray cards=snapshot.optJSONArray("cards");
        if (cards==null || index<-1 || (index==-1?cards.length()>=LiveOrderCards.LIMIT:index>=cards.length())
                || number==null || !number.matches("[0-9]{1,40}(?:-[0-9]{4,40})?")
                || !clockString(start) || !clockString(end)) return false;
        String date=snapshot.optString("date");
        if (!LiveOrderCards.validTimePair(start,end,date)) return false;
        JSONObject previous=index==-1?new JSONObject():cards.optJSONObject(index);
        if (previous==null || "CANCELLED".equals(previous.optString("status"))) return false;
        String priorStart=previous.optString("startedAt");
        if (clockString(priorStart) && !priorStart.startsWith(date+"T")) return false;

        JSONObject corrected=new JSONObject(previous.toString());
        if (!number.equals(previous.optString("orderNumber")) || previous.optBoolean("conflict")) {
            for (String amount : new String[]{"totalKopecks","tipsKopecks","bonusKopecks"}) corrected.remove(amount);
        }
        corrected.put("orderNumber",number).put("startedAt",start).put("completedAt",end)
                .put("status","COMPLETED").put("manual",true);
        for (String flag : new String[]{"conflict","uncertainNumber","uncertainTimes"}) corrected.remove(flag);
        if (index==-1) cards.put(corrected);
        else cards.put(index,corrected);
        return true;
    }

    private static boolean clockString(String value) {
        return value!=null && value.matches("[0-9]{4}-[0-9]{2}-[0-9]{2}T[0-9]{2}:[0-9]{2}");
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
