package ru.courier.finance;

import android.app.Activity;
import android.app.AlertDialog;
import android.content.Intent;
import android.media.projection.MediaProjectionManager;
import android.net.Uri;
import android.os.Bundle;
import android.provider.Settings;

/** Keeps settings and projection consent separate from the WebView's saved form. */
public final class LiveCapturePermissionActivity extends Activity {
    private static final int OVERLAY = 1, PROJECTION = 2;
    private boolean awaitingConsent;

    @Override public void onCreate(Bundle state) {
        super.onCreate(state);
        awaitingConsent=state!=null && state.getBoolean("awaitingConsent");
        if (awaitingConsent) return;
        if (Settings.canDrawOverlays(this)) requestProjection();
        else new AlertDialog.Builder(this).setTitle("Плавающий виджет")
                .setMessage("Разрешите показ поверх других приложений для таймера и кнопки остановки захвата.")
                .setNegativeButton("Отмена",(dialog,which) -> finish())
                .setPositiveButton("Открыть разрешения",(dialog,which) -> {
                    try {
                        awaitingConsent=true;
                        startActivityForResult(new Intent(Settings.ACTION_MANAGE_OVERLAY_PERMISSION,
                                Uri.parse("package:"+getPackageName())),OVERLAY);
                    } catch (RuntimeException unavailable) { finish(); }
                })
                .setOnCancelListener(dialog -> finish()).show();
    }

    private void requestProjection() {
        new AlertDialog.Builder(this).setTitle("Захват заказов")
                .setMessage("В системном окне выберите Яндекс Про, если доступен выбор одного приложения. После запуска откройте нужные карточки. Изображения остаются в памяти телефона.")
                .setNegativeButton("Отмена",(dialog,which) -> finish())
                .setPositiveButton("Продолжить",(dialog,which) -> {
                    MediaProjectionManager manager=getSystemService(MediaProjectionManager.class);
                    try {
                        awaitingConsent=true;
                        startActivityForResult(manager.createScreenCaptureIntent(),PROJECTION);
                    }
                    catch (RuntimeException unavailable) { finish(); }
                })
                .setOnCancelListener(dialog -> finish()).show();
    }

    @Override protected void onSaveInstanceState(Bundle state) {
        state.putBoolean("awaitingConsent",awaitingConsent);
        super.onSaveInstanceState(state);
    }

    @Override protected void onActivityResult(int requestCode,int resultCode,Intent data) {
        super.onActivityResult(requestCode,resultCode,data);
        awaitingConsent=false;
        if (requestCode == OVERLAY && Settings.canDrawOverlays(this)) { requestProjection(); return; }
        if (requestCode == PROJECTION && resultCode == RESULT_OK && data != null
                && Settings.canDrawOverlays(this) && !LiveCaptureService.busy) {
            Intent previous=getIntent();
            Intent service=new Intent(this,LiveCaptureService.class)
                    .putExtra(LiveCaptureService.SLOT,previous.getStringExtra(LiveCaptureService.SLOT))
                    .putExtra(LiveCaptureService.DATE,previous.getStringExtra(LiveCaptureService.DATE))
                    .putExtra(LiveCaptureService.CONSENT,data);
            try { startForegroundService(service); }
            catch (RuntimeException unavailable) {
                android.widget.Toast.makeText(this,"Android не разрешил начать захват.",android.widget.Toast.LENGTH_LONG).show();
            }
        }
        finish();
    }
}
