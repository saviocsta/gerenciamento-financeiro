package com.saviocsta.meubolso.ui

import android.app.Application
import android.content.Intent
import androidx.core.content.FileProvider
import androidx.lifecycle.AndroidViewModel
import androidx.lifecycle.viewModelScope
import com.saviocsta.meubolso.AvailablePerDayWidgetProvider
import com.saviocsta.meubolso.MeuBolsoApp
import com.saviocsta.meubolso.core.auth.AuthSession
import com.saviocsta.meubolso.core.auth.FinancialGoal
import com.saviocsta.meubolso.data.local.AccountEntity
import com.saviocsta.meubolso.data.local.BankNotificationDraftEntity
import com.saviocsta.meubolso.data.local.CategoryEntity
import com.saviocsta.meubolso.data.local.CreditCardEntity
import com.saviocsta.meubolso.data.local.CreditCardStatementEntity
import com.saviocsta.meubolso.data.local.HolidayEntity
import com.saviocsta.meubolso.data.local.PayEventEntity
import com.saviocsta.meubolso.data.local.PayScheduleEntity
import com.saviocsta.meubolso.data.local.PlanEntity
import com.saviocsta.meubolso.data.local.TransactionEntity
import com.saviocsta.meubolso.data.sync.SyncStatus
import com.saviocsta.meubolso.domain.finance.AccountAndCycleEngine
import com.saviocsta.meubolso.domain.finance.CltAndExtrasEngine
import com.saviocsta.meubolso.domain.finance.CreditCardEngine
import com.saviocsta.meubolso.domain.finance.MoneyAndDates
import com.saviocsta.meubolso.domain.finance.ParsedQuickEntry
import com.saviocsta.meubolso.domain.finance.QuickEntryParser
import com.saviocsta.meubolso.nativefeatures.AppUpdateState
import com.saviocsta.meubolso.nativefeatures.AppUpdater
import com.saviocsta.meubolso.nativefeatures.ReminderScheduler
import com.saviocsta.meubolso.nativefeatures.RemoteAndroidVersion
import kotlinx.coroutines.ExperimentalCoroutinesApi
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.SharingStarted
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.flow.combine
import kotlinx.coroutines.flow.flatMapLatest
import kotlinx.coroutines.flow.flowOf
import kotlinx.coroutines.flow.stateIn
import kotlinx.coroutines.launch
import kotlinx.serialization.json.Json
import kotlinx.serialization.json.buildJsonObject
import kotlinx.serialization.json.jsonObject
import kotlinx.serialization.json.jsonPrimitive
import kotlinx.serialization.json.longOrNull
import kotlinx.serialization.json.put
import java.io.File

data class PlanSnapshot(
    val plan: PlanEntity?,
    val accounts: List<AccountEntity> = emptyList(),
    val creditCards: List<CreditCardEntity> = emptyList(),
    val statements: List<CreditCardStatementEntity> = emptyList(),
    val categories: List<CategoryEntity> = emptyList(),
    val transactions: List<TransactionEntity> = emptyList(),
    val paySchedules: List<PayScheduleEntity> = emptyList(),
    val payEvents: List<PayEventEntity> = emptyList(),
    val holidays: List<HolidayEntity> = emptyList(),
)

data class ComputedDashboardState(
    val todayIso: String = MoneyAndDates.todayIso(),
    val snapshot: PlanSnapshot = PlanSnapshot(null),
    val balanceBase: AccountAndCycleEngine.ResolvedPlanBalanceBase? = null,
    val cycleSummary: AccountAndCycleEngine.PayCycleSummary? = null,
    val statementBills: List<CreditCardEngine.CardStatementBillEntry> = emptyList(),
    val budgetTransactions: List<CreditCardEngine.BudgetTransaction> = emptyList(),
    val forecast6m: List<AccountAndCycleEngine.ForecastMonthRow> = emptyList(),
    val forecast12m: List<AccountAndCycleEngine.ForecastMonthRow> = emptyList(),
)

data class AiChatMessage(
    val id: String,
    val isUser: Boolean,
    val text: String,
    val isOfflineFallback: Boolean = false,
)

@OptIn(ExperimentalCoroutinesApi::class)
class MainViewModel(application: Application) : AndroidViewModel(application) {
    private val app = application as MeuBolsoApp
    val sessionManager = app.sessionManager
    val repository = app.repository
    val supabase = app.supabaseClient
    val syncEngine = app.syncEngine
    private val json = Json { ignoreUnknownKeys = true }

    val session: StateFlow<AuthSession?> = sessionManager.session
    val hideValues: StateFlow<Boolean> = sessionManager.hideValues
    val biometricEnabled: StateFlow<Boolean> = sessionManager.biometricEnabled
    val isLightTheme: StateFlow<Boolean> = sessionManager.isLightTheme
    val syncStatus: StateFlow<SyncStatus> = syncEngine.status
    val lastSyncAtMs: StateFlow<Long> = sessionManager.lastSyncAtMs

