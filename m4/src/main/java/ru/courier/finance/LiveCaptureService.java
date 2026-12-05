package ru.courier.finance;

import android.app.Activity;
import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.app.Service;
import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import android.content.IntentFilter;
import android.content.res.Configuration;
import android.content.pm.ServiceInfo;
import android.graphics.Bitmap;
import android.graphics.PixelFormat;
import android.hardware.display.DisplayManager;
import android.hardware.display.VirtualDisplay;
import android.media.Image;
import android.media.ImageReader;
import android.media.projection.MediaProjection;
import android.media.projection.MediaProjectionManager;
import android.os.Build;
import android.os.Handler;
import android.os.HandlerThread;
import android.os.IBinder;
import android.os.Looper;
import android.os.SystemClock;
import android.provider.Settings;
import android.util.DisplayMetrics;
import android.view.WindowManager;
import org.json.JSONObject;
import java.nio.ByteBuffer;
import java.time.LocalDate;
import java.util.UUID;

/** Foreground, consented screen capture. Images and OCR text never leave memory. */
public final class LiveCaptureService extends Service {
    static final String ACTION_STOP = "ru.courier.finance.live.STOP";
    static final String ACTION_REVIEW = "ru.courier.finance.live.REVIEW";
    static final String SLOT = "live.slot", DATE = "live.date", CONSENT = "live.consent";
    private static final String CHANNEL = "live_capture";
    private static final int NOTICE = 4839, MAX_SIDE = 1608;
    private static final long SESSION_MS = 60 * 60 * 1000L;
    static volatile boolean busy;

    private final Handler main = new Handler(Looper.getMainLooper());
    private final LiveFrameGate gate = new LiveFrameGate();
    private final LiveOrderCards cards = new LiveOrderCards();
    private final LiveCaptureAck savedCards = new LiveCaptureAck();
    private HandlerThread thread;
    private Handler worker;
    private MediaProjection projection;
    private VirtualDisplay display;
    private ImageReader reader;
    private TesseractOcrEngine ocr;
    private LiveCaptureOverlay overlay;
    private String id, slotId, date, endReason;
    private volatile boolean stopping, paused, destroyed, finished;
    private volatile int complete, partial;
    private volatile String status = "Подготовка локального распознавания";
    private long started;
    private Image pendingImage;
    private boolean reviewAfterStop, screenReceiverRegistered;
    private boolean journalDirty;
    private final Runnable recognize = () -> recognizePending(false);
    private final BroadcastReceiver screenOff = new BroadcastReceiver() {
        @Override public void onReceive(Context context, Intent intent) {
            stopCapture("Экран заблокирован. Сохранённые карточки доступны для просмотра.");
        }
    };
    private int density;

    private final Runnable tick = new Runnable() {
        @Override public void run() {
            if (overlay != null) overlay.update((SystemClock.elapsedRealtime()-started)/1000,complete,partial,paused,status,savedCards.savedCount());
            if (!finished && !destroyed) main.postDelayed(this,1000);
        }
    };
    private final Runnable expire = () -> stopCapture("Достигнут предел 60 минут.");
    private final MediaProjection.Callback projectionEvents = new MediaProjection.Callback() {
        @Override public void onStop() { stopCapture("Android остановил захват. Сохранённые карточки доступны для просмотра."); }
        @Override public void onCapturedContentResize(int width, int height) {
            if (worker != null && !stopping) worker.post(() -> {
                try { resize(width,height); }
                catch (RuntimeException error) { main.post(() -> stopCapture("Android изменил доступ к захваченному окну.")); }
            });
        }
    };

    @Override public IBinder onBind(Intent intent) { return null; }

