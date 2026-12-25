package app.tallylane;

import android.annotation.SuppressLint;
import android.app.Activity;
import android.content.ContentValues;
import android.content.Intent;
import android.graphics.Color;
import android.graphics.Insets;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.os.Environment;
import android.provider.MediaStore;
import android.util.Log;
import android.view.View;
import android.view.WindowInsets;
import android.view.WindowInsetsController;
import android.webkit.JavascriptInterface;
import android.webkit.RenderProcessGoneDetail;
import android.webkit.ValueCallback;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.FrameLayout;
import android.window.OnBackInvokedDispatcher;
import java.io.ByteArrayInputStream;
import java.io.IOException;
import java.io.OutputStream;
import java.nio.charset.StandardCharsets;

/** Shows the Tallylane page, which is inside the app. The app has no internet permission, so it can't load or send anything. */
public class MainActivity extends Activity {
  private static final String TAG = "Tallylane";
  private static final String HOST = "appassets.androidplatform.net"; // an address Google keeps free for pages inside apps
  private static final String HOME = "https://" + HOST + "/index.html"; // entries are filed under it, so it must never change
  private static final int PICK = 1;
  private static final int LIGHT = Color.rgb(0xEE, 0xF0, 0xF3), DARK = Color.rgb(0x0F, 0x11, 0x15); // the page's own backgrounds
  private FrameLayout root;
  private WebView web;
  private ValueCallback<Uri[]> picking;

  @Override protected void onCreate(Bundle state) {
    super.onCreate(state);
    root = new FrameLayout(this);
    setContentView(root);
    if (Build.VERSION.SDK_INT >= 30) { // the page stays clear of the bars, the camera hole and the keyboard
      getWindow().setDecorFitsSystemWindows(false);
      root.setOnApplyWindowInsetsListener((v, in) -> {
        Insets i = in.getInsets(WindowInsets.Type.systemBars() | WindowInsets.Type.displayCutout() | WindowInsets.Type.ime());
        v.setPadding(i.left, i.top, i.right, i.bottom);
        return WindowInsets.CONSUMED;
      });
    }
    if (Build.VERSION.SDK_INT >= 33) getOnBackInvokedDispatcher().registerOnBackInvokedCallback(OnBackInvokedDispatcher.PRIORITY_DEFAULT, this::back);
    build();
  }

  @SuppressLint({"SetJavaScriptEnabled", "AddJavascriptInterface"})
  private void build() {
    web = new WebView(this);
    web.setOverScrollMode(View.OVER_SCROLL_NEVER);
    WebSettings s = web.getSettings();
    s.setJavaScriptEnabled(true);
    s.setDomStorageEnabled(true);
    s.setAllowFileAccess(false);
    s.setAllowContentAccess(false);
    s.setGeolocationEnabled(false);
    web.addJavascriptInterface(new Phone(), "TallylanePhone");
    web.setWebViewClient(new Pages());
    web.setWebChromeClient(new Asks());
    root.addView(web, new FrameLayout.LayoutParams(FrameLayout.LayoutParams.MATCH_PARENT, FrameLayout.LayoutParams.MATCH_PARENT));
    bars(false);
    web.loadUrl(HOME);
  }

  /** What the page may ask of the phone. It sees this as window.TallylanePhone. */
  private class Phone {
    @JavascriptInterface public void look(boolean dark) { runOnUiThread(() -> bars(dark)); }

    /** Puts a text file in Downloads. That needs no permission, because the app can only see files it made. */
    @JavascriptInterface public boolean save(String name, String type, String text) {
      Uri at = null;
      try {
        ContentValues v = new ContentValues();
        v.put(MediaStore.MediaColumns.DISPLAY_NAME, name);
        v.put(MediaStore.MediaColumns.MIME_TYPE, type);
        v.put(MediaStore.MediaColumns.RELATIVE_PATH, Environment.DIRECTORY_DOWNLOADS);
        at = getContentResolver().insert(MediaStore.Downloads.EXTERNAL_CONTENT_URI, v);
        if (at == null) return false;
        try (OutputStream out = getContentResolver().openOutputStream(at)) {
          if (out == null) throw new IOException("no file");
          out.write(text.getBytes(StandardCharsets.UTF_8));
        }
        return true;
      } catch (IOException | RuntimeException e) {
        Log.w(TAG, "save", e);
        if (at != null) try { getContentResolver().delete(at, null, null); } catch (RuntimeException x) { Log.w(TAG, "clean up", x); }
        return false;
      }
    }
  }

