package com.huntpdf.app;

import android.app.Activity;
import android.app.KeyguardManager;
import android.content.ContentResolver;
import android.content.Context;
import android.content.Intent;
import android.database.Cursor;
import android.net.Uri;
import android.os.Bundle;
import android.os.CancellationSignal;
import android.os.ParcelFileDescriptor;
import android.print.PageRange;
import android.print.PrintAttributes;
import android.print.PrintDocumentAdapter;
import android.print.PrintDocumentInfo;
import android.print.PrintManager;
import android.provider.OpenableColumns;
import android.speech.RecognizerIntent;
import android.view.WindowManager;
import android.webkit.MimeTypeMap;
import androidx.activity.result.ActivityResult;
import androidx.core.content.IntentCompat;
import com.getcapacitor.JSArray;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.ActivityCallback;
import com.getcapacitor.annotation.CapacitorPlugin;
import java.io.File;
import java.io.FileInputStream;
import java.io.FileOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.util.ArrayList;
import java.util.List;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;

/** Save to the phone, print, and "Open with HuntPDF" / "Share to HuntPDF". */
@CapacitorPlugin(name = "HuntDevice")
public class HuntDevicePlugin extends Plugin {

    private final ExecutorService io = Executors.newSingleThreadExecutor();
    private final List<Uri> waiting = new ArrayList<>();

    @Override
    public void load() {
        collect(getActivity().getIntent());
    }

    @Override
    protected void handleOnNewIntent(Intent intent) {
        if (collect(intent)) notifyListeners("opened", new JSObject(), true);
    }

    @Override
    protected void handleOnDestroy() {
        io.shutdown();
    }

    private boolean collect(Intent intent) {
        if (intent == null || intent.getAction() == null) return false;
        // reopening from "Recent apps" repeats the old intent: do not open that file again
        if ((intent.getFlags() & Intent.FLAG_ACTIVITY_LAUNCHED_FROM_HISTORY) != 0) return false;
        List<Uri> found = new ArrayList<>();
        switch (intent.getAction()) {
            case Intent.ACTION_VIEW -> {
                if (intent.getData() != null) found.add(intent.getData());
            }
            case Intent.ACTION_SEND -> {
                Uri u = IntentCompat.getParcelableExtra(intent, Intent.EXTRA_STREAM, Uri.class);
                if (u != null) found.add(u);
            }
            case Intent.ACTION_SEND_MULTIPLE -> {
                List<Uri> l = IntentCompat.getParcelableArrayListExtra(intent, Intent.EXTRA_STREAM, Uri.class);
                if (l != null) found.addAll(l);
            }
            default -> {
                return false;
            }
        }
        // only content:// links that the other app chose to share; never raw paths into private folders
        found.removeIf((u) -> u == null || !ContentResolver.SCHEME_CONTENT.equals(u.getScheme()));
        synchronized (waiting) {
            waiting.addAll(found);
        }
        intent.setAction(Intent.ACTION_MAIN);
        return !found.isEmpty();
    }

    @PluginMethod
    public void takeOpened(PluginCall call) {
        final List<Uri> uris;
        synchronized (waiting) {
            uris = new ArrayList<>(waiting);
            waiting.clear();
        }
        io.execute(() -> {
            JSArray files = new JSArray();
            ContentResolver cr = getContext().getContentResolver();
            File dir = new File(getContext().getCacheDir(), "opened");
            File[] old = dir.listFiles();
            if (old != null && !uris.isEmpty()) for (File f : old) f.delete();
            dir.mkdirs();
            int n = 0;
            for (Uri u : uris) {
                String mime = cr.getType(u);
                File copy = new File(dir, System.currentTimeMillis() + "-" + n++);
                try (InputStream in = cr.openInputStream(u); OutputStream out = new FileOutputStream(copy)) {
                    if (in == null) throw new IOException("no data");
                    pump(in, out);
                    JSObject o = new JSObject();
                    o.put("path", copy.getAbsolutePath());
                    o.put("name", nameOf(cr, u, mime));
                    o.put("mime", mime == null ? "" : mime);
                    files.put(o);
                } catch (IOException | SecurityException e) {
                    call.reject("That file could not be opened.");
                    return;
                }
            }
            JSObject r = new JSObject();
            r.put("files", files);
            call.resolve(r);
        });
    }