    private val _remindersEnabled = MutableStateFlow(ReminderScheduler.isEnabled(app))
    val remindersEnabled: StateFlow<Boolean> = _remindersEnabled.asStateFlow()

    val plans: StateFlow<List<PlanEntity>> = repository.dao.observePlans()
        .stateIn(viewModelScope, SharingStarted.WhileSubscribed(5000), emptyList())

    val pendingSyncCount: StateFlow<Int> = repository.dao.observePendingSyncCount()
        .stateIn(viewModelScope, SharingStarted.WhileSubscribed(5000), 0)

    val pendingBankDrafts: StateFlow<List<BankNotificationDraftEntity>> =
        repository.dao.observePendingBankDrafts()
            .stateIn(viewModelScope, SharingStarted.WhileSubscribed(5000), emptyList())

    private val _toastMessage = MutableStateFlow<String?>(null)
    val toastMessage: StateFlow<String?> = _toastMessage.asStateFlow()

    private val _updateState = MutableStateFlow<AppUpdateState>(AppUpdateState.Idle)
    val updateState: StateFlow<AppUpdateState> = _updateState.asStateFlow()

    private val _aiMessages = MutableStateFlow<List<AiChatMessage>>(
        listOf(
            AiChatMessage(
                id = "welcome",
                isUser = false,
                text = "Olá! Sou o Assistente Financeiro do Meu Bolso. Pergunte sobre seu saldo atual, faturas, gastos por categoria ou próximos meses.",
            ),
        ),
    )
    val aiMessages: StateFlow<List<AiChatMessage>> = _aiMessages.asStateFlow()

    private val _aiLoading = MutableStateFlow(false)
    val aiLoading: StateFlow<Boolean> = _aiLoading.asStateFlow()

    val activePlan: StateFlow<PlanEntity?> = combine(plans, sessionManager.activePlanId) { list, activeId ->
        list.firstOrNull { it.id == activeId } ?: list.firstOrNull()
    }.stateIn(viewModelScope, SharingStarted.WhileSubscribed(5000), null)

    val planGoals: StateFlow<List<FinancialGoal>> = combine(sessionManager.goals, activePlan) { all, plan ->
        val pid = plan?.id ?: return@combine emptyList()
        all.filter { it.planId == pid }
    }.stateIn(viewModelScope, SharingStarted.WhileSubscribed(5000), emptyList())

    val trashTransactions: StateFlow<List<TransactionEntity>> = activePlan.flatMapLatest { plan ->
        if (plan == null) flowOf(emptyList()) else repository.dao.observeTrashTransactions(plan.id)
    }.stateIn(viewModelScope, SharingStarted.WhileSubscribed(5000), emptyList())

    private val planSnapshot: StateFlow<PlanSnapshot> = activePlan.flatMapLatest { plan ->
        if (plan == null) {
            flowOf(PlanSnapshot(null))
        } else {
            val f1 = combine(
                repository.dao.observeAccounts(plan.id),
                repository.dao.observeCreditCards(plan.id),
                repository.dao.observeStatements(plan.id),
                repository.dao.observeCategories(plan.id),
            ) { accs, cards, stmts, cats ->
                listOf(accs, cards, stmts, cats)
            }
            val f2 = combine(
                repository.dao.observeActiveTransactions(plan.id),
                repository.dao.observePaySchedules(plan.id),
                repository.dao.observePayEvents(plan.id),
                repository.dao.observeHolidays(),
            ) { txs, sch, evs, hols ->
                listOf(txs, sch, evs, hols)
            }
            combine(f1, f2) { a, b ->
                @Suppress("UNCHECKED_CAST")
                PlanSnapshot(
                    plan = plan,
                    accounts = a[0] as List<AccountEntity>,
                    creditCards = a[1] as List<CreditCardEntity>,
                    statements = a[2] as List<CreditCardStatementEntity>,
                    categories = a[3] as List<CategoryEntity>,
                    transactions = b[0] as List<TransactionEntity>,
                    paySchedules = b[1] as List<PayScheduleEntity>,
                    payEvents = b[2] as List<PayEventEntity>,
                    holidays = b[3] as List<HolidayEntity>,
                )
            }
        }
    }.stateIn(viewModelScope, SharingStarted.WhileSubscribed(5000), PlanSnapshot(null))