    @Override public int onStartCommand(Intent intent, int flags, int startId) {
        if (intent == null) { stopSelf(); return START_NOT_STICKY; }
        if (ACTION_STOP.equals(intent.getAction())) {
            if (id==null) stopSelf();
            else stopCapture("Захват остановлен.");
            return START_NOT_STICKY;
        }
        if (id != null) return START_NOT_STICKY;
        try {
            slotId=intent.getStringExtra(SLOT);
            date=intent.getStringExtra(DATE);
            Intent consent=intent.getParcelableExtra(CONSENT);
            if (slotId == null || slotId.isEmpty() || slotId.length() > 120 || consent == null ||
                    !Settings.canDrawOverlays(this) || !LocalDate.parse(date).toString().equals(date) ||
                    LiveCaptureJournal.read(this) != null) throw new IllegalStateException("Start declined");
            id=UUID.randomUUID().toString();
            busy=true;
            started=SystemClock.elapsedRealtime();
            startNotification();
            projection=getSystemService(MediaProjectionManager.class).getMediaProjection(Activity.RESULT_OK,consent);
            if (projection == null) throw new IllegalStateException("No capture consent");
            projection.registerCallback(projectionEvents,main);
            LiveCaptureJournal.write(this,snapshot());
            overlay=new LiveCaptureOverlay(this,this::stopAndReview,this::togglePause);
            overlay.show();
            IntentFilter filter=new IntentFilter(Intent.ACTION_SCREEN_OFF);
            if (Build.VERSION.SDK_INT>=33) registerReceiver(screenOff,filter,Context.RECEIVER_NOT_EXPORTED);
            else registerReceiver(screenOff,filter);
            screenReceiverRegistered=true;

            DisplayMetrics metrics=new DisplayMetrics();
            getSystemService(WindowManager.class).getDefaultDisplay().getRealMetrics(metrics);
            density=metrics.densityDpi;
            thread=new HandlerThread("courier-live-ocr");
            thread.start();
            worker=new Handler(thread.getLooper());
            worker.post(() -> initialize(metrics.widthPixels,metrics.heightPixels));
            main.post(tick);
            main.postDelayed(expire,SESSION_MS);
        } catch (Exception failure) {
            status="Не удалось начать захват. Проверьте системные разрешения.";
            if (id == null) stopSelf();
            else stopCapture(status);
        }
        return START_NOT_STICKY;
    }

    private void startNotification() {
        NotificationManager notifications=getSystemService(NotificationManager.class);
        notifications.createNotificationChannel(new NotificationChannel(CHANNEL,"Захват заказов",NotificationManager.IMPORTANCE_LOW));
        PendingIntent stop=PendingIntent.getService(this,0,new Intent(this,LiveCaptureService.class).setAction(ACTION_STOP),
                PendingIntent.FLAG_IMMUTABLE | PendingIntent.FLAG_UPDATE_CURRENT);
        Notification notification=new Notification.Builder(this,CHANNEL)
                .setSmallIcon(android.R.drawable.ic_menu_camera)
                .setContentTitle("Захват заказов")
                .setContentText("Локальное распознавание экрана")
                .setOngoing(true)
                .addAction(new Notification.Action.Builder(null,"Стоп",stop).build())
                .build();
        if (Build.VERSION.SDK_INT >= 29) startForeground(NOTICE,notification,ServiceInfo.FOREGROUND_SERVICE_TYPE_MEDIA_PROJECTION);
        else startForeground(NOTICE,notification);
    }

    private void initialize(int width,int height) {
        try {
            if (stopping) return;
            resize(width,height);
            ocr=new TesseractOcrEngine(getApplicationContext());
            status="Откройте карточку заказа в Яндекс Про.";
        } catch (Exception failure) {
            main.post(() -> stopCapture("Поток кадров или локальный OCR недоступен."));
        }
    }

    /** Android 14+ reuses the same VirtualDisplay when the captured window changes size. */
    private void resize(int width,int height) {
        if (width <= 0 || height <= 0 || stopping) return;
        float scale=Math.min(1f,(float)MAX_SIDE/Math.max(width,height));
        int w=Math.max(1,Math.round(width*scale)), h=Math.max(1,Math.round(height*scale));
        if (reader != null && reader.getWidth()==w && reader.getHeight()==h) return;
        ImageReader next=ImageReader.newInstance(w,h,PixelFormat.RGBA_8888,3);
        try {
            int dpi=Math.max(1,Math.round(density*scale));
            if (display == null) {
                display=projection.createVirtualDisplay("Courier live orders",w,h,dpi,
                        DisplayManager.VIRTUAL_DISPLAY_FLAG_AUTO_MIRROR,paused?null:next.getSurface(),null,worker);
                if (display == null) throw new IllegalStateException("Virtual display unavailable");
            } else {
                display.resize(w,h,dpi);
                display.setSurface(paused?null:next.getSurface());
            }
        } catch (RuntimeException failure) {
            next.close();
            throw failure;
        }
        discardFrame();
        if (reader != null) reader.close();
        reader=next;
        reader.setOnImageAvailableListener(this::onFrame,worker);
    }