    private static String nameOf(ContentResolver cr, Uri u, String mime) {
        String name = null;
        try (Cursor c = cr.query(u, new String[] { OpenableColumns.DISPLAY_NAME }, null, null, null)) {
            if (c != null && c.moveToFirst()) name = c.getString(0);
        } catch (RuntimeException ignored) {
            // some apps do not answer; the fallback name is used
        }
        if (name == null || name.isEmpty()) name = "document";
        if (!name.contains(".") && mime != null) {
            String ext = MimeTypeMap.getSingleton().getExtensionFromMimeType(mime);
            if (ext != null) name += "." + ext;
        }
        return name;
    }

    /** The file the app just wrote. Only files inside HuntPDF's own storage are accepted. */
    private File shared(PluginCall call) throws IOException {
        String path = Uri.parse(call.getString("uri", "")).getPath();
        if (path == null) throw new IOException("no file given");
        File f = new File(path).getCanonicalFile();
        String own = getContext().getDataDir().getCanonicalPath() + File.separator;
        if (!f.getPath().startsWith(own) || !f.isFile()) throw new IOException("not a HuntPDF file: " + f);
        return f;
    }

    @PluginMethod
    public void save(PluginCall call) {
        Intent i = new Intent(Intent.ACTION_CREATE_DOCUMENT)
            .addCategory(Intent.CATEGORY_OPENABLE)
            .setType(call.getString("mime", "application/octet-stream"))
            .putExtra(Intent.EXTRA_TITLE, call.getString("name", "document"));
        try {
            startActivityForResult(call, i, "saved");
        } catch (android.content.ActivityNotFoundException e) {
            call.reject("This device has no way to choose a folder. Use Share instead.");
        }
    }

    @ActivityCallback
    private void saved(PluginCall call, ActivityResult result) {
        if (call == null) return;
        Uri to = result.getResultCode() == Activity.RESULT_OK && result.getData() != null ? result.getData().getData() : null;
        JSObject r = new JSObject();
        r.put("saved", to != null);
        if (to == null) {
            call.resolve(r);
            return;
        }
        io.execute(() -> {
            try (InputStream in = new FileInputStream(shared(call)); OutputStream out = getContext().getContentResolver().openOutputStream(to, "w")) {
                if (out == null) throw new IOException("no place to write");
                pump(in, out);
                call.resolve(r);
            } catch (IOException | SecurityException e) {
                call.reject("The file could not be saved there. Try another folder.", new IOException(e));
            }
        });
    }

    @PluginMethod
    public void print(PluginCall call) {
        final File file;
        try {
            file = shared(call);
        } catch (IOException e) {
            call.reject("The file could not be printed.", e);
            return;
        }
        String name = call.getString("name", "document.pdf");
        getActivity().runOnUiThread(() -> {
            PrintManager pm = (PrintManager) getActivity().getSystemService(Context.PRINT_SERVICE);
            if (pm == null) {
                call.reject("Printing is not available on this device.");
                return;
            }
            pm.print(name, new PdfPrint(file, name), new PrintAttributes.Builder().build());
            call.resolve();
        });
    }

    private static final class PdfPrint extends PrintDocumentAdapter {

        private final File file;
        private final String name;

        PdfPrint(File file, String name) {
            this.file = file;
            this.name = name;
        }

        @Override
        public void onLayout(PrintAttributes before, PrintAttributes after, CancellationSignal stop, LayoutResultCallback cb, Bundle extras) {
            if (stop.isCanceled()) {
                cb.onLayoutCancelled();
                return;
            }
            cb.onLayoutFinished(
                new PrintDocumentInfo.Builder(name).setContentType(PrintDocumentInfo.CONTENT_TYPE_DOCUMENT).build(),
                !after.equals(before)
            );
        }

        @Override
        public void onWrite(PageRange[] pages, ParcelFileDescriptor to, CancellationSignal stop, WriteResultCallback cb) {
            try (InputStream in = new FileInputStream(file); OutputStream out = new FileOutputStream(to.getFileDescriptor())) {
                pump(in, out);
                cb.onWriteFinished(new PageRange[] { PageRange.ALL_PAGES });
            } catch (IOException e) {
                cb.onWriteFailed(null);
            }
        }
    }