    val dashboard: StateFlow<ComputedDashboardState> = combine(planSnapshot, hideValues) { snap, hidden ->
        val plan = snap.plan ?: return@combine ComputedDashboardState(snapshot = snap)
        val today = MoneyAndDates.todayIso()
        val currentMonth = today.take(7)

        val balanceBase = AccountAndCycleEngine.resolvePlanBalanceBase(
            planInitialBalanceCents = plan.initialBalanceCents,
            planInitialBalanceDate = plan.initialBalanceDate,
            accounts = snap.accounts,
            transactions = snap.transactions,
        )
        val effectiveTxs = AccountAndCycleEngine.filterTransactionsRespectingAccountBalanceDates(
            transactions = snap.transactions,
            accounts = snap.accounts,
        )
        val bundle = CreditCardEngine.buildBudgetTransactionsWithCardStatements(
            cards = snap.creditCards,
            transactions = effectiveTxs,
            statements = snap.statements,
            referenceDateIso = today,
        )
        val cycle = AccountAndCycleEngine.calculatePayCycleSummary(
            initialBalanceCents = balanceBase.initialBalanceCents,
            initialBalanceDate = balanceBase.initialBalanceDate,
            referenceDate = today,
            schedules = snap.paySchedules,
            manualEvents = snap.payEvents,
            transactions = bundle.budgetTransactions,
            holidays = snap.holidays,
        )
        val forecast12 = AccountAndCycleEngine.calculateMonthlyForecast(
            initialBalanceCents = balanceBase.initialBalanceCents,
            initialBalanceDate = balanceBase.initialBalanceDate,
            startMonth = currentMonth,
            monthsCount = 12,
            schedules = snap.paySchedules,
            manualEvents = snap.payEvents,
            transactions = bundle.budgetTransactions,
            holidays = snap.holidays,
            todayIso = today,
        )

        AvailablePerDayWidgetProvider.updateWidgetData(
            context = app,
            valueText = MoneyAndDates.formatBrl(balanceBase.inAccountsTodayCents, hideValues = false),
            subtitle = "Saldo em contas",
            hidden = hidden,
        )

        if (_remindersEnabled.value) {
            ReminderScheduler.scheduleUpcomingBills(app, snap.transactions, bundle.statementBills, hidden)
        }

        ComputedDashboardState(
            todayIso = today,
            snapshot = snap,
            balanceBase = balanceBase,
            cycleSummary = cycle,
            statementBills = bundle.statementBills,
            budgetTransactions = bundle.budgetTransactions,
            forecast6m = forecast12.take(6),
            forecast12m = forecast12,
        )
    }.stateIn(viewModelScope, SharingStarted.WhileSubscribed(5000), ComputedDashboardState())

    init {
        viewModelScope.launch {
            var lastSyncedUserId: String? = null
            sessionManager.session.collect { sess ->
                val uid = sess?.userId
                if (uid != null && uid != lastSyncedUserId) {
                    lastSyncedUserId = uid
                    syncEngine.syncNow()
                } else if (uid == null) {
                    lastSyncedUserId = null
                }
            }
        }
        viewModelScope.launch {
            AppUpdater.checkForUpdate().onSuccess { release ->
                if (release != null) {
                    _updateState.value = AppUpdateState.Available(release)
                }
            }
        }
    }

    private suspend fun ensureActivePlanId(): String? {
        activePlan.value?.id?.let { return it }
        val localPlan = repository.dao.getPlansOnce().firstOrNull { !it.isArchived }
        if (localPlan != null) {
            sessionManager.setActivePlanId(localPlan.id)
            return localPlan.id
        }
        val created = repository.savePlan(
            existingId = null,
            name = "Minhas Finanças",
            description = "Seu espaço principal para salário e contas do mês",
            initialBalanceCents = 0L,
            initialBalanceDate = MoneyAndDates.todayIso(),
        ).getOrNull() ?: return null
        sessionManager.setActivePlanId(created.id)
        return created.id
    }

    fun checkForAppUpdate() {
        viewModelScope.launch {
            _updateState.value = AppUpdateState.Checking
            AppUpdater.checkForUpdate()
                .onSuccess { release ->
                    _updateState.value = if (release != null) {
                        AppUpdateState.Available(release)
                    } else {
                        AppUpdateState.UpToDate
                    }
                }
                .onFailure { err ->
                    _updateState.value = AppUpdateState.Error(err.message ?: "Erro ao verificar atualizações.")
                }
        }
    }

    fun downloadAndInstallUpdate(release: RemoteAndroidVersion) {
        viewModelScope.launch {
            _updateState.value = AppUpdateState.Downloading(release, 0f)
            val res = AppUpdater.downloadApk(app, release) { pct ->
                _updateState.value = AppUpdateState.Downloading(release, pct)
            }
            res.onSuccess { file ->
                _updateState.value = AppUpdateState.ReadyToInstall(release, file)
                val opened = AppUpdater.installApk(app, file)
                if (!opened) {
                    showToast("Permita instalar atualizações do Meu Bolso e toque em Instalar.")
                }
            }.onFailure { err ->
                _updateState.value = AppUpdateState.Error(err.message ?: "Falha ao baixar atualização.")
            }
        }
    }