    private void onFrame(ImageReader origin) {
        if (origin != reader) return;
        Image image=null;
        try {
            image=origin.acquireLatestImage();
            if (image==null || stopping || paused || ocr==null || SystemClock.elapsedRealtime()-started>=SESSION_MS) return;
            Image.Plane plane=image.getPlanes()[0];
            ByteBuffer pixels=plane.getBuffer();
            int[] signature=sample(image,plane,pixels);
            int max=0;
            for (int luminance : signature) max=Math.max(max,luminance);
            if (max < 12) {
                status="Нет видимого кадра. Проверьте выбранное окно, разблокировку и ограничения приложения.";
                discardFrame();
                return;
            }
            if (!gate.newScene(signature)) return;
            recyclePending();
            pendingImage=image;
            image=null;
            worker.postDelayed(recognize,LiveFrameGate.SETTLE_MS);
        } catch (RuntimeException failure) {
            status="Не удалось прочитать кадр.";
        } finally {
            if (image!=null) image.close();
        }
    }

    private void recognizePending(boolean draining) {
        if ((!draining && stopping) || paused || destroyed || ocr==null) { recyclePending(); return; }
        Image pending=pendingImage;
        if (pending==null) return;
        pendingImage=null;
        Bitmap frame;
        try (Image image=pending) {
            Image.Plane plane=image.getPlanes()[0];
            frame=bitmap(image,plane,plane.getBuffer());
        } catch (RuntimeException failure) {
            status="Не удалось прочитать кадр.";
            return;
        }
        try {
            status="Распознаём карточку";
            YandexScreenParser.Candidate detail=ocr.recognizeLiveOrder(frame,date);
            if (destroyed) return;
            journalDirty=cards.add(detail) || journalDirty;
            boolean confirmation=false;
            if (journalDirty) {
                int ready=cards.readyIdentified(date);
                boolean verify=!draining && savedCards.needsVerification(ready);
                LiveCaptureJournal.write(this,snapshot(),verify);
                journalDirty=false;
                confirmation=savedCards.confirm(ready,verify);
            }
            complete=cards.complete(date);
            partial=cards.size()-complete;
            status=detail==null?"Покажите открытую карточку заказа.":"Покажите следующую карточку или недостающие поля.";
            if (confirmation) main.post(() -> {
                if (!stopping && !paused && !destroyed && overlay!=null) {
                    int saved=savedCards.savedCount();
                    overlay.update((SystemClock.elapsedRealtime()-started)/1000,complete,partial,paused,status,saved);
                    if (saved>0) overlay.announceSaved();
                }
            });
            if (cards.size()>=LiveOrderCards.LIMIT) main.post(() -> stopCapture("Достигнут предел карточек сеанса."));
        } catch (Exception failure) {
            status="Ошибка чтения или записи. Уже сохранённые карточки можно восстановить.";
        } finally {
            frame.recycle();
        }
    }

    private void recyclePending() {
        worker.removeCallbacks(recognize);
        if (pendingImage!=null) { pendingImage.close(); pendingImage=null; }
    }

    private void discardFrame() {
        recyclePending();
        gate.reset();
    }

    private static int[] sample(Image image, Image.Plane plane, ByteBuffer pixels) {
        int[] values=new int[24*40];
        int w=image.getWidth(),h=image.getHeight();
        for (int y=0;y<40;y++) for (int x=0;x<24;x++) {
            int offset=((2*y+1)*h/80)*plane.getRowStride()+((2*x+1)*w/48)*plane.getPixelStride();
            int red=pixels.get(offset)&255,green=pixels.get(offset+1)&255,blue=pixels.get(offset+2)&255;
            values[y*24+x]=(red+2*green+blue)/4;
        }
        return values;
    }

