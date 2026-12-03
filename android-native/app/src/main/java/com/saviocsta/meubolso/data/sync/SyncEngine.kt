package com.saviocsta.meubolso.data.sync

import android.content.Context
import androidx.work.Constraints
import androidx.work.ExistingWorkPolicy
import androidx.work.NetworkType
import androidx.work.OneTimeWorkRequestBuilder
import androidx.work.WorkManager
import com.saviocsta.meubolso.core.auth.SessionManager
import com.saviocsta.meubolso.data.local.MeuBolsoDao
import com.saviocsta.meubolso.data.local.PendingSyncOpEntity
import com.saviocsta.meubolso.data.remote.AccountDto
import com.saviocsta.meubolso.data.remote.CategoryDto
import com.saviocsta.meubolso.data.remote.CreditCardDto
import com.saviocsta.meubolso.data.remote.CreditCardStatementDto
import com.saviocsta.meubolso.data.remote.HolidayDto
import com.saviocsta.meubolso.data.remote.PayEventDto
import com.saviocsta.meubolso.data.remote.PayScheduleDto
import com.saviocsta.meubolso.data.remote.PlanDto
import com.saviocsta.meubolso.data.remote.ProfileActivePlanDto
import com.saviocsta.meubolso.data.remote.SupabaseClient
import com.saviocsta.meubolso.data.remote.TransactionDto
import com.saviocsta.meubolso.data.remote.toEntity
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.async
import kotlinx.coroutines.coroutineScope
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.sync.Mutex
import kotlinx.coroutines.sync.withLock
import kotlinx.coroutines.withContext
import kotlinx.serialization.builtins.ListSerializer

sealed interface SyncStatus {
    data object Idle : SyncStatus
    data object Syncing : SyncStatus
    data class Error(val message: String) : SyncStatus
}