    fun triggerInstallReadyApk() {
        val state = _updateState.value
        if (state is AppUpdateState.ReadyToInstall) {
            val opened = AppUpdater.installApk(app, state.apkFile)
            if (!opened) {
                showToast("Ative 'Permitir desta fonte' e toque novamente em Instalar.")
            }
        }
    }

    fun dismissUpdateBanner() {
        if (_updateState.value is AppUpdateState.Available) {
            _updateState.value = AppUpdateState.Idle
        }
    }

    fun showToast(msg: String) {
        _toastMessage.value = msg
    }

    fun dismissToast() {
        _toastMessage.value = null
    }

    fun selectPlan(planId: String) {
        sessionManager.setActivePlanId(planId)
    }

    fun syncNow() {
        viewModelScope.launch {
            val res = syncEngine.syncNow()
            if (res.isSuccess) {
                showToast("Sincronizado com a nuvem.")
            } else {
                showToast("Modo offline ativo · dados salvos no celular.")
            }
        }
    }

    fun toggleHideValues() {
        sessionManager.toggleHideValues()
    }

    fun setBiometricEnabled(enabled: Boolean) {
        sessionManager.setBiometricEnabled(enabled)
    }

    fun setLightTheme(enabled: Boolean) {
        sessionManager.setLightTheme(enabled)
    }

    fun saveGoal(
        existingId: String? = null,
        name: String,
        targetCents: Long,
        currentCents: Long,
        color: String,
    ) {
        viewModelScope.launch {
            val planId = ensureActivePlanId() ?: run {
                showToast("Sessão expirada. Entre novamente.")
                return@launch
            }
            val cur = sessionManager.goals.value.toMutableList()
            val item = FinancialGoal(
                id = existingId ?: java.util.UUID.randomUUID().toString(),
                planId = planId,
                name = name.trim(),
                targetCents = targetCents.coerceAtLeast(100L),
                currentCents = currentCents.coerceAtLeast(0L),
                color = color,
            )
            val idx = cur.indexOfFirst { it.id == item.id }
            if (idx >= 0) cur[idx] = item else cur.add(item)
            sessionManager.saveGoals(cur)
            showToast("Meta '${item.name}' salva!")
        }
    }

    fun addGoalDeposit(goalId: String, amountCents: Long) {
        if (amountCents <= 0L) return
        val cur = sessionManager.goals.value.map { g ->
            if (g.id == goalId) g.copy(currentCents = (g.currentCents + amountCents).coerceAtLeast(0L)) else g
        }
        sessionManager.saveGoals(cur)
        showToast("Aporte adicionado à meta!")
    }

    fun deleteGoal(goalId: String) {
        sessionManager.saveGoals(sessionManager.goals.value.filterNot { it.id == goalId })
        showToast("Meta removida.")
    }

    fun setRemindersEnabled(enabled: Boolean) {
        ReminderScheduler.setEnabled(app, enabled)
        _remindersEnabled.value = enabled
        if (enabled) {
            val d = dashboard.value
            val count = ReminderScheduler.scheduleUpcomingBills(app, d.snapshot.transactions, d.statementBills, hideValues.value)
            showToast(if (count > 0) "$count lembrete(s) agendado(s) para os próximos 14 dias." else "Lembretes ativados!")
        } else {
            showToast("Lembretes desativados.")
        }
    }

    fun toggleTransactionStatus(txId: String) {
        viewModelScope.launch {
            val res = repository.toggleTransactionStatus(txId)
            res.onFailure { showToast(it.message ?: "Não foi possível alterar status.") }
        }
    }

    fun deleteTransaction(txId: String) {
        viewModelScope.launch {
            repository.deleteTransaction(txId)
            showToast("Movido para a lixeira.")
        }
    }

    fun restoreTransaction(txId: String) {
        viewModelScope.launch {
            repository.restoreTransaction(txId).onSuccess { showToast(it) }
        }
    }

    fun hardDeleteTransaction(txId: String) {
        viewModelScope.launch {
            repository.hardDeleteTransaction(txId).onSuccess { showToast(it) }
        }
    }

    fun saveTransaction(
        existingId: String? = null,
        type: String,
        description: String,
        amountCents: Long,
        date: String,
        status: String,
        paymentMethod: String,
        categoryId: String?,
        accountId: String?,
        creditCardId: String?,
        isSubscription: Boolean,
        subscriptionBillingDay: Int?,
        occurrences: Int = 1,
        notes: String = "",
    ) {
        viewModelScope.launch {
            val planId = ensureActivePlanId() ?: run {
                showToast("Sessão expirada. Entre novamente.")
                return@launch
            }
            val res = repository.saveTransactionOfflineFirst(
                planId = planId,
                existingId = existingId,
                type = type,
                description = description,
                amountCents = amountCents,
                date = date,
                status = status,
                paymentMethod = paymentMethod,
                categoryId = categoryId,
                accountId = accountId,
                creditCardId = creditCardId,
                isSubscription = isSubscription,
                subscriptionBillingDay = subscriptionBillingDay,
                occurrences = occurrences,
                notes = notes,
            )
            res.onSuccess { showToast(it) }
                .onFailure { showToast(it.message ?: "Erro ao salvar.") }
        }
    }

