package ru.courier.finance;

import android.content.Context;
import android.content.res.ColorStateList;
import android.graphics.Insets;
import android.graphics.PixelFormat;
import android.graphics.Rect;
import android.graphics.drawable.GradientDrawable;
import android.graphics.drawable.RippleDrawable;
import android.hardware.display.DisplayManager;
import android.os.Build;
import android.text.SpannableString;
import android.text.Spanned;
import android.text.style.ForegroundColorSpan;
import android.text.style.StyleSpan;
import android.util.DisplayMetrics;
import android.util.TypedValue;
import android.view.Display;
import android.view.Gravity;
import android.view.MotionEvent;
import android.view.View;
import android.view.ViewConfiguration;
import android.view.WindowInsets;
import android.view.WindowManager;
import android.view.WindowMetrics;
import android.widget.LinearLayout;
import android.widget.TextView;
import java.util.Locale;

/** A draggable, touch-bounded recorder control. Review and import belong in Shift Control. */
final class LiveCaptureOverlay {
    private static final int PANEL = 0xff28221e, INK = 0xffffeedd, ACCENT = 0xffff944d, DARK = 0xff251709;
    private static final int SAVED_GREEN = 0xff064826;
    private static final long SAVED_MS = 1700;
    private static final int HEIGHT = 48, BUBBLE_WIDTH = 78, PAUSE_WIDTH = 48, STOP_WIDTH = 64;
    private final Context context;
    private final WindowManager manager;
    private final WindowManager.LayoutParams position;
    private final LinearLayout row;
    private final TextView bubble, stop, pause;
    private boolean expanded, attached, stopping, paused, saved;
    private final Runnable expireSaved = this::clearSaved;
    private long seconds;
    private int complete, partial;
    private String status = "Подготовка";

    LiveCaptureOverlay(Context context, Runnable stopAction, Runnable pauseAction) {
        if (Build.VERSION.SDK_INT>=30) {
            Display display=context.getSystemService(DisplayManager.class).getDisplay(Display.DEFAULT_DISPLAY);
            this.context=context.createDisplayContext(display)
                    .createWindowContext(WindowManager.LayoutParams.TYPE_APPLICATION_OVERLAY,null);
        } else {
            this.context=context;
        }
        manager = this.context.getSystemService(WindowManager.class);
        position = new WindowManager.LayoutParams(dp(BUBBLE_WIDTH),dp(HEIGHT),
                WindowManager.LayoutParams.TYPE_APPLICATION_OVERLAY,
                WindowManager.LayoutParams.FLAG_NOT_FOCUSABLE | WindowManager.LayoutParams.FLAG_NOT_TOUCH_MODAL,
                PixelFormat.TRANSLUCENT);
        position.gravity = Gravity.TOP | Gravity.RIGHT;
        position.x = dp(12);
        position.y = dp(96);
        row = new LinearLayout(this.context);
        row.setOrientation(LinearLayout.HORIZONTAL);
        row.setLayoutDirection(View.LAYOUT_DIRECTION_LTR);
        row.setBackground(background(PANEL));
        stop = action("Стоп", INK, STOP_WIDTH, stopAction);
        pause = action("Ⅱ", INK, PAUSE_WIDTH, pauseAction);
        bubble = action("", DARK, BUBBLE_WIDTH, () -> {
            if (stopping) return;
            expanded = !expanded;
            applyExpansion();
        });
        bubble.setTextSize(TypedValue.COMPLEX_UNIT_DIP, 14);
        bubble.setBackground(background(ACCENT));
        bubble.setOnTouchListener(new View.OnTouchListener() {
            private final int slop = ViewConfiguration.get(context).getScaledTouchSlop();
            private float downX, downY;
            private int startX, startY;
            private boolean dragging, multiTouch;

            @Override public boolean onTouch(View view, MotionEvent event) {
                switch (event.getActionMasked()) {
                    case MotionEvent.ACTION_DOWN:
                        downX=event.getRawX(); downY=event.getRawY();
                        startX=position.x; startY=position.y;
                        dragging=false; multiTouch=false;
                        return true;
                    case MotionEvent.ACTION_POINTER_DOWN:
                        multiTouch=true;
                        return true;
                    case MotionEvent.ACTION_MOVE:
                        if (multiTouch) return true;
                        float dx=event.getRawX()-downX, dy=event.getRawY()-downY;
                        if (!dragging && Math.max(Math.abs(dx),Math.abs(dy)) <= slop) return true;
                        dragging=true;
                        position.x=startX-Math.round(dx); // RIGHT gravity anchors the timer during expansion.
                        position.y=startY+Math.round(dy);
                        constrain();
                        return true;
                    case MotionEvent.ACTION_UP:
                        if (!dragging && !multiTouch) view.performClick();
                        return true;
                    default:
                        return true;
                }
            }
        });
        applyExpansion();
    }

