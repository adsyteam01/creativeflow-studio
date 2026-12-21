package com.creativeflow.studio

import android.Manifest
import android.annotation.SuppressLint
import android.app.DownloadManager
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.content.IntentFilter
import android.content.pm.PackageManager
import android.net.Uri
import android.os.Build
import android.os.Bundle
import android.os.Environment
import android.webkit.CookieManager
import android.webkit.JavascriptInterface
import android.webkit.URLUtil
import android.webkit.ValueCallback
import android.webkit.WebChromeClient
import android.webkit.WebResourceError
import android.webkit.WebResourceRequest
import android.webkit.WebSettings
import android.webkit.WebView
import android.webkit.WebViewClient
import android.widget.Toast
import androidx.activity.result.contract.ActivityResultContracts
import androidx.appcompat.app.AppCompatActivity
import androidx.core.app.NotificationCompat
import androidx.core.app.NotificationManagerCompat
import androidx.core.content.ContextCompat
import androidx.core.content.FileProvider
import androidx.swiperefreshlayout.widget.SwipeRefreshLayout
import java.io.File

class MainActivity : AppCompatActivity() {

    private lateinit var webView: WebView
    private lateinit var swipeRefresh: SwipeRefreshLayout
    private var fileUploadCallback: ValueCallback<Array<Uri>>? = null
    private val appUrl = "https://creativeflow-studio.vercel.app/"
    private val channelId = "creativeflow_workflow_alerts"
    private var notifCounter = 100
    private var pendingUpdateDownloadId: Long = -1L
    private var pendingUpdateFile: File? = null
    @Volatile
    private var pullToRefreshEnabled: Boolean = true

    private val downloadCompleteReceiver = object : BroadcastReceiver() {
        override fun onReceive(context: Context?, intent: Intent?) {
            val doneId = intent?.getLongExtra(DownloadManager.EXTRA_DOWNLOAD_ID, -1L) ?: -1L
            if (doneId != -1L && doneId == pendingUpdateDownloadId) {
                val apkFile = pendingUpdateFile
                pendingUpdateDownloadId = -1L
                if (apkFile != null && apkFile.exists()) {
                    launchApkInstaller(apkFile)
                }
            }
        }
    }

    private val fileChooserLauncher = registerForActivityResult(
        ActivityResultContracts.StartActivityForResult()
    ) { result ->
        val results = WebChromeClient.FileChooserParams.parseResult(result.resultCode, result.data)
        fileUploadCallback?.onReceiveValue(results)
        fileUploadCallback = null
    }

    private val notificationPermissionLauncher = registerForActivityResult(
        ActivityResultContracts.RequestPermission()
    ) { /* Permission handled gracefully */ }