    fun saveAccount(
        existingId: String? = null,
        name: String,
        initialBalanceCents: Long,
        balanceDate: String,
        color: String,
    ) {
        viewModelScope.launch {
            val planId = ensureActivePlanId() ?: run {
                showToast("Sessão expirada. Entre novamente.")
                return@launch
            }
            val res = repository.saveAccount(planId, existingId, name, initialBalanceCents, balanceDate, color)
            res.onSuccess { showToast("Conta '${name.trim()}' salva!") }
                .onFailure { showToast(it.message ?: "Erro ao salvar conta.") }
        }
    }

    fun deleteAccount(accountId: String) {
        viewModelScope.launch {
            repository.deleteAccount(accountId).onSuccess { showToast(it) }
        }
    }

    fun adjustAccountBalance(account: AccountEntity, currentBalanceCents: Long, targetBalanceCents: Long) {
        viewModelScope.launch {
            val planId = ensureActivePlanId() ?: run {
                showToast("Sessão expirada. Entre novamente.")
                return@launch
            }
            repository.adjustAccountBalance(planId, account, currentBalanceCents, targetBalanceCents, MoneyAndDates.todayIso())
                .onSuccess { showToast("Saldo de ${account.name} ajustado.") }
                .onFailure { showToast(it.message ?: "Erro ao ajustar saldo.") }
        }
    }

    fun transferBetweenAccounts(from: AccountEntity, to: AccountEntity, amountCents: Long, dateIso: String) {
        viewModelScope.launch {
            val planId = ensureActivePlanId() ?: run {
                showToast("Sessão expirada. Entre novamente.")
                return@launch
            }
            repository.transferBetweenAccounts(planId, from, to, amountCents, dateIso)
                .onSuccess { showToast(it) }
                .onFailure { showToast(it.message ?: "Erro ao transferir.") }
        }
    }

    fun linkOldTransactionsToAccount(account: AccountEntity) {
        viewModelScope.launch {
            val planId = ensureActivePlanId() ?: run {
                showToast("Sessão expirada. Entre novamente.")
                return@launch
            }
            repository.linkOldTransactionsToAccount(planId, account)
                .onSuccess { showToast(it) }
                .onFailure { showToast(it.message ?: "Erro ao vincular.") }
        }
    }

    fun saveCreditCard(
        existingId: String? = null,
        name: String,
        limitCents: Long,
        personalLimitCents: Long? = null,
        closingDay: Int,
        dueDay: Int,
        color: String,
    ) {
        viewModelScope.launch {
            val planId = ensureActivePlanId() ?: run {
                showToast("Sessão expirada. Entre novamente.")
                return@launch
            }
            val res = repository.saveCreditCard(planId, existingId, name, limitCents, personalLimitCents, closingDay, dueDay, color)
            res.onSuccess { showToast(it) }
                .onFailure { showToast(it.message ?: "Erro ao salvar cartão.") }
        }
    }

    fun deleteCreditCard(cardId: String) {
        viewModelScope.launch {
            repository.deleteCreditCard(cardId).onSuccess { showToast(it) }
        }
    }

    fun saveManualCardStatement(card: CreditCardEntity, statementMonth: String, amountCents: Long) {
        viewModelScope.launch {
            val planId = ensureActivePlanId() ?: run {
                showToast("Sessão expirada. Entre novamente.")
                return@launch
            }
            repository.saveManualCardStatement(planId, card, statementMonth, amountCents)
                .onSuccess { showToast(it) }
                .onFailure { showToast(it.message ?: "Erro ao salvar fatura manual.") }
        }
    }

    fun payCardStatement(
        card: CreditCardEntity,
        statementMonth: String,
        paidAmountCents: Long,
        paidAccountId: String?,
    ) {
        viewModelScope.launch {
            val planId = ensureActivePlanId() ?: run {
                showToast("Sessão expirada. Entre novamente.")
                return@launch
            }
            val res = repository.payCardStatement(
                planId = planId,
                card = card,
                statementMonth = statementMonth,
                paidAmountCents = paidAmountCents,
                paidAccountId = paidAccountId,
                todayIso = MoneyAndDates.todayIso(),
            )
            res.onSuccess { showToast(it) }
                .onFailure { showToast(it.message ?: "Erro ao pagar fatura.") }
        }
    }

