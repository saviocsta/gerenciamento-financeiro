package com.saviocsta.meubolso.data.local

import androidx.room.Dao
import androidx.room.Insert
import androidx.room.OnConflictStrategy
import androidx.room.Query
import androidx.room.Transaction
import kotlinx.coroutines.flow.Flow

@Dao
interface MeuBolsoDao {
    // Plans
    @Query("SELECT * FROM plans WHERE isArchived = 0 ORDER BY sortOrder ASC, name ASC")
    fun observePlans(): Flow<List<PlanEntity>>

    @Query("SELECT * FROM plans WHERE isArchived = 0 ORDER BY sortOrder ASC, name ASC")
    suspend fun getPlansOnce(): List<PlanEntity>

    @Insert(onConflict = OnConflictStrategy.REPLACE)
    suspend fun upsertPlans(items: List<PlanEntity>)

    @Query("DELETE FROM plans")
    suspend fun clearPlans()

    // Accounts
    @Query("SELECT * FROM accounts WHERE planId = :planId ORDER BY sortOrder ASC, name ASC")
    fun observeAccounts(planId: String): Flow<List<AccountEntity>>

    @Query("SELECT * FROM accounts WHERE planId = :planId ORDER BY sortOrder ASC, name ASC")
    suspend fun getAccountsOnce(planId: String): List<AccountEntity>

    @Insert(onConflict = OnConflictStrategy.REPLACE)
    suspend fun upsertAccount(item: AccountEntity)

    @Insert(onConflict = OnConflictStrategy.REPLACE)
    suspend fun upsertAccounts(items: List<AccountEntity>)

    @Query("DELETE FROM accounts WHERE id = :id")
    suspend fun deleteAccountById(id: String)

    @Query("DELETE FROM accounts")
    suspend fun clearAccounts()

    // Credit Cards
    @Query("SELECT * FROM credit_cards WHERE planId = :planId ORDER BY name ASC")
    fun observeCreditCards(planId: String): Flow<List<CreditCardEntity>>

    @Query("SELECT * FROM credit_cards WHERE planId = :planId ORDER BY name ASC")
    suspend fun getCreditCardsOnce(planId: String): List<CreditCardEntity>

    @Insert(onConflict = OnConflictStrategy.REPLACE)
    suspend fun upsertCreditCard(item: CreditCardEntity)

    @Insert(onConflict = OnConflictStrategy.REPLACE)
    suspend fun upsertCreditCards(items: List<CreditCardEntity>)

    @Query("DELETE FROM credit_cards WHERE id = :id")
    suspend fun deleteCreditCardById(id: String)

    @Query("DELETE FROM credit_cards")
    suspend fun clearCreditCards()

    // Credit Card Statements
    @Query("SELECT * FROM credit_card_statements WHERE planId = :planId")
    fun observeStatements(planId: String): Flow<List<CreditCardStatementEntity>>

    @Query("SELECT * FROM credit_card_statements WHERE planId = :planId")
    suspend fun getStatementsOnce(planId: String): List<CreditCardStatementEntity>

    @Insert(onConflict = OnConflictStrategy.REPLACE)
    suspend fun upsertStatement(item: CreditCardStatementEntity)

    @Insert(onConflict = OnConflictStrategy.REPLACE)
    suspend fun upsertStatements(items: List<CreditCardStatementEntity>)

    @Query("DELETE FROM credit_card_statements")
    suspend fun clearStatements()

    // Categories
    @Query("SELECT * FROM categories WHERE planId = :planId ORDER BY sortOrder ASC, name ASC")
    fun observeCategories(planId: String): Flow<List<CategoryEntity>>

    @Query("SELECT * FROM categories WHERE planId = :planId ORDER BY sortOrder ASC, name ASC")
    suspend fun getCategoriesOnce(planId: String): List<CategoryEntity>

    @Insert(onConflict = OnConflictStrategy.REPLACE)
    suspend fun upsertCategory(item: CategoryEntity)

    @Insert(onConflict = OnConflictStrategy.REPLACE)
    suspend fun upsertCategories(items: List<CategoryEntity>)

    @Query("DELETE FROM categories")
    suspend fun clearCategories()

    // Transactions
    @Query("SELECT * FROM transactions WHERE planId = :planId AND deletedAt IS NULL ORDER BY date DESC, id DESC")
    fun observeActiveTransactions(planId: String): Flow<List<TransactionEntity>>

    @Query("SELECT * FROM transactions WHERE planId = :planId AND deletedAt IS NULL ORDER BY date DESC, id DESC")
    suspend fun getActiveTransactionsOnce(planId: String): List<TransactionEntity>

    @Query("SELECT * FROM transactions WHERE id = :id LIMIT 1")
    suspend fun getTransactionById(id: String): TransactionEntity?

    @Insert(onConflict = OnConflictStrategy.REPLACE)
    suspend fun upsertTransaction(item: TransactionEntity)

    @Insert(onConflict = OnConflictStrategy.REPLACE)
    suspend fun upsertTransactions(items: List<TransactionEntity>)

