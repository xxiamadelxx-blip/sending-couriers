package ru.courier.finance;

import android.content.Context;
import android.content.res.ColorStateList;
import android.graphics.Color;
import android.graphics.PixelFormat;
import android.graphics.drawable.GradientDrawable;
import android.util.DisplayMetrics;
import android.view.Gravity;
import android.view.MotionEvent;
import android.view.View;
import android.view.WindowManager;
import android.widget.Button;
import android.widget.LinearLayout;
import android.widget.TextView;
import java.util.Locale;

final class LiveCaptureOverlay {
    private static final int PANEL = 0xff161e24, INK = 0xffffeedd, ACCENT = 0xffff7a57;
    private final Context context;
    private final WindowManager manager;
    private final WindowManager.LayoutParams position;
    private final LinearLayout panel, details, finishActions;
    private final TextView summary, status;
    private final Button toggle, stop, pause;
    private boolean expanded, attached, ended;

    LiveCaptureOverlay(Context context, Runnable stopAction, Runnable pauseAction,
                       Runnable cancelAction, Runnable reviewAction) {
        this.context = context;
        manager = context.getSystemService(WindowManager.class);
        position = new WindowManager.LayoutParams(-2,-2,
                WindowManager.LayoutParams.TYPE_APPLICATION_OVERLAY,
                WindowManager.LayoutParams.FLAG_NOT_FOCUSABLE | WindowManager.LayoutParams.FLAG_NOT_TOUCH_MODAL,
                PixelFormat.TRANSLUCENT);
        position.gravity = Gravity.TOP | Gravity.START;
        position.x = dp(12);
        position.y = dp(96);
        panel = new LinearLayout(context);
        panel.setOrientation(LinearLayout.VERTICAL);
        panel.setPadding(dp(6),dp(4),dp(6),dp(4));
        GradientDrawable background = new GradientDrawable();
        background.setColor(PANEL);
        background.setCornerRadius(dp(14));
        panel.setBackground(background);
        LinearLayout row = row();
        summary = text();
        summary.setPadding(dp(8),0,dp(8),0);
        summary.setMinHeight(dp(44));
        summary.setGravity(Gravity.CENTER_VERTICAL);
        summary.setTextColor(ACCENT);
        row.addView(summary);
        stop = button(row,"Стоп",stopAction);
        toggle = button(row,"⌄",() -> { expanded = !expanded; applyExpansion(); });
        toggle.setContentDescription("Развернуть или свернуть виджет");
        panel.addView(row);

        details = new LinearLayout(context);
        details.setOrientation(LinearLayout.VERTICAL);
        status = text();
        status.setMaxWidth(dp(246));
        status.setPadding(dp(8),0,dp(8),0);
        details.addView(status);
        LinearLayout actions = row();
        pause = button(actions,"Пауза",pauseAction);
        button(actions,"Отменить",cancelAction);
        details.addView(actions);
        panel.addView(details);
        finishActions = row();
        button(finishActions,"Отменить",cancelAction);
        button(finishActions,"Импортировать",reviewAction);
        panel.addView(finishActions);
        finishActions.setVisibility(View.GONE);
        panel.setElevation(dp(6));
        applyExpansion();

        summary.setOnTouchListener(new View.OnTouchListener() {
            private float downX, downY;
            private int startX, startY;
            @Override public boolean onTouch(View view, MotionEvent event) {
                switch (event.getActionMasked()) {
                    case MotionEvent.ACTION_DOWN:
                        downX=event.getRawX(); downY=event.getRawY();
                        startX=position.x; startY=position.y;
                        return true;
                    case MotionEvent.ACTION_MOVE:
                        position.x=startX+Math.round(event.getRawX()-downX);
                        position.y=startY+Math.round(event.getRawY()-downY);
                        constrain();
                        return true;
                    case MotionEvent.ACTION_UP:
                        view.performClick();
                        return true;
                    default: return true;
                }
            }
        });
    }

    private TextView text() {
        TextView view=new TextView(context);
        view.setTextColor(INK);
        view.setTextSize(13);
        return view;
    }

    private LinearLayout row() {
        LinearLayout row=new LinearLayout(context);
        row.setGravity(Gravity.CENTER_VERTICAL);
        return row;
    }

    private Button button(LinearLayout parent, String label, Runnable action) {
        Button button=new Button(context);
        button.setText(label);
        button.setAllCaps(false);
        button.setTextSize(13);
        button.setTextColor(INK);
        button.setMinimumWidth(dp(44));
        button.setMinWidth(dp(44));
        button.setMinimumHeight(dp(44));
        button.setMinHeight(dp(44));
        button.setPadding(dp(8),0,dp(8),0);
        button.setBackgroundTintList(ColorStateList.valueOf(0xff30393d));
        button.setOnClickListener(v -> action.run());
        parent.addView(button);
        return button;
    }

    private int dp(int value) { return Math.round(value*context.getResources().getDisplayMetrics().density); }

    void show() {
        manager.addView(panel,position);
        attached=true;
    }

    void update(long seconds, int complete, int partial, boolean paused, String message) {
        summary.setText(String.format(Locale.ROOT,"%s %02d:%02d · %d",ended?"✓":paused?"Ⅱ":"●",seconds/60,seconds%60,complete));
        summary.setContentDescription((ended?"Захват завершён":paused?"Захват на паузе":"Захват активен")
                +", распознано заказов: "+complete);
        status.setText("Неполные карточки: "+partial+"\n"+message);
        pause.setText(paused?"Продолжить":"Пауза");
    }

    void finish() {
        ended=true;
        stop.setVisibility(View.GONE);
        pause.setVisibility(View.GONE);
        finishActions.setVisibility(View.VISIBLE);
        expanded=true;
        applyExpansion();
    }

    private void applyExpansion() {
        details.setVisibility(expanded?View.VISIBLE:View.GONE);
        if (ended) finishActions.setVisibility(View.VISIBLE);
        toggle.setText(expanded?"⌃":"⌄");
        if(attached) panel.post(this::constrain);
    }

    void layoutChanged() { if (attached) panel.post(this::constrain); }

    private void constrain() {
        if (!attached) return;
        DisplayMetrics bounds = new DisplayMetrics();
        manager.getDefaultDisplay().getMetrics(bounds);
        position.x=Math.max(0,Math.min(position.x,bounds.widthPixels-panel.getWidth()));
        position.y=Math.max(0,Math.min(position.y,bounds.heightPixels-panel.getHeight()));
        manager.updateViewLayout(panel,position);
    }

    void close() {
        if (!attached) return;
        attached=false;
        manager.removeViewImmediate(panel);
    }
}