  private class Pages extends WebViewClient {
    @Override public WebResourceResponse shouldInterceptRequest(WebView v, WebResourceRequest q) {
      Uri u = q.getUrl();
      if ("data".equals(u.getScheme()) || "blob".equals(u.getScheme())) return null;
      if (HOME.equals(u.toString())) try {
        return new WebResourceResponse("text/html", "utf-8", getAssets().open("index.html"));
      } catch (IOException e) { Log.w(TAG, "page", e); }
      return new WebResourceResponse("text/plain", "utf-8", 404, "Not found", null, new ByteArrayInputStream(new byte[0]));
    }
    @Override public boolean shouldOverrideUrlLoading(WebView v, WebResourceRequest q) { // links open in the phone's browser, never in here
      Uri u = q.getUrl();
      if (HOME.equals(u.toString())) return false;
      if (q.hasGesture() && ("https".equals(u.getScheme()) || "http".equals(u.getScheme()))) try {
        startActivity(new Intent(Intent.ACTION_VIEW, u).addCategory(Intent.CATEGORY_BROWSABLE));
      } catch (RuntimeException e) { Log.w(TAG, "no browser", e); }
      return true;
    }
    @Override public boolean onRenderProcessGone(WebView v, RenderProcessGoneDetail d) { // out of memory: start the page again
      if (picking != null) { picking.onReceiveValue(null); picking = null; }
      root.removeAllViews();
      v.destroy();
      build();
      return true;
    }
  }

  private class Asks extends WebChromeClient {
    @Override public boolean onShowFileChooser(WebView v, ValueCallback<Uri[]> to, FileChooserParams p) {
      if (picking != null) picking.onReceiveValue(null);
      picking = to;
      // Every file, because phones often don't know what a .json is. The page checks what it gets.
      Intent i = new Intent(Intent.ACTION_GET_CONTENT).addCategory(Intent.CATEGORY_OPENABLE).setType("*/*");
      try { startActivityForResult(i, PICK); }
      catch (RuntimeException e) { Log.w(TAG, "pick", e); picking = null; to.onReceiveValue(null); }
      return true;
    }
  }

  @Override protected void onActivityResult(int code, int result, Intent data) {
    super.onActivityResult(code, result, data);
    if (code != PICK || picking == null) return;
    Uri u = result == RESULT_OK && data != null ? data.getData() : null;
    picking.onReceiveValue(u != null && "content".equals(u.getScheme()) ? new Uri[] {u} : null); // only what another app hands over
    picking = null;
  }

  /** The bars of the phone match the page. */
  private void bars(boolean dark) {
    root.setBackgroundColor(dark ? DARK : LIGHT);
    web.setBackgroundColor(dark ? DARK : LIGHT);
    if (Build.VERSION.SDK_INT >= 30) {
      int both = WindowInsetsController.APPEARANCE_LIGHT_STATUS_BARS | WindowInsetsController.APPEARANCE_LIGHT_NAVIGATION_BARS;
      WindowInsetsController c = getWindow().getInsetsController();
      if (c != null) c.setSystemBarsAppearance(dark ? 0 : both, both);
    } else getWindow().getDecorView().setSystemUiVisibility(dark ? 0 : View.SYSTEM_UI_FLAG_LIGHT_STATUS_BAR | View.SYSTEM_UI_FLAG_LIGHT_NAVIGATION_BAR);
  }

  private void back() { web.evaluateJavascript("window.phoneBack?phoneBack():false", did -> { if (!"true".equals(did)) moveTaskToBack(true); }); }
  @SuppressWarnings("deprecation") @Override public void onBackPressed() { back(); } // before Android 13

  @Override protected void onPause() { super.onPause(); web.onPause(); }
  @Override protected void onResume() { super.onResume(); web.onResume(); }
  @Override protected void onDestroy() { root.removeAllViews(); web.destroy(); super.onDestroy(); }
}
