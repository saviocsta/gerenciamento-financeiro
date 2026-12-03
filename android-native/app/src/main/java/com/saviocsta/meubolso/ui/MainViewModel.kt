package com.saviocsta.meubolso.ui

import android.app.Application
import androidx.lifecycle.AndroidViewModel
import androidx.lifecycle.viewModelScope
import com.saviocsta.meubolso.AvailablePerDayWidgetProvider
import com.saviocsta.meubolso.MeuBolsoApp
import com.saviocsta.meubolso.core.auth.AuthSession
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
import com.saviocsta.meubolso.domain.finance.CreditCardEngine
import com.saviocsta.meubolso.domain.finance.MoneyAndDates
import com.saviocsta.meubolso.nativefeatures.AppUpdateState
import com.saviocsta.meubolso.nativefeatures.AppUpdater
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

@OptIn(ExperimentalCoroutinesApi::class)
class MainViewModel(application: Application) : AndroidViewModel(application) {
    private val app = application as MeuBolsoApp
    val sessionManager = app.sessionManager
    val repository = app.repository
    val supabase = app.supabaseClient
    val syncEngine = app.syncEngine

    val session: StateFlow<AuthSession?> = sessionManager.session
    val hideValues: StateFlow<Boolean> = sessionManager.hideValues
    val biometricEnabled: StateFlow<Boolean> = sessionManager.biometricEnabled
    val syncStatus: StateFlow<SyncStatus> = syncEngine.status
    val lastSyncAtMs: StateFlow<Long> = sessionManager.lastSyncAtMs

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

    val activePlan: StateFlow<PlanEntity?> = combine(plans, sessionManager.activePlanId) { list, activeId ->
        list.firstOrNull { it.id == activeId } ?: list.firstOrNull()
    }.stateIn(viewModelScope, SharingStarted.WhileSubscribed(5000), null)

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

        // Atualiza widget nativo automaticamente
        AvailablePerDayWidgetProvider.updateWidgetData(
            context = app,
            valueText = MoneyAndDates.formatBrl(cycle.availablePerDayCents, hideValues = false),
            subtitle = "${cycle.remainingDays} ${if (cycle.remainingDays == 1) "dia" else "dias"} até o pagamento",
            hidden = hidden,
        )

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
            if (sessionManager.session.value != null) {
                syncEngine.syncNow()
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

    fun toggleTransactionStatus(txId: String) {
        viewModelScope.launch {
            val res = repository.toggleTransactionStatus(txId)
            res.onFailure { showToast(it.message ?: "Não foi possível alterar status.") }
        }
    }

    fun deleteTransaction(txId: String) {
        viewModelScope.launch {
            repository.deleteTransaction(txId)
            showToast("Lançamento removido.")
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
        val planId = activePlan.value?.id ?: return
        viewModelScope.launch {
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
        val planId = activePlan.value?.id ?: return
        viewModelScope.launch {
            val res = repository.saveAccount(planId, existingId, name, initialBalanceCents, balanceDate, color)
            res.onSuccess { showToast(it) }
                .onFailure { showToast(it.message ?: "Erro ao salvar conta.") }
        }
    }

    fun saveCreditCard(
        existingId: String? = null,
        name: String,
        limitCents: Long,
        closingDay: Int,
        dueDay: Int,
        color: String,
    ) {
        val planId = activePlan.value?.id ?: return
        viewModelScope.launch {
            val res = repository.saveCreditCard(planId, existingId, name, limitCents, closingDay, dueDay, color)
            res.onSuccess { showToast(it) }
                .onFailure { showToast(it.message ?: "Erro ao salvar cartão.") }
        }
    }

    fun payCardStatement(
        card: CreditCardEntity,
        statementMonth: String,
        paidAmountCents: Long,
        paidAccountId: String?,
    ) {
        val planId = activePlan.value?.id ?: return
        viewModelScope.launch {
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
        val planId = activePlan.value?.id ?: return
        viewModelScope.launch {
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

    fun savePayEvent(
        label: String,
        eventType: String,
        dateIso: String,
        amountCents: Long,
    ) {
        val planId = activePlan.value?.id ?: return
        viewModelScope.launch {
            val res = repository.savePayEvent(planId, label, eventType, dateIso, amountCents)
            res.onSuccess { showToast(it) }
                .onFailure { showToast(it.message ?: "Erro ao salvar evento.") }
        }
    }

    fun approveBankDraft(draft: BankNotificationDraftEntity) {
        val planId = activePlan.value?.id ?: return
        viewModelScope.launch {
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
