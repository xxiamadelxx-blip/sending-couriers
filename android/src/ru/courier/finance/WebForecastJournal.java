package ru.courier.finance;

import android.content.ContentValues;
import android.database.Cursor;
import android.database.sqlite.SQLiteDatabase;
import java.util.HashSet;
import java.util.Set;
import org.json.JSONArray;
import org.json.JSONObject;

/** SQLite ledger for records issued by the bundled count engine. Existing IDs are immutable. */
final class WebForecastJournal {
    private WebForecastJournal() {}

    static void append(SQLiteDatabase db,JSONObject forecast) throws Exception {
        if(forecast==null)return;
        Set<String> issued=ids(db,"forecast_snapshots");
        JSONArray snapshots=forecast.optJSONArray("snapshots");
        if(snapshots!=null)for(int i=0;i<snapshots.length();i++) {
            JSONObject s=snapshots.getJSONObject(i);
            String id=s.getString("id");
            if(issued.contains(id))continue;
            ContentValues row=new ContentValues();
            row.put("id",id);
            row.put("target_date",s.getString("date"));
            row.put("created_at",s.getString("createdAt"));
            row.put("model_version",s.optString("modelVersion","legacy-web"));
            row.put("training_cutoff",s.getString("trainingCutoff"));
            row.put("confidence",s.optString("confidence"));
            integer(row,"center_orders",s,"central");
            integer(row,"lower_orders",s,"lower");
            integer(row,"upper_orders",s,"upper");
            integer(row,"baseline_orders",s,"baseline");
            integer(row,"comparable_n",s,"comparableN");
            row.put("payload_json",s.toString());
            db.insertOrThrow("forecast_snapshots",null,row);
            issued.add(id);
        }
        JSONArray evaluations=forecast.optJSONArray("evaluations");
        if(evaluations==null||evaluations.length()==0)return;
        Set<String> scored=ids(db,"forecast_evaluations");
        for(int i=0;i<evaluations.length();i++) {
            JSONObject e=evaluations.getJSONObject(i);
            String id=e.getString("id"),forecastId=e.getString("forecastId");
            if(scored.contains(id)||!issued.contains(forecastId))continue;
            ContentValues row=new ContentValues();
            row.put("id",id);
            row.put("forecast_id",forecastId);
            row.put("fact_revision",String.valueOf(e.get("factRevision")));
            row.put("evaluated_at",e.getString("evaluatedAt"));
            integer(row,"factual_orders",e,"fact");
            integer(row,"signed_error",e,"signedError");
            integer(row,"absolute_error",e,"absoluteError");
            if(e.has("covered")&&!e.isNull("covered"))row.put("interval_covers_fact",e.getBoolean("covered")?1:0);
            row.put("payload_json",e.toString());
            db.insertOrThrow("forecast_evaluations",null,row);
            scored.add(id);
        }
    }

    private static void integer(ContentValues row,String column,JSONObject source,String key) throws Exception {
        if(source.has(key)&&!source.isNull(key))row.put(column,source.getInt(key));
    }

    private static Set<String> ids(SQLiteDatabase db,String table) {
        Set<String> out=new HashSet<>();
        try(Cursor c=db.query(table,new String[]{"id"},null,null,null,null,null)) {
            while(c.moveToNext())out.add(c.getString(0));
        }
        return out;
    }

    static JSONArray read(SQLiteDatabase db,String table,String order) throws Exception {
        JSONArray rows=new JSONArray();
        try(Cursor c=db.query(table,new String[]{"id","payload_json"},"payload_json IS NOT NULL",null,null,null,order)) {
            while(c.moveToNext()) {
                JSONObject payload=new JSONObject(c.getString(1));
                // A former native producer stored metadata, not a Web journal row.
                if(c.getString(0).equals(payload.optString("id")))rows.put(payload);
            }
        }
        return rows;
    }
}
