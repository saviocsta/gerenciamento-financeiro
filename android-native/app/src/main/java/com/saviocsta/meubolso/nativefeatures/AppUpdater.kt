package com.saviocsta.meubolso.nativefeatures

import android.content.Context
import android.content.Intent
import android.net.Uri
import android.provider.Settings
import androidx.core.content.FileProvider
import com.saviocsta.meubolso.BuildConfig
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import kotlinx.serialization.Serializable
import kotlinx.serialization.json.Json
import okhttp3.OkHttpClient
import okhttp3.Request
import java.io.File
import java.io.FileOutputStream
import java.util.concurrent.TimeUnit

@Serializable
data class RemoteAndroidVersion(
    val versionCode: Int = 0,
    val versionName: String = "",
    val downloadUrl: String = "",
    val releaseUrl: String = "",
    val notes: List<String> = emptyList(),
)

sealed interface AppUpdateState {
    data object Idle : AppUpdateState
    data object Checking : AppUpdateState
    data object UpToDate : AppUpdateState
    data class Available(val release: RemoteAndroidVersion) : AppUpdateState
    data class Downloading(val release: RemoteAndroidVersion, val progress: Float) : AppUpdateState
    data class ReadyToInstall(val release: RemoteAndroidVersion, val apkFile: File) : AppUpdateState
    data class Error(val message: String) : AppUpdateState
}

/**
 * Atualizador 100% nativo in-app:
 * - Consulta o manifesto `android-version.json` no GitHub Releases
 * - Baixa o `.apk` com OkHttp mostrando progresso real em %
 * - Dispara direto o instalador do Android via FileProvider (sem depender do Chrome!)
 */
object AppUpdater {
    private const val VERSION_JSON_URL =
        "https://github.com/saviocsta/gerenciamento-financeiro/releases/download/android-latest/android-version.json"
    private const val FALLBACK_APK_URL =
        "https://github.com/saviocsta/gerenciamento-financeiro/releases/download/android-latest/MeuBolso-Android.apk"

    private val json = Json { ignoreUnknownKeys = true }
    private val http = OkHttpClient.Builder()
        .connectTimeout(15, TimeUnit.SECONDS)
        .readTimeout(60, TimeUnit.SECONDS)
        .followRedirects(true)
        .followSslRedirects(true)
        .build()

    suspend fun checkForUpdate(): Result<RemoteAndroidVersion?> = withContext(Dispatchers.IO) {
        try {
            val req = Request.Builder()
                .url("$VERSION_JSON_URL?t=${System.currentTimeMillis()}")
                .header("Accept", "application/json")
                .get()
                .build()

            http.newCall(req).execute().use { resp ->
                if (!resp.isSuccessful) {
                    return@withContext Result.failure(IllegalStateException("Não foi possível verificar atualizações (HTTP ${resp.code})."))
                }
                val body = resp.body?.string().orEmpty()
                val parsed = json.decodeFromString(RemoteAndroidVersion.serializer(), body)
                if (parsed.versionCode > BuildConfig.VERSION_CODE) {
                    Result.success(
                        parsed.copy(
                            downloadUrl = parsed.downloadUrl
                                .takeIf { it.startsWith("https://github.com/saviocsta/gerenciamento-financeiro/releases/") }
                                ?: FALLBACK_APK_URL,
                        ),
                    )
                } else {
                    Result.success(null)
                }
            }
        } catch (e: Exception) {
            Result.failure(IllegalStateException("Sem conexão para verificar atualizações.", e))
        }
    }

    suspend fun downloadApk(
        context: Context,
        release: RemoteAndroidVersion,
        onProgress: (Float) -> Unit,
    ): Result<File> = withContext(Dispatchers.IO) {
        try {
            val url = release.downloadUrl
                .takeIf { it.startsWith("https://github.com/saviocsta/gerenciamento-financeiro/releases/") }
                ?: FALLBACK_APK_URL

            val dir = File(context.cacheDir, "updates").apply { mkdirs() }
            val outFile = File(dir, "MeuBolso-v${release.versionCode}.apk")

            val req = Request.Builder().url(url).get().build()
            http.newCall(req).execute().use { resp ->
                if (!resp.isSuccessful) {
                    return@withContext Result.failure(IllegalStateException("Falha no download (HTTP ${resp.code})."))
                }
                val body = resp.body ?: return@withContext Result.failure(IllegalStateException("Resposta vazia."))
                val total = body.contentLength()
                var downloaded = 0L

                body.byteStream().use { input ->
                    FileOutputStream(outFile).use { output ->
                        val buf = ByteArray(16 * 1024)
                        var read: Int
                        while (input.read(buf).also { read = it } != -1) {
                            output.write(buf, 0, read)
                            downloaded += read
                            if (total > 0L) {
                                onProgress((downloaded.toFloat() / total.toFloat()).coerceIn(0f, 1f))
                            }
                        }
                        output.flush()
                    }
                }
            }
            onProgress(1f)
            Result.success(outFile)
        } catch (e: Exception) {
            Result.failure(IllegalStateException("Erro ao baixar atualização: ${e.message ?: "verifique sua internet"}", e))
        }
    }

    fun installApk(context: Context, apkFile: File): Boolean {
        if (!context.packageManager.canRequestPackageInstalls()) {
            val permIntent = Intent(
                Settings.ACTION_MANAGE_UNKNOWN_APP_SOURCES,
                Uri.parse("package:${context.packageName}"),
            ).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
            context.startActivity(permIntent)
            return false
        }
        val uri = FileProvider.getUriForFile(
            context,
            "${context.packageName}.fileprovider",
            apkFile,
        )
        val intent = Intent(Intent.ACTION_VIEW).apply {
            setDataAndType(uri, "application/vnd.android.package-archive")
            addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
            addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION)
        }
        context.startActivity(intent)
        return true
    }
}
