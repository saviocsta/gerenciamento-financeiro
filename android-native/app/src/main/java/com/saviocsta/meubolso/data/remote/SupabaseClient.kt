package com.saviocsta.meubolso.data.remote

import com.saviocsta.meubolso.BuildConfig
import com.saviocsta.meubolso.core.auth.AuthSession
import com.saviocsta.meubolso.core.auth.SessionManager
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import kotlinx.serialization.json.Json
import kotlinx.serialization.json.buildJsonObject
import kotlinx.serialization.json.put
import okhttp3.MediaType.Companion.toMediaType
import okhttp3.OkHttpClient
import okhttp3.Request
import okhttp3.RequestBody.Companion.toRequestBody
import java.io.IOException
import java.net.URLEncoder
import java.util.concurrent.TimeUnit

class SupabaseClient(private val sessionManager: SessionManager) {

    val json = Json {
        ignoreUnknownKeys = true
        encodeDefaults = true
        explicitNulls = true
    }

    private val http = OkHttpClient.Builder()
        .connectTimeout(15, TimeUnit.SECONDS)
        .readTimeout(20, TimeUnit.SECONDS)
        .writeTimeout(20, TimeUnit.SECONDS)
        .build()

    private val baseUrl: String = BuildConfig.SUPABASE_URL.trimEnd('/')
    private val anonKey: String = BuildConfig.SUPABASE_ANON_KEY.trim()
    private val jsonMedia = "application/json; charset=utf-8".toMediaType()

    fun isConfigured(): Boolean = baseUrl.startsWith("https://") && anonKey.isNotBlank()

    fun buildGoogleOAuthUrl(): String {
        val redirect = URLEncoder.encode("meubolso://auth/callback", "UTF-8")
        return "$baseUrl/auth/v1/authorize?provider=google&redirect_to=$redirect"
    }

    suspend fun signInWithEmail(email: String, password: String): Result<AuthSession> =
        withContext(Dispatchers.IO) {
            if (!isConfigured()) {
                return@withContext Result.failure(IllegalStateException("Configuração Supabase ausente no APK."))
            }
            try {
                val payload = buildJsonObject {
                    put("email", email.trim())
                    put("password", password)
                }.toString()

                val req = Request.Builder()
                    .url("$baseUrl/auth/v1/token?grant_type=password")
                    .addHeader("apikey", anonKey)
                    .addHeader("Content-Type", "application/json")
                    .post(payload.toRequestBody(jsonMedia))
                    .build()

                http.newCall(req).execute().use { resp ->
                    val bodyStr = resp.body?.string().orEmpty()
                    val parsed = runCatching {
                        json.decodeFromString(SupabaseAuthResponseDto.serializer(), bodyStr)
                    }.getOrNull()

                    if (!resp.isSuccessful || parsed?.accessToken.isNullOrBlank() || parsed?.user == null) {
                        val msg = parsed?.errorDescription
                            ?: parsed?.msg
                            ?: parsed?.message
                            ?: "E-mail ou senha incorretos."
                        return@withContext Result.failure(IllegalStateException(msg))
                    }

                    val session = AuthSession(
                        userId = parsed.user.id,
                        email = parsed.user.email ?: email.trim(),
                        accessToken = parsed.accessToken!!,
                        refreshToken = parsed.refreshToken.orEmpty(),
                        expiresAtEpochSec = (System.currentTimeMillis() / 1000L) + parsed.expiresIn - 60L,
                    )
                    sessionManager.saveSession(session)
                    Result.success(session)
                }
            } catch (e: Exception) {
                Result.failure(IOException("Sem conexão para entrar. Verifique sua internet.", e))
            }
        }

