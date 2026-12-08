package ru.courier.finance;

import android.database.sqlite.SQLiteDatabase;
import android.app.Activity;
import android.app.AlertDialog;
import android.app.UiModeManager;
import android.content.ClipData;
import android.content.Intent;
import android.content.SharedPreferences;
import android.graphics.drawable.GradientDrawable;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.view.Gravity;
import android.view.View;
import android.view.WindowInsets;
import android.view.WindowInsetsController;
import android.view.WindowManager;
import android.view.SoundEffectConstants;
import android.view.HapticFeedbackConstants;
import android.webkit.JavascriptInterface;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import android.webkit.WebSettings;
import android.webkit.RenderProcessGoneDetail;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.FrameLayout;
import android.widget.ImageView;
import android.widget.LinearLayout;
import android.widget.TextView;
import android.widget.Toast;
import android.util.Log;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.io.ByteArrayInputStream;
import java.io.ByteArrayOutputStream;
import java.io.File;
import java.io.FileOutputStream;
import java.io.InputStream;
import java.io.OutputStream;
import java.nio.charset.StandardCharsets;
import java.util.UUID;
import java.util.Arrays;
import java.util.Comparator;
import org.json.JSONArray;
import org.json.JSONObject;

public final class MainActivity extends Activity {
    private static final String ORIGIN = "https://appassets.androidplatform.net";
    private static final int SAVE_FILE = 101, IMPORT_FILE = 102, IMPORT_FORECAST = 103, IMPORT_VIDEO = 104;
    private static final int MAX_BYTES = 8_000_000;
    private WebView web;
    private FrameLayout root;
    private SharedPreferences preferences;
    private CourierDatabase factMirrorDatabase;
    private final ExecutorService factMirrorExecutor = Executors.newSingleThreadExecutor();
    private File pendingSave;
    private boolean darkTheme = true;
    private Boolean appliedNightMode;
    private volatile boolean weatherLoading;
    private boolean focusedWindowHadIme;
    private boolean restoreSlotImeAfterStop;
    private boolean recoveredRenderer;

    @Override public void onCreate(Bundle saved) {
        super.onCreate(saved);
        preferences = getSharedPreferences("courier_finance", MODE_PRIVATE);
        factMirrorDatabase = new CourierDatabase(this);
        // Existing JSON remains authoritative until the complete XLSX and
        // legacy JSON have both passed native SQLite parity. No forced cutover.
        if (!preferences.getBoolean("m2_sqlite_primary",false))
            mirrorFacts(preferences.getString("state", ""));
        try { darkTheme = !"light".equals(new JSONObject(storedState().isEmpty()?"{}":storedState()).optJSONObject("settings").optString("theme")); }
        catch (Exception ignored) { darkTheme = true; }
        setTheme(darkTheme ? R.style.AppThemeDark : R.style.AppThemeLight);
        if (saved != null && saved.getString("pendingSave") != null) {
            File candidate = new File(getCacheDir(), saved.getString("pendingSave"));
            try { if (candidate.getCanonicalPath().startsWith(new File(getCacheDir(), "exports").getCanonicalPath() + File.separator)) pendingSave = candidate; }
            catch (Exception ignored) { }
        }
        int bg = AppAppearance.background(darkTheme);
        if (Build.VERSION.SDK_INT >= 29) getWindow().setNavigationBarContrastEnforced(false);
        if (Build.VERSION.SDK_INT >= 30) {
            getWindow().setDecorFitsSystemWindows(false);
            WindowManager.LayoutParams attributes = getWindow().getAttributes();
            attributes.layoutInDisplayCutoutMode = WindowManager.LayoutParams.LAYOUT_IN_DISPLAY_CUTOUT_MODE_ALWAYS;
            getWindow().setAttributes(attributes);
        }
        root = new FrameLayout(this);
        root.setBackgroundColor(bg);
        if (Build.VERSION.SDK_INT >= 30) root.setOnApplyWindowInsetsListener((v, insets) -> {
            int types = WindowInsets.Type.systemBars() | WindowInsets.Type.displayCutout();
            if (Build.VERSION.SDK_INT >= 34) types |= WindowInsets.Type.systemOverlays();
            android.graphics.Insets system = insets.getInsetsIgnoringVisibility(types);
            android.graphics.Insets keyboard = insets.getInsets(WindowInsets.Type.ime());
            android.view.DisplayCutout cutout = insets.getDisplayCutout();
            android.graphics.Insets waterfall = cutout == null ? android.graphics.Insets.NONE : cutout.getWaterfallInsets();
            int[] padding = SafeArea.padding(Math.max(system.left, waterfall.left), Math.max(system.top, waterfall.top),
                Math.max(system.right, waterfall.right), Math.max(system.bottom, waterfall.bottom), keyboard.bottom);
            v.setPadding(padding[0], padding[1], padding[2], padding[3]);
            return WindowInsets.CONSUMED;
        });
        setContentView(root);
        applyAppearance(darkTheme);
        root.requestApplyInsets();
        attachWebView();
        // WorkManager recovers the SQLite mirror across process restarts.
        // Only the bundled WebView engine issues new forecasts.
        scheduleForecastMaintenance();
        if (Build.VERSION.SDK_INT >= 33) getOnBackInvokedDispatcher().registerOnBackInvokedCallback(android.window.OnBackInvokedDispatcher.PRIORITY_DEFAULT, () -> handleBack());
    }