    private static Bitmap bitmap(Image image, Image.Plane plane, ByteBuffer pixels) {
        int fullWidth=plane.getRowStride()/plane.getPixelStride();
        Bitmap padded=Bitmap.createBitmap(fullWidth,image.getHeight(),Bitmap.Config.ARGB_8888);
        try {
            int needed=padded.getByteCount();
            if (pixels.remaining()<needed) {
                // Some producers omit padding on the last row.
                ByteBuffer copy=ByteBuffer.allocate(needed);
                copy.put(pixels).rewind();
                pixels=copy;
            }
            padded.copyPixelsFromBuffer(pixels);
            if (fullWidth==image.getWidth()) return padded;
            Bitmap cropped=Bitmap.createBitmap(padded,0,0,image.getWidth(),image.getHeight());
            padded.recycle();
            return cropped;
        } catch (RuntimeException failure) {
            padded.recycle();
            throw failure;
        }
    }

    private JSONObject snapshot() throws Exception {
        return new JSONObject().put("id",id).put("slotId",slotId).put("date",date)
                .put("cards",cards.snapshot()).put("finished",finished).put("status",finished?status:"");
    }

    private void togglePause() {
        if (stopping || worker==null) return;
        paused=!paused;
        status=paused?"Пауза":"Откройте карточку заказа в Яндекс Про.";
        worker.post(() -> {
            try {
                discardFrame();
                if (!stopping && display!=null && reader!=null)
                    display.setSurface(paused?null:reader.getSurface());
            } catch (RuntimeException failure) {
                main.post(() -> stopCapture("Android не разрешил продолжить захват."));
            }
        });
        main.removeCallbacks(tick);
        main.post(tick);
    }

    private void stopCapture(String reason) {
        if (stopping) return;
        stopping=true;
        if (overlay != null) overlay.finishing();
        main.removeCallbacks(expire);
        endReason=reason;
        if (worker == null) { finishCapture(); return; }
        worker.post(() -> {
            try { recognizePending(true); }
            finally {
                try { releaseCapture(); }
                finally { main.post(this::finishCapture); }
            }
        });
    }

    private void releaseCapture() {
        if (worker != null) discardFrame();
        if (display != null) { display.release(); display=null; }
        if (reader != null) { reader.close(); reader=null; }
        if (projection != null) {
            projection.unregisterCallback(projectionEvents);
            projection.stop();
            projection=null;
        }
        if (ocr != null) { ocr.close(); ocr=null; }
    }

    private void finishCapture() {
        if (destroyed) return;
        if (worker == null) releaseCapture();
        finished=true;
        status=endReason;
        try { LiveCaptureJournal.write(this,snapshot()); }
        catch (Exception failure) { status="Не удалось завершить запись. Откройте сохранённые карточки."; }
        stopForeground(STOP_FOREGROUND_REMOVE);
        if (reviewAfterStop && getSystemService(android.os.PowerManager.class).isInteractive()) { openReview(); return; }
        stopSelf(); // System stop/expiry keeps the saved review without interrupting the foreground app.
    }

    private void stopAndReview() {
        if (stopping) return;
        reviewAfterStop=true;
        stopCapture("Захват остановлен.");
    }

    private void openReview() {
        startActivity(new Intent(this,MainActivity.class).setAction(ACTION_REVIEW)
                .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_CLEAR_TOP | Intent.FLAG_ACTIVITY_SINGLE_TOP));
        stopSelf();
    }

    @Override public void onConfigurationChanged(Configuration configuration) {
        super.onConfigurationChanged(configuration);
        if (overlay != null) overlay.layoutChanged();
        if (Build.VERSION.SDK_INT<34 && worker!=null && !stopping) {
            DisplayMetrics metrics=new DisplayMetrics();
            getSystemService(WindowManager.class).getDefaultDisplay().getRealMetrics(metrics);
            worker.post(() -> {
                try { resize(metrics.widthPixels,metrics.heightPixels); }
                catch (RuntimeException failure) { main.post(() -> stopCapture("Не удалось изменить размер захвата.")); }
            });
        }
    }

    @Override public void onDestroy() {
        destroyed=true;
        stopping=true;
        main.removeCallbacksAndMessages(null);
        if (screenReceiverRegistered) unregisterReceiver(screenOff);
        if (overlay != null) overlay.close();
        if (worker != null) {
            worker.post(() -> {
                try { releaseCapture(); }
                finally {
                    if (thread != null) thread.quitSafely();
                    busy=false;
                }
            });
        } else {
            releaseCapture();
            busy=false;
        }
        super.onDestroy();
    }
}
