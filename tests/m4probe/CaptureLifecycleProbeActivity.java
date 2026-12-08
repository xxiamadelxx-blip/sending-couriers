package ru.courier.finance;

import android.app.Activity;
import android.content.Intent;
import android.os.Bundle;
import android.widget.TextView;

/** Debug-only blank target for actual Android overlay and projection consent. */
public final class CaptureLifecycleProbeActivity extends Activity {
    @Override public void onCreate(Bundle state) {
        super.onCreate(state);
        TextView blank=new TextView(this);
        blank.setText("M4 blank live-capture target");
        setContentView(blank);
        if (state==null && !LiveCaptureService.busy)
            startActivity(new Intent(this,LiveCapturePermissionActivity.class)
                    .putExtra(LiveCaptureService.SLOT,"2025-lock-probe")
                    .putExtra(LiveCaptureService.DATE,"2025-01-02"));
    }
}