    private GradientDrawable background(int color) {
        GradientDrawable bg = new GradientDrawable();
        bg.setColor(color);
        bg.setCornerRadius(dp(HEIGHT / 2));
        return bg;
    }

    private TextView action(String label, int color, int width, Runnable action) {
        TextView view = new TextView(context);
        view.setText(label);
        view.setTextColor(color);
        view.setTextSize(TypedValue.COMPLEX_UNIT_DIP, 14);
        view.setGravity(Gravity.CENTER);
        view.setSingleLine(true);
        view.setIncludeFontPadding(false);
        view.setFocusable(true);
        view.setForeground(new RippleDrawable(ColorStateList.valueOf(0x33ffffff),null,background(0xffffffff)));
        view.setAccessibilityDelegate(new View.AccessibilityDelegate() {
            @Override public void onInitializeAccessibilityNodeInfo(View v, android.view.accessibility.AccessibilityNodeInfo info) {
                super.onInitializeAccessibilityNodeInfo(v,info);
                info.setClassName(android.widget.Button.class.getName());
            }
        });
        view.setOnClickListener(v -> action.run());
        row.addView(view,new LinearLayout.LayoutParams(dp(width),dp(HEIGHT)));
        return view;
    }

    private int dp(int value) { return Math.round(value*context.getResources().getDisplayMetrics().density); }

    void show() {
        manager.addView(row,position);
        attached=true;
        constrain();
    }

    void update(long seconds, int complete, int partial, boolean paused, String status) {
        if (stopping) return;
        this.seconds=seconds;
        this.paused=paused;
        this.complete=complete; this.partial=partial; this.status=status;
        boolean check=saved && !paused;
        String time=String.format(Locale.ROOT,"%s %02d:%02d",check?"✓":paused?"Ⅱ":"●",seconds/60,seconds%60);
        if (check) {
            SpannableString confirmation=new SpannableString(time);
            confirmation.setSpan(new ForegroundColorSpan(SAVED_GREEN),0,1,Spanned.SPAN_EXCLUSIVE_EXCLUSIVE);
            confirmation.setSpan(new StyleSpan(android.graphics.Typeface.BOLD),0,1,Spanned.SPAN_EXCLUSIVE_EXCLUSIVE);
            bubble.setText(confirmation);
        } else bubble.setText(time);
        bubble.setContentDescription((check?"Карточка считана и сохранена. ": "")
                +(paused?"Захват на паузе":"Захват активен")
                +", "+seconds/60+" мин "+seconds%60+" сек. "+(expanded?"Свернуть":"Управление записью")
                +". Заказов: "+complete+", неполных карточек: "+partial+". "+status);
        pause.setText(paused?"▶":"Ⅱ");
        pause.setContentDescription(paused?"Продолжить захват":"Пауза");
    }

    void showSaved() {
        if (!attached || stopping || paused) return;
        saved=true;
        update(seconds,complete,partial,paused,status);
        bubble.removeCallbacks(expireSaved);
        bubble.postDelayed(expireSaved,SAVED_MS);
        bubble.announceForAccessibility("Карточка считана и сохранена");
    }

    void clearSaved() {
        bubble.removeCallbacks(expireSaved);
        if (!saved) return;
        saved=false;
        if (attached) update(seconds,complete,partial,paused,status);
    }

    void finishing() {
        stopping=true;
        clearSaved();
        expanded=false;
        bubble.setText("…");
        bubble.setContentDescription("Завершение захвата");
        applyExpansion();
    }

    private void applyExpansion() {
        stop.setVisibility(expanded?View.VISIBLE:View.GONE);
        pause.setVisibility(expanded?View.VISIBLE:View.GONE);
        position.width=dp(BUBBLE_WIDTH+(expanded?STOP_WIDTH+PAUSE_WIDTH:0));
        if (attached) constrain();
        update(seconds,complete,partial,paused,status);
    }

    void layoutChanged() { if (attached) row.post(this::constrain); }

    private void constrain() {
        if (!attached) return;
        int width,height;
        if (Build.VERSION.SDK_INT>=30) {
            WindowMetrics metrics=manager.getCurrentWindowMetrics();
            Rect bounds=metrics.getBounds();
            Insets bars=metrics.getWindowInsets().getInsetsIgnoringVisibility(
                    WindowInsets.Type.systemBars() | WindowInsets.Type.displayCutout());
            width=bounds.width()-bars.left-bars.right;
            height=bounds.height()-bars.top-bars.bottom;
        } else {
            DisplayMetrics metrics=new DisplayMetrics();
            manager.getDefaultDisplay().getMetrics(metrics);
            width=metrics.widthPixels; height=metrics.heightPixels;
        }
        position.x=Math.max(0,Math.min(position.x,width-position.width));
        position.y=Math.max(0,Math.min(position.y,height-position.height));
        manager.updateViewLayout(row,position);
    }

    void close() {
        if (!attached) return;
        attached=false;
        clearSaved();
        manager.removeViewImmediate(row);
    }
}