    @SuppressLint("SetJavaScriptEnabled")
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)

        createNotificationChannel()
        requestNotificationPermissionIfNeeded()

        val filter = IntentFilter(DownloadManager.ACTION_DOWNLOAD_COMPLETE)
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
            registerReceiver(downloadCompleteReceiver, filter, Context.RECEIVER_EXPORTED)
        } else {
            registerReceiver(downloadCompleteReceiver, filter)
        }

        swipeRefresh = SwipeRefreshLayout(this)
        swipeRefresh.setColorSchemeColors(0xFF0284C7.toInt(), 0xFF0F172A.toInt())
        swipeRefresh.setOnChildScrollUpCallback { _, _ ->
            !pullToRefreshEnabled || webView.scrollY > 0
        }
        swipeRefresh.setOnRefreshListener {
            webView.reload()
        }

        webView = WebView(this)
        swipeRefresh.addView(webView)
        setContentView(swipeRefresh)

        val settings = webView.settings
        settings.javaScriptEnabled = true
        settings.domStorageEnabled = true
        settings.databaseEnabled = true
        settings.mediaPlaybackRequiresUserGesture = false
        settings.allowFileAccess = false
        settings.allowContentAccess = true
        settings.loadWithOverviewMode = true
        settings.useWideViewPort = true
        settings.cacheMode = WebSettings.LOAD_DEFAULT
        settings.mixedContentMode = WebSettings.MIXED_CONTENT_NEVER_ALLOW
        settings.setSupportMultipleWindows(false)

        CookieManager.getInstance().setAcceptCookie(true)
        CookieManager.getInstance().setAcceptThirdPartyCookies(webView, true)

        webView.addJavascriptInterface(AndroidBridge(), "AndroidBridge")

        webView.webChromeClient = object : WebChromeClient() {
            override fun onShowFileChooser(
                wv: WebView?,
                filePathCallback: ValueCallback<Array<Uri>>?,
                fileChooserParams: FileChooserParams?
            ): Boolean {
                fileUploadCallback?.onReceiveValue(null)
                fileUploadCallback = filePathCallback
                return try {
                    val intent = fileChooserParams?.createIntent() ?: Intent(Intent.ACTION_GET_CONTENT).apply {
                        addCategory(Intent.CATEGORY_OPENABLE)
                        type = "*/*"
                    }
                    fileChooserLauncher.launch(intent)
                    true
                } catch (_: Exception) {
                    fileUploadCallback = null
                    false
                }
            }
        }

        webView.webViewClient = object : WebViewClient() {
            override fun shouldOverrideUrlLoading(view: WebView?, request: WebResourceRequest?): Boolean {
                val uri = request?.url ?: return false
                val host = (uri.host ?: "").lowercase()
                if (host.contains("creativeflow-studio.vercel.app") ||
                    host.contains("accounts.google.com") ||
                    host.contains("firebaseapp.com")
                ) {
                    return false
                }
                return try {
                    startActivity(Intent(Intent.ACTION_VIEW, uri))
                    true
                } catch (_: Exception) {
                    false
                }
            }

            override fun onPageFinished(view: WebView?, url: String?) {
                super.onPageFinished(view, url)
                swipeRefresh.isRefreshing = false
            }

            override fun onReceivedError(
                view: WebView?,
                request: WebResourceRequest?,
                error: WebResourceError?
            ) {
                if (request?.isForMainFrame == true) {
                    swipeRefresh.isRefreshing = false
                    showOfflinePage(error?.description?.toString() ?: "Periksa koneksi internet Anda.")
                }
            }
        }

        webView.setDownloadListener { url, userAgent, contentDisposition, mimeType, _ ->
            val guessed = URLUtil.guessFileName(url, contentDisposition, mimeType)
            downloadToPublicDownloads(url, guessed, userAgent, mimeType)
        }

        if (savedInstanceState == null) {
            webView.loadUrl(appUrl)
        } else {
            webView.restoreState(savedInstanceState)
        }
    }

    private fun showOfflinePage(reason: String) {
        val safeReason = reason.replace("<", "&lt;").replace(">", "&gt;")
        val html = """
            <!doctype html>
            <html>
              <head>
                <meta charset="utf-8" />
                <meta name="viewport" content="width=device-width,initial-scale=1" />
                <style>
                  body{margin:0;min-height:100vh;display:flex;align-items:center;justify-content:center;padding:24px;
                  font-family:sans-serif;background:linear-gradient(145deg,#d6e6f5 0%,#e1ecf5 48%,#ebe8e1 100%);color:#0f172a}
                  .card{width:100%;max-width:340px;padding:28px;border-radius:24px;background:rgba(255,255,255,0.82);
                  border:1px solid rgba(255,255,255,0.92);box-shadow:0 16px 40px rgba(15,23,42,0.12);text-align:center}
                  h1{margin:0 0 8px;font-size:18px}
                  p{margin:0 0 20px;font-size:13px;color:#475569;line-height:1.5}
                  a{display:inline-block;padding:11px 22px;border-radius:14px;background:#0f172a;color:#fff;
                  text-decoration:none;font-size:13px;font-weight:700}
                </style>
              </head>
              <body>
                <div class="card">
                  <h1>Tidak Dapat Terhubung</h1>
                  <p>$safeReason</p>
                  <a href="$appUrl">Coba Lagi</a>
                </div>
              </body>
            </html>
        """.trimIndent()
        webView.loadDataWithBaseURL(null, html, "text/html", "utf-8", null)
    }

    private fun createNotificationChannel() {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            val channel = NotificationChannel(
                channelId,
                "Notifikasi Alur Kerja CreativeFlow",
                NotificationManager.IMPORTANCE_HIGH
            ).apply {
                description = "Pemberitahuan order video, revisi, ACC BM, dan jadwal posting (format lengkap seperti WA)."
                enableVibration(true)
            }
            val nm = getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager
            nm.createNotificationChannel(channel)
        }
    }

    private fun requestNotificationPermissionIfNeeded() {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
            if (ContextCompat.checkSelfPermission(this, Manifest.permission.POST_NOTIFICATIONS)
                != PackageManager.PERMISSION_GRANTED
            ) {
                notificationPermissionLauncher.launch(Manifest.permission.POST_NOTIFICATIONS)
            }
        }
    }

    private fun showWaStyleNotification(rawTitle: String, rawBody: String) {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU &&
            ContextCompat.checkSelfPermission(this, Manifest.permission.POST_NOTIFICATIONS)
            != PackageManager.PERMISSION_GRANTED
        ) {
            return
        }

        val cleanTitle = rawTitle.replace("*", "").trim().ifEmpty { "CreativeFlow Studio" }
        val cleanBody = rawBody.replace("*", "").trim().ifEmpty { "Ada pembaruan tugas baru." }

        val openIntent = Intent(this, MainActivity::class.java).apply {
            flags = Intent.FLAG_ACTIVITY_SINGLE_TOP or Intent.FLAG_ACTIVITY_CLEAR_TOP
        }
        val pendingIntent = PendingIntent.getActivity(
            this,
            0,
            openIntent,
            PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
        )

        val previewLine = cleanBody.lineSequence().firstOrNull { it.isNotBlank() } ?: cleanBody
        val builder = NotificationCompat.Builder(this, channelId)
            .setSmallIcon(R.mipmap.ic_launcher)
            .setContentTitle(cleanTitle)
            .setContentText(previewLine)
            .setStyle(NotificationCompat.BigTextStyle().bigText(cleanBody))
            .setPriority(NotificationCompat.PRIORITY_HIGH)
            .setAutoCancel(true)
            .setContentIntent(pendingIntent)

        NotificationManagerCompat.from(this).notify(++notifCounter, builder.build())
    }

    private fun downloadToPublicDownloads(
        url: String,
        filename: String?,
        userAgent: String? = null,
        mimeType: String? = null
    ) {
        try {
            val safeName = (filename ?: "video.mp4")
                .trim()
                .replace(Regex("[/\\\\:*?\"<>|]"), "_")
                .ifEmpty { "video.mp4" }
            val finalName = if (safeName.contains(".")) safeName else "$safeName.mp4"
            val req = DownloadManager.Request(Uri.parse(url)).apply {
                setTitle(finalName)
                setDescription("Mengunduh dari CreativeFlow Studio...")
                setNotificationVisibility(DownloadManager.Request.VISIBILITY_VISIBLE_NOTIFY_COMPLETED)
                setDestinationInExternalPublicDir(Environment.DIRECTORY_DOWNLOADS, finalName)
                setAllowedOverMetered(true)
                setAllowedOverRoaming(true)
                if (!userAgent.isNullOrBlank()) addRequestHeader("User-Agent", userAgent)
                if (!mimeType.isNullOrBlank()) setMimeType(mimeType)
            }
            val dm = getSystemService(Context.DOWNLOAD_SERVICE) as DownloadManager
            dm.enqueue(req)
            Toast.makeText(this, "Mengunduh $finalName ke Downloads...", Toast.LENGTH_SHORT).show()
        } catch (_: Exception) {
            try {
                startActivity(Intent(Intent.ACTION_VIEW, Uri.parse(url)))
            } catch (_: Exception) {
                Toast.makeText(this, "Gagal memulai unduhan.", Toast.LENGTH_SHORT).show()
            }
        }
    }

    private fun startInAppApkUpdate(url: String, filename: String?) {
        try {
            val safeName = (filename ?: "CreativeFlowStudio-update.apk")
                .trim()
                .replace(Regex("[/\\\\:*?\"<>|]"), "_")
                .ifEmpty { "CreativeFlowStudio-update.apk" }
            val finalName = if (safeName.endsWith(".apk", ignoreCase = true)) safeName else "$safeName.apk"
            val downloadsDir = Environment.getExternalStoragePublicDirectory(Environment.DIRECTORY_DOWNLOADS)
            val destFile = File(downloadsDir, finalName)
            if (destFile.exists()) destFile.delete()
            pendingUpdateFile = destFile

            val req = DownloadManager.Request(Uri.parse(url)).apply {
                setTitle("Update CreativeFlow Studio")
                setDescription("Mengunduh pembaruan aplikasi...")
                setNotificationVisibility(DownloadManager.Request.VISIBILITY_VISIBLE_NOTIFY_COMPLETED)
                setDestinationInExternalPublicDir(Environment.DIRECTORY_DOWNLOADS, finalName)
                setMimeType("application/vnd.android.package-archive")
                setAllowedOverMetered(true)
                setAllowedOverRoaming(true)
            }
            val dm = getSystemService(Context.DOWNLOAD_SERVICE) as DownloadManager
            pendingUpdateDownloadId = dm.enqueue(req)
            Toast.makeText(this, "Mengunduh pembaruan APK...", Toast.LENGTH_LONG).show()
        } catch (_: Exception) {
            try {
                startActivity(Intent(Intent.ACTION_VIEW, Uri.parse(url)))
            } catch (_: Exception) {
                Toast.makeText(this, "Gagal mengunduh pembaruan APK.", Toast.LENGTH_SHORT).show()
            }
        }
    }

    private fun launchApkInstaller(apkFile: File) {
        try {
            val apkUri = FileProvider.getUriForFile(
                this,
                "$packageName.fileprovider",
                apkFile
            )
            val installIntent = Intent(Intent.ACTION_VIEW).apply {
                setDataAndType(apkUri, "application/vnd.android.package-archive")
                addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION)
                addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
            }
            startActivity(installIntent)
        } catch (_: Exception) {
            Toast.makeText(
                this,
                "APK tersimpan di folder Downloads (${apkFile.name}). Ketuk untuk install.",
                Toast.LENGTH_LONG
            ).show()
        }
    }

    inner class AndroidBridge {
        @JavascriptInterface
        fun notify(title: String?, body: String?) {
            runOnUiThread {
                showWaStyleNotification(title ?: "CreativeFlow Studio", body ?: "")
            }
        }

        @JavascriptInterface
        fun setBadge(@Suppress("UNUSED_PARAMETER") count: Int) {
            // Reserved for launcher badge compatibility
        }

        @JavascriptInterface
        fun setPullToRefreshEnabled(enabled: Boolean) {
            pullToRefreshEnabled = enabled
            runOnUiThread {
                swipeRefresh.isEnabled = enabled
                if (!enabled && swipeRefresh.isRefreshing) {
                    swipeRefresh.isRefreshing = false
                }
            }
        }

        @JavascriptInterface
        fun getAppVersionCode(): Int {
            return try {
                val pInfo = packageManager.getPackageInfo(packageName, 0)
                if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.P) {
                    pInfo.longVersionCode.toInt()
                } else {
                    @Suppress("DEPRECATION")
                    pInfo.versionCode
                }
            } catch (_: Exception) {
                1
            }
        }

        @JavascriptInterface
        fun getAppVersionName(): String {
            return try {
                packageManager.getPackageInfo(packageName, 0).versionName ?: "1.0.0"
            } catch (_: Exception) {
                "1.0.0"
            }
        }

        @JavascriptInterface
        fun installUpdate(url: String?, filename: String?) {
            if (url.isNullOrBlank()) return
            runOnUiThread {
                startInAppApkUpdate(url, filename)
            }
        }

        @JavascriptInterface
        fun downloadFile(url: String?, filename: String?) {
            if (url.isNullOrBlank()) return
            runOnUiThread {
                downloadToPublicDownloads(url, filename)
            }
        }

        @JavascriptInterface
        fun openExternal(url: String?) {
            if (url.isNullOrBlank()) return
            runOnUiThread {
                try {
                    startActivity(Intent(Intent.ACTION_VIEW, Uri.parse(url)))
                } catch (_: Exception) {}
            }
        }
    }

    override fun onPause() {
        super.onPause()
        CookieManager.getInstance().flush()
    }

    override fun onDestroy() {
        try {
            unregisterReceiver(downloadCompleteReceiver)
        } catch (_: Exception) {}
        super.onDestroy()
    }

    override fun onSaveInstanceState(outState: Bundle) {
        super.onSaveInstanceState(outState)
        webView.saveState(outState)
    }

    @Deprecated("Deprecated in Java")
    override fun onBackPressed() {
        webView.evaluateJavascript(
            "(function(){ return (window.__cfNav && typeof window.__cfNav.back === 'function') ? Boolean(window.__cfNav.back()) : false; })()"
        ) { result ->
            if (result != "true") {
                if (webView.canGoBack()) {
                    webView.goBack()
                } else {
                    @Suppress("DEPRECATION")
                    super.onBackPressed()
                }
            }
        }
    }
}
