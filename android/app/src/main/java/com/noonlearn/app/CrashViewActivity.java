package com.noonlearn.app;

import android.app.Activity;
import android.os.Bundle;
import android.view.ViewGroup;
import android.widget.ScrollView;
import android.widget.TextView;

public class CrashViewActivity extends Activity {
    @Override protected void onCreate(Bundle b) {
        super.onCreate(b);
        TextView t = new TextView(this);
        t.setTextIsSelectable(true);
        t.setPadding(24, 48, 24, 48);
        t.setTextSize(11);
        t.setText("Noon Learn crashed. Please take a screenshot of this screen and send it.\n\n" + getIntent().getStringExtra("trace"));
        ScrollView s = new ScrollView(this);
        s.addView(t, new ViewGroup.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT));
        setContentView(s);
    }
}
