package ru.courier.finance;

import android.app.Activity;
import android.app.KeyguardManager;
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
import android.os.PowerManager;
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
    private final LiveFrameQueue<Bitmap> frames = new LiveFrameQueue<>(3);
    private HandlerThread thread, ocrThread;
    private Handler worker, ocrWorker;
    private MediaProjection projection;
    private VirtualDisplay display;
    private ImageReader reader;
    private TesseractOcrEngine ocr;
    private LiveCaptureOverlay overlay;
    private String id, slotId, date, endReason;
    private volatile boolean stopping, paused, screenSuspended, destroyed, finished;
    private volatile int complete, partial;
    private volatile String status = "Подготовка локального распознавания";
    private long started;
    private Image pendingImage;
    private boolean reviewAfterStop, screenReceiverRegistered;
    private boolean journalDirty;
    private int skippedFrames;
    private final Runnable settle = () -> queuePending(false);
    private final Runnable retryJournal = () -> {
        if (!destroyed && !stopping) {
            try {
                persistCards();
                if (!paused) status="Покажите следующую карточку или недостающие поля.";
            } catch (Exception failure) { status="Не удалось сохранить карточки. Сеанс остаётся открытым."; }
        }
    };
    private final BroadcastReceiver screenState = new BroadcastReceiver() {
        @Override public void onReceive(Context context, Intent intent) {
            if (stopping) return;
            if (Intent.ACTION_SCREEN_OFF.equals(intent.getAction())) suspendForScreen();
            else resumeAfterScreen();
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
        @Override public void onStop() {
            stopCapture("Android завершил захват. Карточки сохранены. Для нового захвата откройте слот и подтвердите разрешение снова.");
        }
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
            filter.addAction(Intent.ACTION_SCREEN_ON);
            filter.addAction(Intent.ACTION_USER_PRESENT);
            if (Build.VERSION.SDK_INT>=33) registerReceiver(screenState,filter,Context.RECEIVER_NOT_EXPORTED);
            else registerReceiver(screenState,filter);
            screenReceiverRegistered=true;

            DisplayMetrics metrics=new DisplayMetrics();
            getSystemService(WindowManager.class).getDefaultDisplay().getRealMetrics(metrics);
            density=metrics.densityDpi;
            ocrThread=new HandlerThread("courier-live-ocr");
            ocrThread.start();
            ocrWorker=new Handler(ocrThread.getLooper());
            ocrWorker.post(this::initializeOcr);
            thread=new HandlerThread("courier-live-frames");
            thread.start();
            worker=new Handler(thread.getLooper());
            worker.post(() -> initialize(metrics.widthPixels,metrics.heightPixels));
            if (!screenAvailable()) suspendForScreen();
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
        } catch (RuntimeException failure) {
            main.post(() -> stopCapture("Поток кадров недоступен."));
        }
    }

    private void initializeOcr() {
        if (destroyed) return;
        try {
            ocr=new TesseractOcrEngine(getApplicationContext());
            if (!paused && !stopping) status="Откройте карточку заказа в Яндекс Про.";
        } catch (Exception failure) {
            main.post(() -> stopCapture("Локальное распознавание недоступно."));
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
                        DisplayManager.VIRTUAL_DISPLAY_FLAG_AUTO_MIRROR,canCaptureFrames()?next.getSurface():null,null,worker);
                if (display == null) throw new IllegalStateException("Virtual display unavailable");
            } else {
                display.resize(w,h,dpi);
                display.setSurface(canCaptureFrames()?next.getSurface():null);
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
            if (image==null || stopping || !canCaptureFrames() || SystemClock.elapsedRealtime()-started>=SESSION_MS) return;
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
            worker.postDelayed(settle,LiveFrameGate.SETTLE_MS);
        } catch (RuntimeException failure) {
            status="Не удалось прочитать кадр.";
        } finally {
            if (image!=null) image.close();
        }
    }

    private void queuePending(boolean draining) {
        if ((!draining && (stopping || !canCaptureFrames())) || paused || screenSuspended || destroyed) { recyclePending(); return; }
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
        LiveFrameQueue.Offer<Bitmap> offered=frames.offer(frame);
        if (offered.dropped!=null) {
            offered.dropped.recycle();
            skippedFrames++;
        }
        if (offered.start) ocrWorker.post(this::readQueuedFrames);
    }

    private void readQueuedFrames() {
        Bitmap frame;
        while ((frame=frames.take())!=null) {
            try {
                if (!destroyed && ocr!=null) readFrame(frame);
            } finally { frame.recycle(); }
        }
    }

    private void readFrame(Bitmap frame) {
        try {
            if (!paused && !stopping) status="Распознаём карточку";
            YandexScreenParser.Candidate detail=ocr.recognizeLiveOrder(frame,date);
            if (destroyed) return;
            journalDirty=cards.add(detail) || journalDirty;
            try { persistCards(); }
            catch (Exception failure) {
                status="Не удалось сохранить карточки. Повторяем запись.";
                ocrWorker.removeCallbacks(retryJournal);
                ocrWorker.postDelayed(retryJournal,350);
                return;
            }
            if (!paused && !stopping)
                status=detail==null?"Покажите открытую карточку заказа.":"Покажите следующую карточку или недостающие поля.";
            if (cards.size()>=LiveOrderCards.LIMIT) main.post(() -> stopCapture("Достигнут предел карточек сеанса."));
        } catch (Exception failure) {
            status="Ошибка чтения карточки. Сохранённые карточки доступны для просмотра.";
        }
    }

    private void persistCards() throws Exception {
        if (!journalDirty) return;
        int ready=cards.complete(date);
        boolean verify=savedCards.needsVerification(ready);
        LiveCaptureJournal.write(this,snapshot(),verify);
        journalDirty=false;
        ocrWorker.removeCallbacks(retryJournal);
        boolean confirmation=savedCards.confirm(ready,verify);
        complete=ready;
        partial=cards.size()-complete;
        if (confirmation) main.post(() -> {
            if (!stopping && !paused && !screenSuspended && !destroyed && overlay!=null) {
                int saved=savedCards.savedCount();
                overlay.update((SystemClock.elapsedRealtime()-started)/1000,complete,partial,paused,status,saved);
                if (saved>0) overlay.announceSaved();
            }
        });
    }

    private void recyclePending() {
        worker.removeCallbacks(settle);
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

    private boolean screenAvailable() {
        return getSystemService(PowerManager.class).isInteractive()
                && !getSystemService(KeyguardManager.class).isKeyguardLocked();
    }

    private boolean canCaptureFrames() {
        return !paused && !screenSuspended && screenAvailable();
    }

    private void suspendForScreen() {
        if (screenSuspended) return;
        screenSuspended=true;
        if (overlay!=null) overlay.close();
        refreshCaptureSurface();
    }

    private void resumeAfterScreen() {
        if (!screenSuspended || !screenAvailable()) return;
        if (SystemClock.elapsedRealtime()-started>=SESSION_MS) { expire.run(); return; }
        try {
            if (overlay!=null) overlay.show();
        } catch (RuntimeException unavailable) {
            stopCapture("Виджет недоступен. Сохранённые карточки можно открыть в приложении.");
            return;
        }
        screenSuspended=false;
        status=paused?"Пауза":"Откройте карточку заказа в Яндекс Про.";
        refreshCaptureSurface();
        main.removeCallbacks(tick);
        main.post(tick);
    }

    private void refreshCaptureSurface() {
        if (worker==null) return;
        worker.post(() -> {
            try {
                discardFrame();
                if (!stopping && display!=null && reader!=null)
                    display.setSurface(canCaptureFrames()?reader.getSurface():null);
            } catch (RuntimeException failure) {
                main.post(() -> stopCapture("Android не разрешил продолжить захват. Сохранённые карточки доступны в приложении."));
            }
        });
    }

    private void togglePause() {
        if (stopping || screenSuspended || worker==null) return;
        paused=!paused;
        status=paused?"Пауза":"Откройте карточку заказа в Яндекс Про.";
        refreshCaptureSurface();
        main.removeCallbacks(tick);
        main.post(tick);
    }

    private void stopCapture(String reason) {
        if (stopping) return;
        stopping=true;
        if (overlay != null) overlay.finishing();
        main.removeCallbacks(expire);
        endReason=reason;
        if (worker == null) {
            releaseCapture();
            writeFinalJournal(0);
            finishCapture();
            return;
        }
        worker.post(() -> {
            try { queuePending(true); }
            finally {
                try { releaseCapture(); }
                finally {
                    int skipped=skippedFrames;
                    ocrWorker.post(() -> {
                        ocrWorker.removeCallbacks(retryJournal);
                        try { if (!destroyed) writeFinalJournal(skipped); }
                        finally {
                            try { closeOcr(); }
                            finally { main.post(this::finishCapture); }
                        }
                    });
                }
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
    }

    private void closeOcr() {
        TesseractOcrEngine active=ocr;
        ocr=null;
        if (active!=null) active.close();
    }

    private void writeFinalJournal(int skipped) {
        finished=true;
        status=skipped==0?endReason:endReason+" Не все кадры успели обработаться.";
        try { LiveCaptureJournal.write(this,snapshot(),true); }
        catch (Exception failure) { status="Не удалось завершить запись. Откройте сохранённые карточки."; }
    }

    private void finishCapture() {
        if (destroyed) return;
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

    private void shutdownOcr() {
        if (ocrWorker==null) { busy=false; return; }
        ocrWorker.post(() -> {
            ocrWorker.removeCallbacks(retryJournal);
            try { closeOcr(); }
            finally {
                ocrThread.quitSafely();
                busy=false;
            }
        });
    }

    @Override public void onDestroy() {
        destroyed=true;
        stopping=true;
        main.removeCallbacksAndMessages(null);
        if (screenReceiverRegistered) unregisterReceiver(screenState);
        if (overlay != null) overlay.close();
        if (worker != null) {
            worker.post(() -> {
                try { releaseCapture(); }
                finally {
                    if (thread != null) thread.quitSafely();
                    shutdownOcr();
                }
            });
        } else {
            releaseCapture();
            shutdownOcr();
        }
        super.onDestroy();
    }
}