    @Query("UPDATE transactions SET status = :status WHERE id = :id")
    suspend fun updateTransactionStatus(id: String, status: String)

    @Query("UPDATE transactions SET deletedAt = :deletedAt WHERE id = :id")
    suspend fun softDeleteTransaction(id: String, deletedAt: String)

    @Query("DELETE FROM transactions")
    suspend fun clearTransactions()

    // Pay Schedules
    @Query("SELECT * FROM pay_schedules WHERE planId = :planId ORDER BY name ASC")
    fun observePaySchedules(planId: String): Flow<List<PayScheduleEntity>>

    @Query("SELECT * FROM pay_schedules WHERE planId = :planId ORDER BY name ASC")
    suspend fun getPaySchedulesOnce(planId: String): List<PayScheduleEntity>

    @Insert(onConflict = OnConflictStrategy.REPLACE)
    suspend fun upsertPaySchedule(item: PayScheduleEntity)

    @Insert(onConflict = OnConflictStrategy.REPLACE)
    suspend fun upsertPaySchedules(items: List<PayScheduleEntity>)

    @Query("DELETE FROM pay_schedules")
    suspend fun clearPaySchedules()

    // Pay Events
    @Query("SELECT * FROM pay_events WHERE planId = :planId ORDER BY adjustedDate ASC")
    fun observePayEvents(planId: String): Flow<List<PayEventEntity>>

    @Query("SELECT * FROM pay_events WHERE planId = :planId ORDER BY adjustedDate ASC")
    suspend fun getPayEventsOnce(planId: String): List<PayEventEntity>

    @Insert(onConflict = OnConflictStrategy.REPLACE)
    suspend fun upsertPayEvent(item: PayEventEntity)

    @Insert(onConflict = OnConflictStrategy.REPLACE)
    suspend fun upsertPayEvents(items: List<PayEventEntity>)

    @Query("DELETE FROM pay_events")
    suspend fun clearPayEvents()

    // Holidays
    @Query("SELECT * FROM holidays")
    fun observeHolidays(): Flow<List<HolidayEntity>>

    @Query("SELECT * FROM holidays")
    suspend fun getHolidaysOnce(): List<HolidayEntity>

    @Insert(onConflict = OnConflictStrategy.REPLACE)
    suspend fun upsertHolidays(items: List<HolidayEntity>)

    @Query("DELETE FROM holidays")
    suspend fun clearHolidays()

    // Pending Sync Ops
    @Query("SELECT * FROM pending_sync_ops ORDER BY opId ASC")
    suspend fun getPendingSyncOps(): List<PendingSyncOpEntity>

    @Query("SELECT COUNT(*) FROM pending_sync_ops")
    fun observePendingSyncCount(): Flow<Int>

    @Insert(onConflict = OnConflictStrategy.REPLACE)
    suspend fun insertPendingSyncOp(op: PendingSyncOpEntity)

    @Query("DELETE FROM pending_sync_ops WHERE opId = :opId")
    suspend fun deletePendingSyncOp(opId: Long)

    @Query("DELETE FROM pending_sync_ops")
    suspend fun clearPendingSyncOps()

    // Bank notification drafts
    @Query("SELECT * FROM bank_notification_drafts WHERE status = 'pending' ORDER BY capturedAtMs DESC")
    fun observePendingBankDrafts(): Flow<List<BankNotificationDraftEntity>>

    @Insert(onConflict = OnConflictStrategy.IGNORE)
    suspend fun insertBankDraft(draft: BankNotificationDraftEntity)

    @Query("UPDATE bank_notification_drafts SET status = :status WHERE id = :id")
    suspend fun updateBankDraftStatus(id: String, status: String)

    @Transaction
    suspend fun replaceAllSnapshot(
        plans: List<PlanEntity>,
        accounts: List<AccountEntity>,
        cards: List<CreditCardEntity>,
        statements: List<CreditCardStatementEntity>,
        categories: List<CategoryEntity>,
        transactions: List<TransactionEntity>,
        paySchedules: List<PayScheduleEntity>,
        payEvents: List<PayEventEntity>,
        holidays: List<HolidayEntity>,
    ) {
        clearPlans()
        clearAccounts()
        clearCreditCards()
        clearStatements()
        clearCategories()
        clearTransactions()
        clearPaySchedules()
        clearPayEvents()
        clearHolidays()

        upsertPlans(plans)
        upsertAccounts(accounts)
        upsertCreditCards(cards)
        upsertStatements(statements)
        upsertCategories(categories)
        upsertTransactions(transactions)
        upsertPaySchedules(paySchedules)
        upsertPayEvents(payEvents)
        upsertHolidays(holidays)
    }

    @Transaction
    suspend fun clearAllUserData() {
        clearPlans()
        clearAccounts()
        clearCreditCards()
        clearStatements()
        clearCategories()
        clearTransactions()
        clearPaySchedules()
        clearPayEvents()
        clearHolidays()
        clearPendingSyncOps()
    }
}