    fun saveCardCredit(
        card: CreditCardEntity,
        statementMonth: String,
        description: String,
        amountCents: Long,
    ) {
        viewModelScope.launch {
            val planId = ensureActivePlanId() ?: run {
                showToast("Sessão expirada. Entre novamente.")
                return@launch
            }
            val res = repository.saveCardCredit(
                planId = planId,
                card = card,
                statementMonth = statementMonth,
                description = description,
                amountCents = amountCents,
                todayIso = MoneyAndDates.todayIso(),
            )
            res.onSuccess { showToast(it) }
                .onFailure { showToast(it.message ?: "Erro ao lançar estorno.") }
        }
    }

    fun saveCategory(
        existingId: String? = null,
        name: String,
        kind: String = "expense",
        color: String,
        monthlyLimitCents: Long?,
    ) {
        viewModelScope.launch {
            val planId = ensureActivePlanId() ?: run {
                showToast("Sessão expirada. Entre novamente.")
                return@launch
            }
            repository.saveCategory(planId, existingId, name, kind, color, monthlyLimitCents)
                .onSuccess { showToast(it) }
                .onFailure { showToast(it.message ?: "Erro ao salvar categoria.") }
        }
    }

    fun deleteCategory(categoryId: String) {
        viewModelScope.launch {
            repository.deleteCategory(categoryId).onSuccess { showToast(it) }
        }
    }

    fun savePaySchedule(
        existingId: String? = null,
        name: String,
        frequency: String,
        ruleType: String,
        dayValue: Int,
        secondDayValue: Int?,
        defaultAmountCents: Long,
        grossAmountCents: Long?,
        isClt: Boolean,
        q1NetCents: Long?,
        q2NetCents: Long?,
        cltLoanQ1Cents: Long = 0L,
        cltLoanQ2Cents: Long = 0L,
        cltLoanEndMonth: String? = null,
    ) {
        viewModelScope.launch {
            val planId = ensureActivePlanId() ?: run {
                showToast("Sessão expirada. Entre novamente.")
                return@launch
            }
            repository.savePaySchedule(
                planId = planId,
                existingId = existingId,
                name = name,
                frequency = frequency,
                ruleType = ruleType,
                dayValue = dayValue,
                secondDayValue = secondDayValue,
                defaultAmountCents = defaultAmountCents,
                grossAmountCents = grossAmountCents,
                isClt = isClt,
                q1NetCents = q1NetCents,
                q2NetCents = q2NetCents,
                cltLoanQ1Cents = cltLoanQ1Cents,
                cltLoanQ2Cents = cltLoanQ2Cents,
                cltLoanEndMonth = cltLoanEndMonth,
                effectiveFrom = MoneyAndDates.todayIso().take(7) + "-01",
            ).onSuccess { showToast(it) }
                .onFailure { showToast(it.message ?: "Erro ao salvar regra.") }
        }
    }

    fun deletePaySchedule(id: String) {
        viewModelScope.launch {
            repository.deletePaySchedule(id).onSuccess { showToast(it) }
        }
    }

    fun savePayEvent(
        label: String,
        eventType: String,
        dateIso: String,
        amountCents: Long,
    ) {
        viewModelScope.launch {
            val planId = ensureActivePlanId() ?: run {
                showToast("Sessão expirada. Entre novamente.")
                return@launch
            }
            val res = repository.savePayEvent(planId, label, eventType, dateIso, amountCents)
            res.onSuccess { showToast(it) }
                .onFailure { showToast(it.message ?: "Erro ao salvar evento.") }
        }
    }

    fun confirmPayEventReceived(eventId: String) {
        viewModelScope.launch {
            repository.confirmPayEventReceived(eventId).onSuccess { showToast(it) }
        }
    }

    fun deletePayEvent(eventId: String) {
        viewModelScope.launch {
            repository.deletePayEvent(eventId).onSuccess { showToast(it) }
        }
    }

    fun savePlan(
        existingId: String? = null,
        name: String,
        description: String,
        initialBalanceCents: Long,
    ) {
        viewModelScope.launch {
            repository.savePlan(
                existingId = existingId,
                name = name,
                description = description,
                initialBalanceCents = initialBalanceCents,
                initialBalanceDate = MoneyAndDates.todayIso(),
            ).onSuccess { plan ->
                sessionManager.setActivePlanId(plan.id)
                showToast("Planejamento '${plan.name}' salvo!")
            }.onFailure { showToast(it.message ?: "Erro ao salvar planejamento.") }
        }
    }

    fun archivePlan(planId: String) {
        viewModelScope.launch {
            repository.archivePlan(planId).onSuccess { showToast(it) }
        }
    }

    fun saveHoliday(name: String, dateIso: String, isRecurringAnnual: Boolean) {
        viewModelScope.launch {
            repository.saveHoliday(activePlan.value?.id, name, dateIso, isRecurringAnnual)
                .onSuccess { showToast(it) }
        }
    }