class SyncEngine(
    private val context: Context,
    private val dao: MeuBolsoDao,
    private val supabase: SupabaseClient,
    private val sessionManager: SessionManager,
) {
    private val mutex = Mutex()
    private val _status = MutableStateFlow<SyncStatus>(SyncStatus.Idle)
    val status: StateFlow<SyncStatus> = _status.asStateFlow()

    suspend fun enqueueOperation(
        tableName: String,
        recordId: String,
        operation: String,
        payloadJson: String,
    ) {
        dao.insertPendingSyncOp(
            PendingSyncOpEntity(
                tableName = tableName,
                recordId = recordId,
                operation = operation,
                payloadJson = payloadJson,
            ),
        )
        scheduleBackgroundSync()
    }

    fun scheduleBackgroundSync() {
        val constraints = Constraints.Builder()
            .setRequiredNetworkType(NetworkType.CONNECTED)
            .build()
        val req = OneTimeWorkRequestBuilder<SyncWorker>()
            .setConstraints(constraints)
            .build()
        WorkManager.getInstance(context)
            .enqueueUniqueWork("meubolso_sync", ExistingWorkPolicy.REPLACE, req)
    }

    suspend fun syncNow(): Result<Unit> = mutex.withLock {
        withContext(Dispatchers.IO) {
            if (sessionManager.session.value == null) {
                return@withContext Result.success(Unit)
            }
            _status.value = SyncStatus.Syncing
            try {
                // 1) Empurra primeiro todas as alterações feitas offline
                val pendingOps = dao.getPendingSyncOps()
                for (op in pendingOps) {
                    when (op.operation) {
                        "upsert" -> supabase.restUpsert(op.tableName, op.payloadJson)
                        "update" -> supabase.restPatchById(op.tableName, op.recordId, op.payloadJson)
                        "delete" -> supabase.restDeleteById(op.tableName, op.recordId)
                    }
                    dao.deletePendingSyncOp(op.opId)
                }

                // 2) Baixa snapshot completo do Supabase em paralelo
                val json = supabase.json
                coroutineScope {
                    val plansDef = async {
                        json.decodeFromString(
                            ListSerializer(PlanDto.serializer()),
                            supabase.restGet("plans", "select=*&order=sort_order.asc&limit=200"),
                        )
                    }
                    val profileDef = async {
                        runCatching {
                            json.decodeFromString(
                                ListSerializer(ProfileActivePlanDto.serializer()),
                                supabase.restGet("profiles", "select=active_plan_id&limit=1"),
                            ).firstOrNull()?.activePlanId
                        }.getOrNull()
                    }
                    val accountsDef = async {
                        json.decodeFromString(
                            ListSerializer(AccountDto.serializer()),
                            supabase.restGet("accounts", "select=*&order=sort_order.asc&limit=500"),
                        )
                    }
                    val cardsDef = async {
                        json.decodeFromString(
                            ListSerializer(CreditCardDto.serializer()),
                            supabase.restGet("credit_cards", "select=*&limit=200"),
                        )
                    }
                    val statementsDef = async {
                        json.decodeFromString(
                            ListSerializer(CreditCardStatementDto.serializer()),
                            supabase.restGet("credit_card_statements", "select=*&limit=2000"),
                        )
                    }
                    val categoriesDef = async {
                        json.decodeFromString(
                            ListSerializer(CategoryDto.serializer()),
                            supabase.restGet("categories", "select=*&order=sort_order.asc&limit=1000"),
                        )
                    }
                    val transactionsDef = async {
                        json.decodeFromString(
                            ListSerializer(TransactionDto.serializer()),
                            supabase.restGet(
                                "transactions",
                                "select=*&deleted_at=is.null&order=date.desc&limit=5000",
                            ),
                        )
                    }
                    val schedulesDef = async {
                        json.decodeFromString(
                            ListSerializer(PayScheduleDto.serializer()),
                            supabase.restGet("pay_schedules", "select=*&limit=500"),
                        )
                    }
                    val eventsDef = async {
                        json.decodeFromString(
                            ListSerializer(PayEventDto.serializer()),
                            supabase.restGet("pay_events", "select=*&limit=2000"),
                        )
                    }
                    val holidaysDef = async {
                        json.decodeFromString(
                            ListSerializer(HolidayDto.serializer()),
                            supabase.restGet("holidays", "select=*&limit=500"),
                        )
                    }

                    val plans = plansDef.await().map { it.toEntity() }
                    val remoteActivePlan = profileDef.await()

                    // Só substitui se não surgiram novas operações offline durante o pull
                    if (dao.getPendingSyncOps().isEmpty()) {
                        dao.replaceAllSnapshot(
                            plans = plans,
                            accounts = accountsDef.await().map { it.toEntity() },
                            cards = cardsDef.await().map { it.toEntity() },
                            statements = statementsDef.await().map { it.toEntity() },
                            categories = categoriesDef.await().map { it.toEntity() },
                            transactions = transactionsDef.await().map { it.toEntity() },
                            paySchedules = schedulesDef.await().map { it.toEntity() },
                            payEvents = eventsDef.await().map { it.toEntity() },
                            holidays = holidaysDef.await().map { it.toEntity() },
                        )
                    }

                    val currentActive = sessionManager.activePlanId.value
                    val validIds = plans.filter { !it.isArchived }.map { it.id }.toSet()
                    if (currentActive == null || currentActive !in validIds) {
                        val chosen = when {
                            remoteActivePlan != null && remoteActivePlan in validIds -> remoteActivePlan
                            else -> plans.firstOrNull { !it.isArchived }?.id
                        }
                        if (chosen != null) sessionManager.setActivePlanId(chosen)
                    }
                }

                sessionManager.setLastSyncAtMs(System.currentTimeMillis())
                _status.value = SyncStatus.Idle
                Result.success(Unit)
            } catch (e: Exception) {
                _status.value = SyncStatus.Error(e.message ?: "Offline · alterações salvas no celular")
                Result.failure(e)
            }
        }
    }
}
