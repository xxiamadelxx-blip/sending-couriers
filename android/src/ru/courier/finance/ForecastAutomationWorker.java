package ru.courier.finance;

import android.content.Context;
import android.content.SharedPreferences;

import androidx.work.Data;
import androidx.work.Worker;
import androidx.work.WorkerParameters;

/** Recovers the already-issued WebView journal after interruptions. Does not issue a competing forecast. */
public final class ForecastAutomationWorker extends Worker {
    public static final String KEY_MODE="forecast_mode";
    public static final String MODE_DAILY="DAILY";
    public static final String MODE_EVALUATE="EVALUATE";

    public ForecastAutomationWorker(Context context,WorkerParameters parameters) { super(context,parameters); }

    @Override public Result doWork() {
        Context context=getApplicationContext();
        SharedPreferences preferences=context.getSharedPreferences("courier_finance",Context.MODE_PRIVATE);
        try (CourierDatabase store=new CourierDatabase(context)) {
            String backup=preferences.getString("state","");
            String raw=preferences.getBoolean("m2_sqlite_primary",false)?store.readVerifiedState():backup;
            if(raw==null||raw.isEmpty())raw=backup;
            store.mirrorForecastJournal(raw);
            return Result.success();
        } catch(Exception failure) {
            if(isStopped())return Result.retry();
            return Result.failure(new Data.Builder().putString("error",failure.getClass().getSimpleName()).build());
        }
    }
}
