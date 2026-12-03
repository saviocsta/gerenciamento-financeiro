package com.saviocsta.meubolso.data.local

import androidx.room.Entity
import androidx.room.Index
import androidx.room.PrimaryKey

@Entity(tableName = "plans")
data class PlanEntity(
    @PrimaryKey val id: String,
    val userId: String,
    val name: String,
    val description: String = "",
    val color: String = "#3FB6A0",
    val icon: String = "wallet",
    val initialBalanceCents: Long = 0L,
    val initialBalanceDate: String,
    val isArchived: Boolean = false,
    val sortOrder: Int = 0,
)

@Entity(
    tableName = "accounts",
    indices = [Index("planId")],
)
data class AccountEntity(
    @PrimaryKey val id: String,
    val userId: String,
    val planId: String,
    val name: String,
    val color: String = "#3FB6A0",
    val initialBalanceCents: Long = 0L,
    val balanceDate: String,
    val isActive: Boolean = true,
    val sortOrder: Int = 0,
)

@Entity(
    tableName = "credit_cards",
    indices = [Index("planId")],
)
data class CreditCardEntity(
    @PrimaryKey val id: String,
    val userId: String,
    val planId: String,
    val name: String,
    val color: String = "#8B5CF6",
    val limitCents: Long = 0L,
    val personalLimitCents: Long? = null,
    val closingDay: Int = 25,
    val dueDay: Int = 1,
    val last4: String? = null,
    val isActive: Boolean = true,
)

@Entity(
    tableName = "credit_card_statements",
    indices = [Index("planId"), Index("creditCardId")],
)
data class CreditCardStatementEntity(
    @PrimaryKey val id: String,
    val userId: String,
    val planId: String,
    val creditCardId: String,
    val statementMonth: String,
    val status: String = "open",
    val paidAmountCents: Long = 0L,
    val paidAt: String? = null,
    val paidAccountId: String? = null,
    val notes: String = "",
)

@Entity(
    tableName = "categories",
    indices = [Index("planId")],
)
data class CategoryEntity(
    @PrimaryKey val id: String,
    val userId: String,
    val planId: String,
    val name: String,
    val kind: String = "expense",
    val color: String = "#64748B",
    val icon: String = "tag",
    val monthlyLimitCents: Long? = null,
    val alertThresholdPct: Int = 80,
    val sortOrder: Int = 0,
    val isDefault: Boolean = false,
)

@Entity(
    tableName = "transactions",
    indices = [Index("planId"), Index("date"), Index("creditCardId"), Index("accountId")],
)
data class TransactionEntity(
    @PrimaryKey val id: String,
    val userId: String,
    val planId: String,
    val categoryId: String? = null,
    val accountId: String? = null,
    val creditCardId: String? = null,
    val recurrenceId: String? = null,
    val installmentNumber: Int? = null,
    val installmentTotal: Int? = null,
    val statementMonth: String? = null,
    val paymentMethod: String = "pix",
    val transferGroupId: String? = null,
    val statementPaymentId: String? = null,
    val type: String, // "income" | "expense" | "savings"
    val description: String,
    val amountCents: Long,
    val date: String, // YYYY-MM-DD
    val status: String = "pending", // "paid" | "pending"
    val isMandatory: Boolean = false,
    val isCltPayrollLoan: Boolean = false,
    val payrollLoanQ1Cents: Long = 0L,
    val payrollLoanQ2Cents: Long = 0L,
    val notes: String = "",
    val deletedAt: String? = null,
)

@Entity(
    tableName = "pay_schedules",
    indices = [Index("planId")],
)
data class PayScheduleEntity(
    @PrimaryKey val id: String,
    val userId: String,
    val planId: String,
    val name: String,
    val frequency: String = "monthly",
    val ruleType: String = "nth_business_day",
    val dayValue: Int = 5,
    val secondDayValue: Int? = null,
    val countSaturday: Boolean = false,
    val anticipateNonBusinessDay: Boolean = true,
    val postponeIfSaturday: Boolean = false,
    val defaultAmountCents: Long = 0L,
    val grossAmountCents: Long? = null,
    val isClt: Boolean = false,
    val q1NetCents: Long? = null,
    val q2NetCents: Long? = null,
    val cltLoanQ1Cents: Long = 0L,
    val cltLoanQ2Cents: Long = 0L,
    val cltLoanEndMonth: String? = null,
    val cltLoansJson: String = "[]",
    val salaryAdjustmentsJson: String = "[]",
    val isActive: Boolean = true,
    val effectiveFrom: String,
    val effectiveTo: String? = null,
)

@Entity(
    tableName = "pay_events",
    indices = [Index("planId"), Index("adjustedDate")],
)
data class PayEventEntity(
    @PrimaryKey val id: String,
    val userId: String,
    val planId: String,
    val payScheduleId: String? = null,
    val referenceMonth: String,
    val eventType: String,
    val label: String,
    val scheduledDate: String,
    val adjustedDate: String,
    val amountCents: Long,
    val status: String = "expected",
    val notes: String = "",
)

@Entity(tableName = "holidays")
data class HolidayEntity(
    @PrimaryKey val id: String,
    val userId: String,
    val planId: String? = null,
    val date: String,
    val name: String,
    val scope: String = "custom",
    val isRecurringAnnual: Boolean = false,
)

/**
 * Fila offline-first de mutações aguardando sincronização com o Supabase.
 */
@Entity(tableName = "pending_sync_ops")
data class PendingSyncOpEntity(
    @PrimaryKey(autoGenerate = true) val opId: Long = 0L,
    val tableName: String,
    val recordId: String,
    val operation: String, // "upsert" | "update" | "delete"
    val payloadJson: String,
    val createdAtMs: Long = System.currentTimeMillis(),
)

/**
 * Rascunhos locais capturados pelo serviço de notificações bancárias do Android.
 */
@Entity(tableName = "bank_notification_drafts")
data class BankNotificationDraftEntity(
    @PrimaryKey val id: String,
    val bankPackage: String,
    val bankLabel: String,
    val rawTitle: String,
    val rawText: String,
    val suggestedDescription: String,
    val suggestedAmountCents: Long,
    val suggestedType: String, // "expense" | "income"
    val suggestedPaymentMethod: String, // "credit" | "pix" | "debit"
    val suggestedDate: String,
    val capturedAtMs: Long = System.currentTimeMillis(),
    val status: String = "pending", // "pending" | "approved" | "dismissed"
)