    private void scheduleForecastMaintenance() {
        // Persist background work immediately, but do not compete with WebView startup.
        ForecastAutomation.enqueueAfterStateChange(this);
        try {
            factMirrorExecutor.execute(() -> ForecastAutomation.scheduleDaily(this,storedState()));
        } catch (java.util.concurrent.RejectedExecutionException ignored) {
            // The Activity is shutting down; the durable evaluation request still runs.
        }
    }

    private void attachWebView() {
        web = new WebView(this);
        web.setBackgroundColor(AppAppearance.background(darkTheme));
        if (Build.VERSION.SDK_INT >= 29) web.setForceDarkAllowed(false);
        web.setOverScrollMode(View.OVER_SCROLL_IF_CONTENT_SCROLLS);
        web.setSoundEffectsEnabled(true);
        web.setHapticFeedbackEnabled(true);
        WebSettings settings = web.getSettings();
        settings.setJavaScriptEnabled(true);
        settings.setDomStorageEnabled(true);
        settings.setAllowFileAccess(false);
        settings.setAllowContentAccess(false);
        settings.setBlockNetworkLoads(true);
        settings.setMixedContentMode(WebSettings.MIXED_CONTENT_NEVER_ALLOW);
        settings.setSupportZoom(false);
        if (Build.VERSION.SDK_INT >= 33) settings.setAlgorithmicDarkeningAllowed(false);
        web.addJavascriptInterface(new NativeBridge(), "CourierNative");
        web.setWebChromeClient(new WebChromeClient() {
            @Override public boolean onJsConfirm(WebView view, String url, String message, android.webkit.JsResult result) {
                new AlertDialog.Builder(MainActivity.this).setMessage(message)
                    .setPositiveButton("Удалить", (dialog, which) -> result.confirm())
                    .setNegativeButton("Отмена", (dialog, which) -> result.cancel())
                    .setOnCancelListener(dialog -> result.cancel()).show();
                return true;
            }
        });
        web.setWebViewClient(new WebViewClient() {
            @Override public boolean onRenderProcessGone(WebView view, RenderProcessGoneDetail detail) {
                if (web != view) return true;
                detachWebView();
                Log.w("CourierWebView", detail.didCrash() ? "Renderer crashed" : "Renderer stopped");
                if (isFinishing() || isDestroyed()) return true;
                if (!recoveredRenderer) {
                    recoveredRenderer = true;
                    // Recreate only the renderer. The committed state and draft stay on disk.
                    root.post(() -> {
                        if (web == null && !isFinishing() && !isDestroyed()) attachWebView();
                    });
                } else {
                    new AlertDialog.Builder(MainActivity.this)
                        .setMessage("Не удалось открыть интерфейс. Сохранённые данные не удалены.")
                        .setPositiveButton("Открыть снова", (dialog, which) -> {
                            if (web == null && !isFinishing() && !isDestroyed()) attachWebView();
                        })
                        .setNegativeButton("Закрыть", (dialog, which) -> finish())
                        .setOnCancelListener(dialog -> finish()).show();
                }
                return true;
            }

            @Override public WebResourceResponse shouldInterceptRequest(WebView view, WebResourceRequest request) {
                Uri uri = request.getUrl();
                if ("https".equals(uri.getScheme()) && "appassets.androidplatform.net".equals(uri.getHost()) && uri.getPath() != null && uri.getPath().startsWith("/assets/")) {
                    String path = uri.getPath().substring(8);
                    if (path.contains("..") || !request.getMethod().equals("GET")) return blocked();
                    try {
                        String type = path.endsWith(".html") ? "text/html" : path.endsWith(".css") ? "text/css" : path.endsWith(".mjs") || path.endsWith(".js") ? "application/javascript" : path.endsWith(".jpg") ? "image/jpeg" : path.endsWith(".png") ? "image/png" : path.endsWith(".webp") ? "image/webp" : "application/octet-stream";
                        return new WebResourceResponse(type, "UTF-8", getAssets().open("www/" + path));
                    } catch (Exception ignored) { return blocked(); }
                }
                return blocked();
            }
            @Override public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest request) {
                return !request.getUrl().toString().startsWith(ORIGIN + "/assets/");
            }
        });
        root.addView(web, new FrameLayout.LayoutParams(-1, -1));
        web.loadUrl(ORIGIN + "/assets/index.html");
    }

    private void detachWebView() {
        WebView view = web;
        web = null;
        if (view == null) return;
        root.removeView(view);
        view.destroy();
    }

    @Override protected void onNewIntent(Intent intent) {
        super.onNewIntent(intent);
        setIntent(intent);
        reviewLiveCaptureIntent(intent);
    }

    private void reviewLiveCaptureIntent(Intent intent) {
        if (web != null && intent != null && LiveCaptureService.ACTION_REVIEW.equals(intent.getAction())) {
            web.evaluateJavascript("typeof window.reviewLiveCapture === 'function' && (window.reviewLiveCapture(), true)",
                    handled -> { if ("true".equals(handled)) intent.setAction(null); });
        }
    }

    private static WebResourceResponse blocked() {
        return new WebResourceResponse("text/plain", "UTF-8", 403, "Forbidden", null, new ByteArrayInputStream(new byte[0]));
    }
    private int dp(int value) { return Math.round(value * getResources().getDisplayMetrics().density); }
    private void applyAppearance(boolean dark) {
        darkTheme = dark;
        setTheme(dark ? R.style.AppThemeDark : R.style.AppThemeLight);
        int bg = AppAppearance.background(dark);
        getWindow().setStatusBarColor(bg);
        getWindow().setNavigationBarColor(bg);
        int mask = View.SYSTEM_UI_FLAG_LIGHT_STATUS_BAR | View.SYSTEM_UI_FLAG_LIGHT_NAVIGATION_BAR;
        View decor = getWindow().getDecorView();
        decor.setSystemUiVisibility((decor.getSystemUiVisibility() & ~mask) | (dark ? 0 : mask));
        if (Build.VERSION.SDK_INT >= 30 && getWindow().getInsetsController() != null) {
            int appearance = WindowInsetsController.APPEARANCE_LIGHT_STATUS_BARS | WindowInsetsController.APPEARANCE_LIGHT_NAVIGATION_BARS;
            getWindow().getInsetsController().setSystemBarsAppearance(dark ? 0 : appearance, appearance);
        }
        if (root != null) root.setBackgroundColor(bg);
        if (web != null) web.setBackgroundColor(bg);
        // Android 12+ remembers this for the next system launch screen.
        if (Build.VERSION.SDK_INT >= 31 && (appliedNightMode == null || appliedNightMode != dark)) {
            appliedNightMode = dark;
            UiModeManager manager = getSystemService(UiModeManager.class);
            if (manager != null) manager.setApplicationNightMode(dark ? UiModeManager.MODE_NIGHT_YES : UiModeManager.MODE_NIGHT_NO);
        }
    }

    private void error(String message) {
        runOnUiThread(() -> Toast.makeText(MainActivity.this, message, Toast.LENGTH_LONG).show());
    }

    /** Read the verified primary SQLite state, keeping the old JSON as fallback. */
    private String storedState() {
        String backup=preferences.getString("state","");
        if(factMirrorDatabase==null||!preferences.getBoolean("m2_sqlite_primary",false))
            return backup;
        try {
            String primary=factMirrorDatabase.readVerifiedState();
            return primary==null?backup:primary;
        }catch(Exception error){
            Log.e("CourierSQLite","M2 verified read failed: "+error.getClass().getSimpleName());
            return backup;
        }
    }

    private void mirrorFacts(String serialized) {
        if (serialized == null || serialized.isEmpty()) return;
        // During recovery or a legacy JVM probe, the mirror might not yet be
        // initialized. Saving the existing primary store must never fail here.
        if (factMirrorExecutor == null || factMirrorDatabase == null) return;
        try {
            factMirrorExecutor.execute(() -> {
                try {
                    if (!preferences.getBoolean("m2_sqlite_primary",false))
                        factMirrorDatabase.mirrorLegacy(preferences.getString("state",""));
                }
                catch (Exception error) {
                    // Never log private financial content or reject a valid save.
                    Log.e("CourierSQLite", "M2 shadow copy failed: " + error.getClass().getSimpleName());
                }
            });
        } catch (java.util.concurrent.RejectedExecutionException ignored) {
            // Activity is closing. The next launch replays the committed JSON.
        }
    }

    public final class NativeBridge {
        @JavascriptInterface public double fontScale() { return getResources().getConfiguration().fontScale; }
        @JavascriptInterface public void applyTheme(String mode) {
            if (!"dark".equals(mode) && !"light".equals(mode)) return;
            runOnUiThread(() -> applyAppearance("dark".equals(mode)));
        }
        @JavascriptInterface public void feedback(String kind, boolean sound, boolean haptic) {
            if (!"tap".equals(kind) && !"success".equals(kind) && !"error".equals(kind)) return;
            runOnUiThread(() -> {
                if (web == null) return;
                if (sound) web.playSoundEffect(SoundEffectConstants.CLICK);
                if (haptic) {
                    int effect = HapticFeedbackConstants.KEYBOARD_TAP;
                    if (Build.VERSION.SDK_INT >= 30 && "success".equals(kind)) effect = HapticFeedbackConstants.CONFIRM;
                    if (Build.VERSION.SDK_INT >= 30 && "error".equals(kind)) effect = HapticFeedbackConstants.REJECT;
                    web.performHapticFeedback(effect);
                }
            });
        }
        @JavascriptInterface public String readState() { return storedState(); }
        @JavascriptInterface public String readSlotDraft() { return preferences.getString("slot_form_draft", ""); }
        @JavascriptInterface public void saveSlotDraft(String draft) {
            if (draft == null || draft.length() > 16384) return;
            preferences.edit().putString("slot_form_draft", draft).apply();
        }
        @JavascriptInterface public void clearSlotDraft() { preferences.edit().remove("slot_form_draft").apply(); }
        @JavascriptInterface public String readVideoOrderEvidence(String sourceSha256) {
            try { return VideoForecastRecovery.reconcileAndRead(MainActivity.this,factMirrorDatabase,sourceSha256); }
            catch(Exception failure) {
                Log.e("CourierM4","Video forecast recovery read failed: "+failure.getClass().getSimpleName());
                return "{\"ok\":false,\"orders\":[],\"error\":\""+failure.getClass().getSimpleName()+"\"}";
            }
        }
        @JavascriptInterface public boolean writeState(String value) {
            try {
                if (value == null || value.getBytes(StandardCharsets.UTF_8).length > MAX_BYTES) return false;
                JSONObject parsed = new JSONObject(value);
                int schemaVersion = parsed.getInt("schemaVersion");
                if ((schemaVersion != 1 && schemaVersion != 2 && schemaVersion != 3 && schemaVersion != 4 && schemaVersion != 5 && schemaVersion != 6) || parsed.getJSONArray("entries").length() > 10000) return false;
                if(factMirrorDatabase!=null&&preferences.getBoolean("m2_sqlite_primary",false)){
                    // SQLite is the authoritative commit. Backup failures must
                    // not cause the UI to roll back data that SQLite did save.
                    factMirrorDatabase.mirrorLegacy(value);
                    if(!factMirrorDatabase.matchesLegacy(value))return false;
                    if(!preferences.edit().putString("state",value).commit())
                        Log.w("CourierSQLite","Legacy backup update failed; SQLite commit retained");
                    scheduleForecastMaintenance();
                    return true;
                }
                if(factMirrorDatabase!=null)factMirrorDatabase.mirrorForecastJournal(value);
                boolean saved = preferences.edit().putString("state", value).commit();
                if (saved) {
                    mirrorFacts(value);
                    scheduleForecastMaintenance();
                }
                return saved;
            } catch (Exception ignored) { return false; }
        }
        @JavascriptInterface public String pendingNativeForecasts() {
            try {
                JSONObject archive=new JSONObject(AutonomousForecastStore.automationSnapshots(factMirrorDatabase));
                JSONArray snapshots=archive.getJSONArray("snapshots");
                SQLiteDatabase db=factMirrorDatabase.getReadableDatabase();
                JSONArray issued=WebForecastJournal.read(db,"forecast_snapshots","target_date,created_at");
                for(int i=0;i<issued.length();i++)snapshots.put(issued.getJSONObject(i));
                archive.put("evaluations",WebForecastJournal.read(db,"forecast_evaluations","evaluated_at"));
                return archive.toString();
            }
            catch(Exception error) {
                Log.e("CourierForecast","Native snapshot handoff failed: "+error.getClass().getSimpleName());
                return "{\"snapshots\":[],\"models\":[]}";
            }
        }
        @JavascriptInterface public String pendingVideoResults() {
            JSONArray pending=new JSONArray();long total=0;
            try {
                File directory=new File(getFilesDir(),"video-import-results").getCanonicalFile();
                File[] files=directory.listFiles((dir,name)->name.matches("[0-9a-f]{64}\\.json"));
                if(files==null)return pending.toString();
                Arrays.sort(files,Comparator.comparingLong(File::lastModified));
                for(File file:files) {
                    if(pending.length()>=10||!file.isFile()||file.length()<=0||file.length()>1_500_000L
                            ||total+file.length()>5_000_000L)continue;
                    File checked=file.getCanonicalFile();
                    if(!checked.getPath().startsWith(directory.getPath()+File.separator))continue;
                    byte[] bytes=java.nio.file.Files.readAllBytes(checked.toPath());
                    JSONObject result=new JSONObject(new String(bytes,StandardCharsets.UTF_8));
                    JSONObject item=new JSONObject().put("sourceSha256",file.getName().substring(0,64))
                        .put("response",result.optString("response","")).put("message",result.optString("message",""));
                    if(item.optString("response").isEmpty())continue;
                    pending.put(item);total+=file.length();
                }
            }catch(Exception error){Log.e("CourierM4","Pending video result read failed: "+error.getClass().getSimpleName());}
            return pending.toString();
        }
        @JavascriptInterface public boolean acknowledgeVideoImport(String sourceSha256) {
            if(sourceSha256==null||!sourceSha256.matches("[0-9a-f]{64}"))return false;
            try {
                File root=new File(getFilesDir(),"video-import-results").getCanonicalFile();
                File result=new File(root,sourceSha256+".json").getCanonicalFile();
                return result.getPath().startsWith(root.getPath()+File.separator)&&(!result.exists()||result.delete());
            }catch(Exception ignored){return false;}
        }
        @JavascriptInterface public void ready() {
            runOnUiThread(() -> reviewLiveCaptureIntent(getIntent()));
        }
        @JavascriptInterface public void startLiveCapture(String slotId, String date) {
            if (slotId == null || slotId.isEmpty() || slotId.length() > 120 || date == null) return;
            runOnUiThread(() -> {
                try {
                    if (LiveCaptureService.busy || LiveCaptureJournal.read(MainActivity.this) != null) {
                        error("Завершите или проверьте предыдущий сеанс захвата.");
                        return;
                    }
                    startActivity(new Intent(MainActivity.this,LiveCapturePermissionActivity.class)
                            .putExtra(LiveCaptureService.SLOT,slotId).putExtra(LiveCaptureService.DATE,date));
                } catch (Exception failure) { error("Не удалось открыть захват заказов."); }
            });
        }
        @JavascriptInterface public String pendingLiveCapture() {
            try {
                JSONObject snapshot=LiveCaptureJournal.read(MainActivity.this);
                if (snapshot == null) return LiveCaptureService.busy ? "{\"active\":true}" : "null";
                if (LiveCaptureService.busy && !snapshot.optBoolean("finished")) return "{\"active\":true}";
                return snapshot.toString();
            } catch (Exception failure) { return "{\"error\":\"Не удалось прочитать сохранённый сеанс.\"}"; }
        }
        @JavascriptInterface public boolean correctLiveCapture(String id,int index,String number,String start,String end) {
            if (id==null || id.length()>120) return false;
            try { return LiveCaptureJournal.correct(MainActivity.this,id,index,number,start,end); }
            catch (Exception failure) { return false; }
        }
        @JavascriptInterface public boolean clearLiveCapture(String id) {
            if (id == null) return false;
            try {
                JSONObject snapshot=LiveCaptureJournal.read(MainActivity.this);
                if (LiveCaptureService.busy && (snapshot == null || !snapshot.optBoolean("finished"))) return false;
                return LiveCaptureJournal.clear(MainActivity.this,id);
            } catch (Exception failure) { return false; }
        }
        @JavascriptInterface public void importVideo() {
            runOnUiThread(() -> {
                try {
                    Intent intent = new Intent();
                    intent.setClassName(MainActivity.this, "ru.courier.finance.M4VideoImportActivity");
                    intent.putExtra("m4.returnResult", true);
                    startActivityForResult(intent, IMPORT_VIDEO);
                } catch (Exception e) { error("Импорт видео появится после обновления приложения."); }
            });
        }
        private void openImportPicker(String[] mimeTypes, int requestCode) {
            runOnUiThread(() -> {
                try {
                    Intent intent = new Intent(Intent.ACTION_OPEN_DOCUMENT);
                    intent.addCategory(Intent.CATEGORY_OPENABLE);
                    intent.setType("*/*");
                    intent.putExtra(Intent.EXTRA_MIME_TYPES, mimeTypes);
                    startActivityForResult(intent, requestCode);
                } catch (Exception e) { error("Не удалось открыть выбор файла."); }
            });
        }
        @JavascriptInterface public void importData() {
            openImportPicker(new String[]{"application/json", "text/plain", "application/octet-stream"}, IMPORT_FILE);
        }
        @JavascriptInterface public void importForecast() {
            openImportPicker(new String[]{"application/vnd.openxmlformats-officedocument.spreadsheetml.sheet", "application/json", "application/octet-stream"}, IMPORT_FORECAST);
        }
        @JavascriptInterface public void fetchWeather(String city, String timezone) {
            synchronized (MainActivity.this) { if (weatherLoading) return; weatherLoading=true; }
            new Thread(() -> {
                try {
                    String result=WeatherClient.fetch(city,timezone);
                    runOnUiThread(() -> { if (!isFinishing() && web != null) web.evaluateJavascript("window.receiveWeather("+JSONObject.quote(result)+")",null); });
                } catch (Exception e) {
                    String failure = e instanceof WeatherClient.HttpStatusException
                        ? "HTTP " + ((WeatherClient.HttpStatusException)e).status + " (" + ((WeatherClient.HttpStatusException)e).category + ")" : e.getClass().getSimpleName();
                    android.util.Log.w("CourierWeather", "Weather request failed: " + failure);
                    runOnUiThread(() -> { if (!isFinishing() && web != null) web.evaluateJavascript("window.weatherFailed && window.weatherFailed()",null); });
                } finally { weatherLoading=false; }
            }).start();
        }
        @JavascriptInterface public void exportFile(String filename, String content, String mime, String mode) {
            if (filename == null || !filename.matches("courier-(report|backup)-[0-9]{4}-[0-9]{2}-[0-9]{2}\\.(md|json)") || content == null) { error("Не удалось создать отчёт."); return; }
            final File file;
            try {
                byte[] bytes = content.getBytes(StandardCharsets.UTF_8);
                if (bytes.length > MAX_BYTES) throw new IllegalArgumentException();
                File dir = new File(getCacheDir(), "exports/" + UUID.randomUUID());
                if (!dir.mkdirs()) throw new IllegalStateException();
                file = new File(dir, filename);
                try (FileOutputStream out = new FileOutputStream(file)) { out.write(bytes); out.getFD().sync(); }
            } catch (Exception e) { error("Не удалось сохранить файл отчёта."); return; }
            runOnUiThread(() -> {
                try {
                    if ("share".equals(mode)) {
                        Uri uri = new Uri.Builder().scheme("content").authority("ru.courier.finance.exports").appendPath(file.getParentFile().getName()).appendPath(file.getName()).build();
                        Intent send = new Intent(Intent.ACTION_SEND);
                        send.setType(filename.endsWith(".json") ? "application/json" : "text/plain");
                        send.putExtra(Intent.EXTRA_STREAM, uri);
                        send.putExtra(Intent.EXTRA_SUBJECT, "Steady Income");
                        send.setClipData(ClipData.newUri(getContentResolver(), filename, uri));
                        send.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION);
                        startActivity(Intent.createChooser(send, "Поделиться отчётом"));
                    } else {
                        pendingSave = file;
                        Intent save = new Intent(Intent.ACTION_CREATE_DOCUMENT);
                        save.addCategory(Intent.CATEGORY_OPENABLE);
                        save.setType(filename.endsWith(".json") ? "application/json" : "text/markdown");
                        save.putExtra(Intent.EXTRA_TITLE, filename);
                        startActivityForResult(save, SAVE_FILE);
                    }
                } catch (Exception e) { error("Не удалось открыть меню. Попробуйте сохранить файл."); }
            });
        }
    }

    @Override protected void onPause() {
        // If Recents already took window focus, retain the last focused value.
        if (hasWindowFocus()) focusedWindowHadIme = visibleIme();
        super.onPause();
    }

    @Override protected void onStop() {
        super.onStop();
        restoreSlotImeAfterStop = focusedWindowHadIme;
    }

    @Override public void onWindowFocusChanged(boolean hasFocus) {
        if (!hasFocus && root != null) focusedWindowHadIme = visibleIme();
        super.onWindowFocusChanged(hasFocus);
        if (!hasFocus || root == null) return;
        root.requestApplyInsets();
        if (!restoreSlotImeAfterStop || web == null) return;
        restoreSlotImeAfterStop = false;
        // Never open the IME on navigation, startup or a different control.
        // JavaScript returns true only for the existing slot editor selection.
        web.evaluateJavascript("window.restoreSlotTextSelection?.() === true", restored -> {
            if (!"true".equals(restored) || web == null || !web.hasFocus() || !hasWindowFocus()) return;
            if (Build.VERSION.SDK_INT >= 30 && web.getWindowInsetsController() != null) {
                web.getWindowInsetsController().show(WindowInsets.Type.ime());
            } else {
                android.view.inputmethod.InputMethodManager ime = getSystemService(android.view.inputmethod.InputMethodManager.class);
                if (ime != null) ime.showSoftInput(web, android.view.inputmethod.InputMethodManager.SHOW_IMPLICIT);
            }
        });
    }

    private boolean visibleIme() {
        if (root == null) return false;
        if (Build.VERSION.SDK_INT >= 30) {
            WindowInsets insets = root.getRootWindowInsets();
            return insets != null && insets.isVisible(WindowInsets.Type.ime());
        }
        android.graphics.Rect visible = new android.graphics.Rect();
        root.getWindowVisibleDisplayFrame(visible);
        return root.getRootView().getHeight() - visible.bottom > dp(100);
    }

    @Override protected void onActivityResult(int requestCode, int resultCode, Intent data) {
        super.onActivityResult(requestCode, resultCode, data);
        if (requestCode == IMPORT_VIDEO) {
            handleVideoImportResult(resultCode, data);
            return;
        }
        if (resultCode != RESULT_OK || data == null || data.getData() == null) return;
        Uri uri = data.getData();
        if (requestCode == SAVE_FILE && pendingSave != null) {
            savePendingFile(uri);
        } else if (requestCode == IMPORT_FILE || requestCode == IMPORT_FORECAST) {
            importSelectedFile(requestCode, uri);
        }
    }

    private void handleVideoImportResult(int resultCode, Intent data) {
        if (resultCode == RESULT_OK && data != null) {
            String payload = data.getStringExtra("m4.video.result");
            if (payload != null && web != null) web.evaluateJavascript(
                "window.receiveVideoImport && window.receiveVideoImport(" + JSONObject.quote(payload) + ")", null);
        }
    }

    private void savePendingFile(Uri uri) {
        File source = pendingSave;
        new Thread(() -> {
            try (InputStream in = new java.io.FileInputStream(source); OutputStream out = getContentResolver().openOutputStream(uri, "w")) {
                if (out == null) throw new IllegalStateException();
                byte[] buffer = new byte[8192]; int count;
                while ((count = in.read(buffer)) != -1) out.write(buffer, 0, count);
                out.flush();
                error("Файл сохранён");
            } catch (Exception e) { error("Не удалось сохранить файл в выбранную папку."); }
        }).start();
    }

    private void importSelectedFile(int requestCode, Uri uri) {
        new Thread(() -> {
            try (InputStream in = getContentResolver().openInputStream(uri); ByteArrayOutputStream out = new ByteArrayOutputStream()) {
                if (in == null) throw new IllegalStateException();
                byte[] buffer = new byte[8192]; int count;
                while ((count = in.read(buffer)) != -1) { out.write(buffer, 0, count); if (out.size() > MAX_BYTES) throw new IllegalArgumentException(); }
                byte[] bytes = out.toByteArray();
                boolean xlsx = requestCode == IMPORT_FORECAST && bytes.length>2 && bytes[0]=='P' && bytes[1]=='K';
                String text = xlsx ? WorkbookReader.read(new ByteArrayInputStream(bytes))
                    : new String(bytes, StandardCharsets.UTF_8);
                if (xlsx) {
                    try {
                        byte[] hash = java.security.MessageDigest.getInstance("SHA-256").digest(bytes);
                        StringBuilder digest=new StringBuilder(64);
                        for (byte h : hash) digest.append(String.format(java.util.Locale.ROOT,"%02x",h & 0xff));
                        String sha=digest.toString();
                        factMirrorDatabase.mirrorWorkbook(text,sha);
                        // Promote only after both source history and legacy
                        // JSON are verified. Preserve the old JSON as backup.
                        if(factMirrorDatabase.isApprovedPrimarySource(sha)
                           && !preferences.getBoolean("m2_sqlite_primary",false)){
                            String backup=preferences.getString("state","");
                            if(!backup.isEmpty()){
                                // Do not race the asynchronous startup mirror.
                                // First commit the freshest legacy JSON exactly.
                                factMirrorDatabase.mirrorLegacy(backup);
                                if(factMirrorDatabase.matchesLegacy(backup))
                                    preferences.edit().putBoolean("m2_sqlite_primary",true).commit();
                            }
                        }
                    } catch(Exception archiveError) {
                        // Old, user-visible import must continue. Source-parity
                        // migration is NOT marked successful on a shadow error.
                        Log.e("CourierSQLite","M2 workbook archival failed: "+archiveError.getClass().getSimpleName());
                    }
                }
                String callback = requestCode == IMPORT_FORECAST ? "window.receiveForecastImport" : "window.receiveImport";
                runOnUiThread(() -> {
                    if (web == null) { error("Импорт не применён. После открытия интерфейса выберите файл снова."); return; }
                    web.evaluateJavascript(callback + "(" + JSONObject.quote(text) + ")", null);
                });
            } catch (Exception e) { error("Не удалось прочитать файл. Допустимы JSON и XLSX до 8 МБ без пароля."); }
        }).start();
    }
    @Override public void onBackPressed() {
        handleBack();
    }
    private void handleBack() {
        if (web == null) { finish(); return; }
        web.evaluateJavascript("window.appBack ? window.appBack() : false", result -> {
            if (!"true".equals(result)) finish();
        });
    }
    @Override protected void onSaveInstanceState(Bundle out) {
        super.onSaveInstanceState(out);
        if (pendingSave != null) out.putString("pendingSave", "exports/" + pendingSave.getParentFile().getName() + "/" + pendingSave.getName());
    }
    @Override protected void onDestroy() {
        factMirrorExecutor.shutdown(); // Queued writes finish; next launch also repairs interruption.
        detachWebView();
        super.onDestroy();
    }
}