    suspend fun signUpWithEmail(
        fullName: String,
        email: String,
        password: String,
    ): Result<AuthSession?> = withContext(Dispatchers.IO) {
        if (!isConfigured()) {
            return@withContext Result.failure(IllegalStateException("Configuração Supabase ausente no APK."))
        }
        try {
            val payload = buildJsonObject {
                put("email", email.trim())
                put("password", password)
                put(
                    "data",
                    buildJsonObject {
                        put("full_name", fullName.trim())
                    },
                )
            }.toString()

            val req = Request.Builder()
                .url("$baseUrl/auth/v1/signup")
                .addHeader("apikey", anonKey)
                .addHeader("Content-Type", "application/json")
                .post(payload.toRequestBody(jsonMedia))
                .build()

            http.newCall(req).execute().use { resp ->
                val bodyStr = resp.body?.string().orEmpty()
                val parsed = runCatching {
                    json.decodeFromString(SupabaseAuthResponseDto.serializer(), bodyStr)
                }.getOrNull()

                if (!resp.isSuccessful) {
                    val msg = parsed?.msg ?: parsed?.errorDescription ?: parsed?.message
                        ?: "Não foi possível criar sua conta."
                    return@withContext Result.failure(IllegalStateException(msg))
                }

                if (!parsed?.accessToken.isNullOrBlank() && parsed?.user != null) {
                    val session = AuthSession(
                        userId = parsed.user.id,
                        email = parsed.user.email ?: email.trim(),
                        accessToken = parsed.accessToken!!,
                        refreshToken = parsed.refreshToken.orEmpty(),
                        expiresAtEpochSec = (System.currentTimeMillis() / 1000L) + parsed.expiresIn - 60L,
                    )
                    sessionManager.saveSession(session)
                    return@withContext Result.success(session)
                }
                Result.success(null)
            }
        } catch (e: Exception) {
            Result.failure(IOException("Sem conexão para cadastrar.", e))
        }
    }

    suspend fun completeOAuthSession(accessToken: String, refreshToken: String): Result<AuthSession> =
        withContext(Dispatchers.IO) {
            try {
                val req = Request.Builder()
                    .url("$baseUrl/auth/v1/user")
                    .addHeader("apikey", anonKey)
                    .addHeader("Authorization", "Bearer $accessToken")
                    .get()
                    .build()

                http.newCall(req).execute().use { resp ->
                    val bodyStr = resp.body?.string().orEmpty()
                    if (!resp.isSuccessful) {
                        return@withContext Result.failure(IllegalStateException("Não foi possível validar o login Google."))
                    }
                    val user = json.decodeFromString(SupabaseUserDto.serializer(), bodyStr)
                    val session = AuthSession(
                        userId = user.id,
                        email = user.email.orEmpty(),
                        accessToken = accessToken,
                        refreshToken = refreshToken,
                        expiresAtEpochSec = (System.currentTimeMillis() / 1000L) + 3500L,
                    )
                    sessionManager.saveSession(session)
                    Result.success(session)
                }
            } catch (e: Exception) {
                Result.failure(e)
            }
        }

    suspend fun ensureFreshAccessToken(): String? = withContext(Dispatchers.IO) {
        val cur = sessionManager.session.value ?: return@withContext null
        val nowSec = System.currentTimeMillis() / 1000L
        if (cur.expiresAtEpochSec > nowSec + 30L) {
            return@withContext cur.accessToken
        }
        if (cur.refreshToken.isBlank()) return@withContext cur.accessToken

        try {
            val payload = buildJsonObject {
                put("refresh_token", cur.refreshToken)
            }.toString()

            val req = Request.Builder()
                .url("$baseUrl/auth/v1/token?grant_type=refresh_token")
                .addHeader("apikey", anonKey)
                .addHeader("Content-Type", "application/json")
                .post(payload.toRequestBody(jsonMedia))
                .build()

            http.newCall(req).execute().use { resp ->
                if (!resp.isSuccessful) return@withContext cur.accessToken
                val bodyStr = resp.body?.string().orEmpty()
                val parsed = json.decodeFromString(SupabaseAuthResponseDto.serializer(), bodyStr)
                val newAccess = parsed.accessToken ?: return@withContext cur.accessToken
                val refreshed = cur.copy(
                    accessToken = newAccess,
                    refreshToken = parsed.refreshToken ?: cur.refreshToken,
                    expiresAtEpochSec = (System.currentTimeMillis() / 1000L) + parsed.expiresIn - 60L,
                )
                sessionManager.saveSession(refreshed)
                newAccess
            }
        } catch (_: Exception) {
            cur.accessToken
        }
    }

