package com.saviocsta.meubolso.core.auth

import android.content.Context
import android.content.SharedPreferences
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.serialization.Serializable
import kotlinx.serialization.builtins.ListSerializer
import kotlinx.serialization.json.Json

data class AuthSession(
    val userId: String,
    val email: String,
    val accessToken: String,
    val refreshToken: String,
    val expiresAtEpochSec: Long,
)

@Serializable
data class FinancialGoal(
    val id: String,
    val planId: String,
    val name: String,
    val targetCents: Long,
    val currentCents: Long,
    val color: String = "#3FB6A0",
)

class SessionManager(context: Context) {
    private val prefs: SharedPreferences =
        context.getSharedPreferences("meubolso_native_session", Context.MODE_PRIVATE)
    private val json = Json { ignoreUnknownKeys = true }

    private val _session = MutableStateFlow(loadSession())
    val session: StateFlow<AuthSession?> = _session.asStateFlow()

    private val _activePlanId = MutableStateFlow(prefs.getString(KEY_ACTIVE_PLAN_ID, null))
    val activePlanId: StateFlow<String?> = _activePlanId.asStateFlow()

    private val _hideValues = MutableStateFlow(prefs.getBoolean(KEY_HIDE_VALUES, false))
    val hideValues: StateFlow<Boolean> = _hideValues.asStateFlow()

    private val _biometricEnabled = MutableStateFlow(prefs.getBoolean(KEY_BIOMETRIC_ENABLED, false))
    val biometricEnabled: StateFlow<Boolean> = _biometricEnabled.asStateFlow()

    private val _isLightTheme = MutableStateFlow(prefs.getBoolean(KEY_LIGHT_THEME, false))
    val isLightTheme: StateFlow<Boolean> = _isLightTheme.asStateFlow()

    private val _lastSyncAtMs = MutableStateFlow(prefs.getLong(KEY_LAST_SYNC_MS, 0L))
    val lastSyncAtMs: StateFlow<Long> = _lastSyncAtMs.asStateFlow()

    private val _goals = MutableStateFlow(loadGoals())
    val goals: StateFlow<List<FinancialGoal>> = _goals.asStateFlow()

    private val _onboardingSeenUsers = MutableStateFlow(
        prefs.getStringSet(KEY_ONBOARDING_SEEN_USERS, emptySet())?.toSet() ?: emptySet(),
    )
    val onboardingSeenUsers: StateFlow<Set<String>> = _onboardingSeenUsers.asStateFlow()

    fun hasSeenOnboarding(userId: String): Boolean = userId in _onboardingSeenUsers.value

    fun markOnboardingSeen(userId: String) {
        val next = _onboardingSeenUsers.value + userId
        prefs.edit().putStringSet(KEY_ONBOARDING_SEEN_USERS, next).apply()
        _onboardingSeenUsers.value = next
    }

    fun resetOnboarding(userId: String) {
        val next = _onboardingSeenUsers.value - userId
        prefs.edit().putStringSet(KEY_ONBOARDING_SEEN_USERS, next).apply()
        _onboardingSeenUsers.value = next
    }

    private fun loadGoals(): List<FinancialGoal> {
        val raw = prefs.getString(KEY_GOALS_JSON, null) ?: return emptyList()
        return runCatching {
            json.decodeFromString(ListSerializer(FinancialGoal.serializer()), raw)
        }.getOrDefault(emptyList())
    }

    fun saveGoals(list: List<FinancialGoal>) {
        val encoded = json.encodeToString(ListSerializer(FinancialGoal.serializer()), list)
        prefs.edit().putString(KEY_GOALS_JSON, encoded).apply()
        _goals.value = list
    }

    private fun loadSession(): AuthSession? {
        val userId = prefs.getString(KEY_USER_ID, null) ?: return null
        val access = prefs.getString(KEY_ACCESS_TOKEN, null) ?: return null
        val refresh = prefs.getString(KEY_REFRESH_TOKEN, null) ?: return null
        val email = prefs.getString(KEY_EMAIL, "") ?: ""
        val exp = prefs.getLong(KEY_EXPIRES_AT, 0L)
        return AuthSession(
            userId = userId,
            email = email,
            accessToken = access,
            refreshToken = refresh,
            expiresAtEpochSec = exp,
        )
    }

    fun saveSession(session: AuthSession) {
        prefs.edit()
            .putString(KEY_USER_ID, session.userId)
            .putString(KEY_EMAIL, session.email)
            .putString(KEY_ACCESS_TOKEN, session.accessToken)
            .putString(KEY_REFRESH_TOKEN, session.refreshToken)
            .putLong(KEY_EXPIRES_AT, session.expiresAtEpochSec)
            .apply()
        _session.value = session
    }

    fun setActivePlanId(planId: String?) {
        prefs.edit().putString(KEY_ACTIVE_PLAN_ID, planId).apply()
        _activePlanId.value = planId
    }

    fun setHideValues(hidden: Boolean) {
        prefs.edit().putBoolean(KEY_HIDE_VALUES, hidden).apply()
        _hideValues.value = hidden
    }

    fun toggleHideValues() {
        setHideValues(!_hideValues.value)
    }

    fun setBiometricEnabled(enabled: Boolean) {
        prefs.edit().putBoolean(KEY_BIOMETRIC_ENABLED, enabled).apply()
        _biometricEnabled.value = enabled
    }

    fun setLightTheme(enabled: Boolean) {
        prefs.edit().putBoolean(KEY_LIGHT_THEME, enabled).apply()
        _isLightTheme.value = enabled
    }

    fun setLastSyncAtMs(timestampMs: Long) {
        prefs.edit().putLong(KEY_LAST_SYNC_MS, timestampMs).apply()
        _lastSyncAtMs.value = timestampMs
    }

    fun clearSession() {
        prefs.edit()
            .remove(KEY_USER_ID)
            .remove(KEY_EMAIL)
            .remove(KEY_ACCESS_TOKEN)
            .remove(KEY_REFRESH_TOKEN)
            .remove(KEY_EXPIRES_AT)
            .remove(KEY_ACTIVE_PLAN_ID)
            .remove(KEY_LAST_SYNC_MS)
            .apply()
        _session.value = null
        _activePlanId.value = null
        _lastSyncAtMs.value = 0L
    }

    companion object {
        private const val KEY_USER_ID = "user_id"
        private const val KEY_EMAIL = "email"
        private const val KEY_ACCESS_TOKEN = "access_token"
        private const val KEY_REFRESH_TOKEN = "refresh_token"
        private const val KEY_EXPIRES_AT = "expires_at"
        private const val KEY_ACTIVE_PLAN_ID = "active_plan_id"
        private const val KEY_HIDE_VALUES = "hide_values"
        private const val KEY_BIOMETRIC_ENABLED = "biometric_enabled"
        private const val KEY_LIGHT_THEME = "light_theme"
        private const val KEY_LAST_SYNC_MS = "last_sync_ms"
        private const val KEY_GOALS_JSON = "financial_goals_json"
        private const val KEY_ONBOARDING_SEEN_USERS = "onboarding_seen_users"
    }
}