    /* App lock: the phone shows its own fingerprint, face or PIN window; HuntPDF only hears yes or no. */

    private KeyguardManager keyguard() {
        return (KeyguardManager) getContext().getSystemService(Context.KEYGUARD_SERVICE);
    }

    @PluginMethod
    public void canLock(PluginCall call) {
        KeyguardManager k = keyguard();
        JSObject r = new JSObject();
        r.put("ok", k != null && k.isDeviceSecure());
        call.resolve(r);
    }

    @PluginMethod
    @SuppressWarnings("deprecation") // works on every supported Android version and needs no extra library
    public void unlock(PluginCall call) {
        KeyguardManager k = keyguard();
        Intent i = k == null ? null : k.createConfirmDeviceCredentialIntent(call.getString("title", "HuntPDF"), null);
        if (i == null) call.reject("This phone has no screen lock.");
        else startActivityForResult(call, i, "unlocked");
    }

    @ActivityCallback
    private void unlocked(PluginCall call, ActivityResult result) {
        if (call == null) return;
        JSObject r = new JSObject();
        r.put("ok", result.getResultCode() == Activity.RESULT_OK);
        call.resolve(r);
    }

    /** While app lock is on, documents do not show in "Recent apps" and cannot be screenshotted. */
    @PluginMethod
    public void hidePreview(PluginCall call) {
        boolean on = Boolean.TRUE.equals(call.getBoolean("on", false));
        getActivity().runOnUiThread(() -> {
            if (on) getActivity().getWindow().addFlags(WindowManager.LayoutParams.FLAG_SECURE);
            else getActivity().getWindow().clearFlags(WindowManager.LayoutParams.FLAG_SECURE);
            call.resolve();
        });
    }

    /* Voice orders: the phone's own speech window listens and hands over the words. HuntPDF needs no microphone permission and never gets the sound. */

    private static Intent speech(PluginCall call) {
        String lang = call.getString("lang", "en");
        return new Intent(RecognizerIntent.ACTION_RECOGNIZE_SPEECH)
            .putExtra(RecognizerIntent.EXTRA_LANGUAGE_MODEL, RecognizerIntent.LANGUAGE_MODEL_FREE_FORM)
            .putExtra(RecognizerIntent.EXTRA_LANGUAGE, lang)
            .putExtra(RecognizerIntent.EXTRA_LANGUAGE_PREFERENCE, lang)
            .putExtra(RecognizerIntent.EXTRA_MAX_RESULTS, 5)
            .putExtra(RecognizerIntent.EXTRA_PROMPT, call.getString("prompt", "HuntPDF"));
    }

    @PluginMethod
    public void canHear(PluginCall call) {
        JSObject r = new JSObject();
        r.put("ok", speech(call).resolveActivity(getContext().getPackageManager()) != null);
        call.resolve(r);
    }

    @PluginMethod
    public void hear(PluginCall call) {
        try {
            startActivityForResult(call, speech(call), "heardAll");
        } catch (android.content.ActivityNotFoundException | SecurityException e) {
            call.reject("off");
        }
    }

    @ActivityCallback
    private void heardAll(PluginCall call, ActivityResult result) {
        if (call == null) return;
        if (result.getResultCode() == Activity.RESULT_CANCELED) {
            call.reject("stopped");
            return;
        }
        ArrayList<String> said = result.getData() == null ? null : result.getData().getStringArrayListExtra(RecognizerIntent.EXTRA_RESULTS);
        if (result.getResultCode() != Activity.RESULT_OK && result.getResultCode() != RecognizerIntent.RESULT_NO_MATCH) {
            call.reject("off");
            return;
        }
        JSObject r = new JSObject();
        r.put("said", said == null ? new JSArray() : new JSArray(said));
        call.resolve(r);
    }

    @PluginMethod
    public void stopHearing(PluginCall call) {
        call.resolve(); // the phone's window has its own way out
    }

    private static void pump(InputStream in, OutputStream out) throws IOException {
        byte[] b = new byte[65536];
        for (int n; (n = in.read(b)) > 0; ) out.write(b, 0, n);
    }
}