    fun deleteHoliday(id: String) {
        viewModelScope.launch {
            repository.deleteHoliday(id).onSuccess { showToast(it) }
        }
    }

    fun importFileContent(rawContent: String) {
        viewModelScope.launch {
            val planId = ensureActivePlanId() ?: run {
                showToast("Sessão expirada. Entre novamente.")
                return@launch
            }
            val rows = CltAndExtrasEngine.parseImportedFileContent(rawContent, MoneyAndDates.todayIso())
            if (rows.isEmpty()) {
                showToast("Nenhum lançamento válido encontrado no arquivo (use CSV, OFX ou JSON).")
                return@launch
            }
            repository.importRows(planId, rows)
                .onSuccess { showToast(it) }
                .onFailure { showToast(it.message ?: "Erro ao importar.") }
        }
    }

    fun buildExportCsvShareIntent(): Intent? {
        val snap = dashboard.value.snapshot
        val csv = CltAndExtrasEngine.exportTransactionsCsv(snap.transactions, snap.categories)
        return runCatching {
            val dir = File(app.cacheDir, "exports").apply { mkdirs() }
            val safeName = (snap.plan?.name ?: "meubolso").replace(Regex("[^A-Za-z0-9_-]"), "_")
            val file = File(dir, "MeuBolso_${safeName}_${MoneyAndDates.todayIso()}.csv")
            file.writeText(csv, Charsets.UTF_8)
            val uri = FileProvider.getUriForFile(app, "${app.packageName}.fileprovider", file)
            Intent(Intent.ACTION_SEND).apply {
                type = "text/csv"
                putExtra(Intent.EXTRA_STREAM, uri)
                putExtra(Intent.EXTRA_SUBJECT, "Exportação Meu Bolso (${snap.plan?.name ?: ""})")
                addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION)
            }
        }.getOrNull()
    }

    fun sendAiMessage(prompt: String) {
        val clean = prompt.trim()
        if (clean.length < 2) return

        val userMsg = AiChatMessage("u_${System.currentTimeMillis()}", true, clean)
        _aiMessages.value = _aiMessages.value + userMsg
        _aiLoading.value = true

        viewModelScope.launch {
            val planId = ensureActivePlanId()
            if (planId == null) {
                _aiLoading.value = false
                _aiMessages.value = _aiMessages.value + AiChatMessage("a_${System.currentTimeMillis()}", false, buildOfflineAiAnswer(clean), true)
                return@launch
            }
            val payload = buildJsonObject {
                put("planId", planId)
                put("message", clean)
            }.toString()

            val res = supabase.callWebApiPost("/api/ai/chat", payload)
            _aiLoading.value = false
            res.onSuccess { body ->
                val reply = runCatching {
                    val root = json.parseToJsonElement(body).jsonObject
                    root["assistantMessage"]?.jsonObject?.get("content")?.jsonPrimitive?.content
                        ?: root["reply"]?.jsonPrimitive?.content
                        ?: root["message"]?.jsonPrimitive?.content
                }.getOrNull()
                val finalText = reply?.takeIf { it.isNotBlank() } ?: buildOfflineAiAnswer(clean)
                _aiMessages.value = _aiMessages.value + AiChatMessage("a_${System.currentTimeMillis()}", false, finalText)
            }.onFailure {
                val fallback = buildOfflineAiAnswer(clean)
                _aiMessages.value = _aiMessages.value + AiChatMessage(
                    id = "a_${System.currentTimeMillis()}",
                    isUser = false,
                    text = fallback,
                    isOfflineFallback = true,
                )
            }
        }
    }

    private fun buildOfflineAiAnswer(question: String): String {
        val d = dashboard.value
        val c = d.cycleSummary
        val bal = d.balanceBase
        val q = MoneyAndDates.stripAccents(question)
        val today = d.todayIso
        val curMonth = today.take(7)

        return buildString {
            appendLine("(Análise local offline)")
            if (q.contains("fatura") || q.contains("cartao")) {
                if (d.statementBills.isEmpty()) {
                    append("Nenhuma fatura pendente encontrada no momento.")
                } else {
                    appendLine("Suas faturas pendentes:")
                    d.statementBills.filter { it.pendingCents > 0L }.take(5).forEach { b ->
                        appendLine("• ${b.description}: ${MoneyAndDates.formatBrl(b.pendingCents)} (vence ${MoneyAndDates.formatIsoBr(b.dueDateIso)})")
                    }
                }
            } else if (q.contains("categoria") || q.contains("gastando mais") || q.contains("onde")) {
                val rep = CltAndExtrasEngine.computeCategoryReport(curMonth, d.snapshot.categories, d.snapshot.transactions, 0L)
                if (rep.slices.isEmpty()) {
                    append("Ainda não há despesas lançadas em ${MoneyAndDates.formatYearMonthPt(curMonth)}.")
                } else {
                    appendLine("Maiores gastos em ${MoneyAndDates.formatYearMonthPt(curMonth)}:")
                    rep.slices.take(5).forEach { s ->
                        appendLine("• ${s.name}: ${MoneyAndDates.formatBrl(s.amountCents)} (${(s.sharePct * 100).toInt()}%)")
                    }
                }
            } else if (c != null) {
                appendLine("• Saldo atual: ${MoneyAndDates.formatBrl(bal?.inAccountsTodayCents ?: 0L)}")
                appendLine("• Sobra no ciclo: ${MoneyAndDates.formatBrl(c.remainingCents)} (faltam ${c.remainingDays} dias até ${MoneyAndDates.formatIsoBr(c.nextPayDate)})")
                val nextNeg = d.forecast6m.firstOrNull { it.closingBalanceCents < 0L }
                if (nextNeg != null) {
                    append("• Atenção: previsão negativa em ${MoneyAndDates.formatYearMonthPt(nextNeg.month)} (${MoneyAndDates.formatBrl(nextNeg.closingBalanceCents)}).")
                } else {
                    append("• Previsão dos próximos 6 meses está positiva.")
                }
            } else {
                append("Selecione ou sincronize um planejamento para ver a análise.")
            }
        }.trim()
    }

    fun parseReceiptPhoto(
        imageDataUrl: String,
        onParsed: (ParsedQuickEntry) -> Unit,
    ) {
        viewModelScope.launch {
            val planId = ensureActivePlanId() ?: run {
                showToast("Sessão expirada. Entre novamente.")
                return@launch
            }
            showToast("Lendo comprovante com IA...")
            val payload = buildJsonObject {
                put("planId", planId)
                put("imageDataUrl", imageDataUrl)
            }.toString()
            val res = supabase.callWebApiPost("/api/ai/parse-receipt", payload)
            res.onSuccess { body ->
                val parsed = runCatching {
                    val obj = json.parseToJsonElement(body).jsonObject["parsed"]?.jsonObject ?: return@runCatching null
                    ParsedQuickEntry(
                        type = obj["type"]?.jsonPrimitive?.content ?: "expense",
                        description = obj["description"]?.jsonPrimitive?.content ?: "Comprovante",
                        amountCents = obj["amountCents"]?.jsonPrimitive?.longOrNull,
                        date = obj["date"]?.jsonPrimitive?.content ?: MoneyAndDates.todayIso(),
                        status = obj["status"]?.jsonPrimitive?.content ?: "paid",
                        paymentMethod = obj["paymentMethod"]?.jsonPrimitive?.content ?: "pix",
                        creditCardId = obj["creditCardId"]?.jsonPrimitive?.content?.takeIf { it != "null" },
                        creditCardName = obj["creditCardName"]?.jsonPrimitive?.content?.takeIf { it != "null" },
                        accountId = obj["accountId"]?.jsonPrimitive?.content?.takeIf { it != "null" },
                        accountName = obj["accountName"]?.jsonPrimitive?.content?.takeIf { it != "null" },
                        categoryId = obj["categoryId"]?.jsonPrimitive?.content?.takeIf { it != "null" },
                        categoryName = obj["categoryName"]?.jsonPrimitive?.content?.takeIf { it != "null" },
                        isSubscription = obj["isSubscription"]?.jsonPrimitive?.content == "true",
                        subscriptionBillingDay = obj["subscriptionBillingDay"]?.jsonPrimitive?.content?.toIntOrNull(),
                    )
                }.getOrNull()
                if (parsed != null) {
                    onParsed(parsed)
                } else {
                    showToast("Não foi possível extrair os dados da foto.")
                }
            }.onFailure {
                showToast("Leitura de foto precisa de internet. Use o lançamento rápido offline!")
            }
        }
    }

    fun approveBankDraft(draft: BankNotificationDraftEntity) {
        viewModelScope.launch {
            val planId = ensureActivePlanId() ?: run {
                showToast("Sessão expirada. Entre novamente.")
                return@launch
            }
            val res = repository.approveBankNotificationDraft(planId, draft)
            res.onSuccess { showToast("Lançamento aprovado e salvo!") }
                .onFailure { showToast(it.message ?: "Erro ao aprovar.") }
        }
    }

    fun dismissBankDraft(id: String) {
        viewModelScope.launch {
            repository.dismissBankNotificationDraft(id)
        }
    }

    fun signOut() {
        viewModelScope.launch {
            ReminderScheduler.cancelAll(app)
            repository.dao.clearAllUserData()
            sessionManager.clearSession()
            AvailablePerDayWidgetProvider.updateWidgetData(
                context = app,
                valueText = "",
                subtitle = "Meu Bolso",
                hidden = false,
            )
        }
    }
}