    suspend fun restGet(table: String, queryParams: String = "select=*&limit=5000"): String =
        withContext(Dispatchers.IO) {
            val token = ensureFreshAccessToken()
                ?: throw IllegalStateException("Sessão expirada.")
            val req = Request.Builder()
                .url("$baseUrl/rest/v1/$table?$queryParams")
                .addHeader("apikey", anonKey)
                .addHeader("Authorization", "Bearer $token")
                .addHeader("Accept", "application/json")
                .get()
                .build()
            http.newCall(req).execute().use { resp ->
                val body = resp.body?.string().orEmpty()
                if (!resp.isSuccessful) {
                    throw IOException("HTTP ${resp.code} em $table: $body")
                }
                body
            }
        }

    suspend fun restUpsert(table: String, payloadJson: String) = withContext(Dispatchers.IO) {
        val token = ensureFreshAccessToken()
            ?: throw IllegalStateException("Sessão expirada.")
        val req = Request.Builder()
            .url("$baseUrl/rest/v1/$table")
            .addHeader("apikey", anonKey)
            .addHeader("Authorization", "Bearer $token")
            .addHeader("Content-Type", "application/json")
            .addHeader("Prefer", "resolution=merge-duplicates,return=minimal")
            .post(payloadJson.toRequestBody(jsonMedia))
            .build()
        http.newCall(req).execute().use { resp ->
            if (!resp.isSuccessful) {
                val err = resp.body?.string().orEmpty()
                throw IOException("Erro upsert $table (${resp.code}): $err")
            }
        }
    }

    suspend fun restPatchById(table: String, id: String, payloadJson: String) =
        withContext(Dispatchers.IO) {
            val token = ensureFreshAccessToken()
                ?: throw IllegalStateException("Sessão expirada.")
            val req = Request.Builder()
                .url("$baseUrl/rest/v1/$table?id=eq.$id")
                .addHeader("apikey", anonKey)
                .addHeader("Authorization", "Bearer $token")
                .addHeader("Content-Type", "application/json")
                .addHeader("Prefer", "return=minimal")
                .patch(payloadJson.toRequestBody(jsonMedia))
                .build()
            http.newCall(req).execute().use { resp ->
                if (!resp.isSuccessful) {
                    val err = resp.body?.string().orEmpty()
                    throw IOException("Erro patch $table (${resp.code}): $err")
                }
            }
        }

    suspend fun restDeleteById(table: String, id: String) = withContext(Dispatchers.IO) {
        val token = ensureFreshAccessToken()
            ?: throw IllegalStateException("Sessão expirada.")
        val req = Request.Builder()
            .url("$baseUrl/rest/v1/$table?id=eq.$id")
            .addHeader("apikey", anonKey)
            .addHeader("Authorization", "Bearer $token")
            .addHeader("Prefer", "return=minimal")
            .delete()
            .build()
            http.newCall(req).execute().use { resp ->
                if (!resp.isSuccessful) {
                    val err = resp.body?.string().orEmpty()
                    throw IOException("Erro delete $table (${resp.code}): $err")
                }
            }
        }

    suspend fun callWebApiPost(path: String, payloadJson: String): Result<String> =
        withContext(Dispatchers.IO) {
            val token = ensureFreshAccessToken()
                ?: return@withContext Result.failure(IllegalStateException("Sessão expirada."))
            try {
                val req = Request.Builder()
                    .url("https://meu-bolso-sigma-five.vercel.app$path")
                    .addHeader("Authorization", "Bearer $token")
                    .addHeader("Content-Type", "application/json")
                    .addHeader("Accept", "application/json")
                    .post(payloadJson.toRequestBody(jsonMedia))
                    .build()
                http.newCall(req).execute().use { resp ->
                    val body = resp.body?.string().orEmpty()
                    if (!resp.isSuccessful) {
                        return@withContext Result.failure(IOException("HTTP ${resp.code}: $body"))
                    }
                    Result.success(body)
                }
            } catch (e: Exception) {
                Result.failure(IOException("Sem conexão com o servidor.", e))
            }
        }
}
