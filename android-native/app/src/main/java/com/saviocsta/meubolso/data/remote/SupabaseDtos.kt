package com.saviocsta.meubolso.data.remote

import com.saviocsta.meubolso.data.local.AccountEntity
import com.saviocsta.meubolso.data.local.CategoryEntity
import com.saviocsta.meubolso.data.local.CreditCardEntity
import com.saviocsta.meubolso.data.local.CreditCardStatementEntity
import com.saviocsta.meubolso.data.local.HolidayEntity
import com.saviocsta.meubolso.data.local.PayEventEntity
import com.saviocsta.meubolso.data.local.PayScheduleEntity
import com.saviocsta.meubolso.data.local.PlanEntity
import com.saviocsta.meubolso.data.local.TransactionEntity
import kotlinx.serialization.SerialName
import kotlinx.serialization.Serializable
import kotlinx.serialization.json.JsonElement

@Serializable
data class SupabaseUserDto(
    val id: String,
    val email: String? = null,
)

@Serializable
data class SupabaseAuthResponseDto(
    @SerialName("access_token") val accessToken: String? = null,
    @SerialName("refresh_token") val refreshToken: String? = null,
    @SerialName("expires_in") val expiresIn: Long = 3600L,
    val user: SupabaseUserDto? = null,
    val msg: String? = null,
    @SerialName("error_description") val errorDescription: String? = null,
    val message: String? = null,
)

@Serializable
data class ProfileActivePlanDto(
    @SerialName("active_plan_id") val activePlanId: String? = null,
)

@Serializable
data class PlanDto(
    val id: String,
    @SerialName("user_id") val userId: String,
    val name: String,
    val description: String? = "",
    val color: String? = "#3FB6A0",
    val icon: String? = "wallet",
    @SerialName("initial_balance_cents") val initialBalanceCents: Long = 0L,
    @SerialName("initial_balance_date") val initialBalanceDate: String = "2026-01-01",
    @SerialName("is_archived") val isArchived: Boolean = false,
    @SerialName("sort_order") val sortOrder: Int = 0,
)

@Serializable
data class AccountDto(
    val id: String,
    @SerialName("user_id") val userId: String,
    @SerialName("plan_id") val planId: String,
    val name: String,
    val color: String? = "#3FB6A0",
    @SerialName("initial_balance_cents") val initialBalanceCents: Long = 0L,
    @SerialName("balance_date") val balanceDate: String,
    @SerialName("is_active") val isActive: Boolean = true,
    @SerialName("sort_order") val sortOrder: Int = 0,
)

@Serializable
data class CreditCardDto(
    val id: String,
    @SerialName("user_id") val userId: String,
    @SerialName("plan_id") val planId: String,
    val name: String,
    val color: String? = "#8B5CF6",
    @SerialName("limit_cents") val limitCents: Long = 0L,
    @SerialName("personal_limit_cents") val personalLimitCents: Long? = null,
    @SerialName("closing_day") val closingDay: Int = 25,
    @SerialName("due_day") val dueDay: Int = 1,
    val last4: String? = null,
    @SerialName("is_active") val isActive: Boolean = true,
)

@Serializable
data class CreditCardStatementDto(
    val id: String,
    @SerialName("user_id") val userId: String,
    @SerialName("plan_id") val planId: String,
    @SerialName("credit_card_id") val creditCardId: String,
    @SerialName("statement_month") val statementMonth: String,
    val status: String = "open",
    @SerialName("paid_amount_cents") val paidAmountCents: Long = 0L,
    @SerialName("paid_at") val paidAt: String? = null,
    @SerialName("paid_account_id") val paidAccountId: String? = null,
    val notes: String? = "",
)

@Serializable
data class CategoryDto(
    val id: String,
    @SerialName("user_id") val userId: String,
    @SerialName("plan_id") val planId: String,
    val name: String,
    val kind: String = "expense",
    val color: String? = "#64748B",
    val icon: String? = "tag",
    @SerialName("monthly_limit_cents") val monthlyLimitCents: Long? = null,
    @SerialName("alert_threshold_pct") val alertThresholdPct: Int = 80,
    @SerialName("sort_order") val sortOrder: Int = 0,
    @SerialName("is_default") val isDefault: Boolean = false,
)

@Serializable
data class TransactionDto(
    val id: String,
    @SerialName("user_id") val userId: String,
    @SerialName("plan_id") val planId: String,
    @SerialName("category_id") val categoryId: String? = null,
    @SerialName("account_id") val accountId: String? = null,
    @SerialName("credit_card_id") val creditCardId: String? = null,
    @SerialName("recurrence_id") val recurrenceId: String? = null,
    @SerialName("installment_number") val installmentNumber: Int? = null,
    @SerialName("installment_total") val installmentTotal: Int? = null,
    @SerialName("statement_month") val statementMonth: String? = null,
    @SerialName("payment_method") val paymentMethod: String? = "pix",
    @SerialName("transfer_group_id") val transferGroupId: String? = null,
    @SerialName("statement_payment_id") val statementPaymentId: String? = null,
    val type: String,
    val description: String,
    @SerialName("amount_cents") val amountCents: Long,
    val date: String,
    val status: String = "pending",
    @SerialName("is_mandatory") val isMandatory: Boolean = false,
    @SerialName("is_clt_payroll_loan") val isCltPayrollLoan: Boolean = false,
    @SerialName("payroll_loan_q1_cents") val payrollLoanQ1Cents: Long = 0L,
    @SerialName("payroll_loan_q2_cents") val payrollLoanQ2Cents: Long = 0L,
    val notes: String? = "",
    @SerialName("deleted_at") val deletedAt: String? = null,
)

@Serializable
data class PayScheduleDto(
    val id: String,
    @SerialName("user_id") val userId: String,
    @SerialName("plan_id") val planId: String,
    val name: String,
    val frequency: String = "monthly",
    @SerialName("rule_type") val ruleType: String = "nth_business_day",
    @SerialName("day_value") val dayValue: Int = 5,
    @SerialName("second_day_value") val secondDayValue: Int? = null,
    @SerialName("count_saturday") val countSaturday: Boolean = false,
    @SerialName("anticipate_non_business_day") val anticipateNonBusinessDay: Boolean = true,
    @SerialName("postpone_if_saturday") val postponeIfSaturday: Boolean = false,
    @SerialName("default_amount_cents") val defaultAmountCents: Long = 0L,
    @SerialName("gross_amount_cents") val grossAmountCents: Long? = null,
    @SerialName("is_clt") val isClt: Boolean = false,
    @SerialName("q1_net_cents") val q1NetCents: Long? = null,
    @SerialName("q2_net_cents") val q2NetCents: Long? = null,
    @SerialName("clt_loan_q1_cents") val cltLoanQ1Cents: Long = 0L,
    @SerialName("clt_loan_q2_cents") val cltLoanQ2Cents: Long = 0L,
    @SerialName("clt_loan_end_month") val cltLoanEndMonth: String? = null,
    @SerialName("clt_loans") val cltLoans: JsonElement? = null,
    @SerialName("salary_adjustments") val salaryAdjustments: JsonElement? = null,
    @SerialName("is_active") val isActive: Boolean = true,
    @SerialName("effective_from") val effectiveFrom: String,
    @SerialName("effective_to") val effectiveTo: String? = null,
)

@Serializable
data class PayEventDto(
    val id: String,
    @SerialName("user_id") val userId: String,
    @SerialName("plan_id") val planId: String,
    @SerialName("pay_schedule_id") val payScheduleId: String? = null,
    @SerialName("reference_month") val referenceMonth: String,
    @SerialName("event_type") val eventType: String,
    val label: String,
    @SerialName("scheduled_date") val scheduledDate: String,
    @SerialName("adjusted_date") val adjustedDate: String,
    @SerialName("amount_cents") val amountCents: Long,
    val status: String = "expected",
    val notes: String? = "",
)

@Serializable
data class HolidayDto(
    val id: String,
    @SerialName("user_id") val userId: String,
    @SerialName("plan_id") val planId: String? = null,
    val date: String,
    val name: String,
    val scope: String = "custom",
    @SerialName("is_recurring_annual") val isRecurringAnnual: Boolean = false,
)

fun PlanDto.toEntity() = PlanEntity(
    id = id,
    userId = userId,
    name = name,
    description = description ?: "",
    color = color ?: "#3FB6A0",
    icon = icon ?: "wallet",
    initialBalanceCents = initialBalanceCents,
    initialBalanceDate = initialBalanceDate,
    isArchived = isArchived,
    sortOrder = sortOrder,
)

fun PlanEntity.toDto() = PlanDto(
    id = id,
    userId = userId,
    name = name,
    description = description,
    color = color,
    icon = icon,
    initialBalanceCents = initialBalanceCents,
    initialBalanceDate = initialBalanceDate,
    isArchived = isArchived,
    sortOrder = sortOrder,
)

fun AccountDto.toEntity() = AccountEntity(
    id = id,
    userId = userId,
    planId = planId,
    name = name,
    color = color ?: "#3FB6A0",
    initialBalanceCents = initialBalanceCents,
    balanceDate = balanceDate,
    isActive = isActive,
    sortOrder = sortOrder,
)

fun AccountEntity.toDto() = AccountDto(
    id = id,
    userId = userId,
    planId = planId,
    name = name,
    color = color,
    initialBalanceCents = initialBalanceCents,
    balanceDate = balanceDate,
    isActive = isActive,
    sortOrder = sortOrder,
)

fun CreditCardDto.toEntity() = CreditCardEntity(
    id = id,
    userId = userId,
    planId = planId,
    name = name,
    color = color ?: "#8B5CF6",
    limitCents = limitCents,
    personalLimitCents = personalLimitCents,
    closingDay = closingDay,
    dueDay = dueDay,
    last4 = last4,
    isActive = isActive,
)

fun CreditCardEntity.toDto() = CreditCardDto(
    id = id,
    userId = userId,
    planId = planId,
    name = name,
    color = color,
    limitCents = limitCents,
    personalLimitCents = personalLimitCents,
    closingDay = closingDay,
    dueDay = dueDay,
    last4 = last4,
    isActive = isActive,
)

fun CreditCardStatementDto.toEntity() = CreditCardStatementEntity(
    id = id,
    userId = userId,
    planId = planId,
    creditCardId = creditCardId,
    statementMonth = statementMonth,
    status = status,
    paidAmountCents = paidAmountCents,
    paidAt = paidAt,
    paidAccountId = paidAccountId,
    notes = notes ?: "",
)

fun CreditCardStatementEntity.toDto() = CreditCardStatementDto(
    id = id,
    userId = userId,
    planId = planId,
    creditCardId = creditCardId,
    statementMonth = statementMonth,
    status = status,
    paidAmountCents = paidAmountCents,
    paidAt = paidAt,
    paidAccountId = paidAccountId,
    notes = notes,
)

fun CategoryDto.toEntity() = CategoryEntity(
    id = id,
    userId = userId,
    planId = planId,
    name = name,
    kind = kind,
    color = color ?: "#64748B",
    icon = icon ?: "tag",
    monthlyLimitCents = monthlyLimitCents,
    alertThresholdPct = alertThresholdPct,
    sortOrder = sortOrder,
    isDefault = isDefault,
)

fun CategoryEntity.toDto() = CategoryDto(
    id = id,
    userId = userId,
    planId = planId,
    name = name,
    kind = kind,
    color = color,
    icon = icon,
    monthlyLimitCents = monthlyLimitCents,
    alertThresholdPct = alertThresholdPct,
    sortOrder = sortOrder,
    isDefault = isDefault,
)

fun TransactionDto.toEntity() = TransactionEntity(
    id = id,
    userId = userId,
    planId = planId,
    categoryId = categoryId,
    accountId = accountId,
    creditCardId = creditCardId,
    recurrenceId = recurrenceId,
    installmentNumber = installmentNumber,
    installmentTotal = installmentTotal,
    statementMonth = statementMonth,
    paymentMethod = paymentMethod ?: "pix",
    transferGroupId = transferGroupId,
    statementPaymentId = statementPaymentId,
    type = type,
    description = description,
    amountCents = amountCents,
    date = date,
    status = status,
    isMandatory = isMandatory,
    isCltPayrollLoan = isCltPayrollLoan,
    payrollLoanQ1Cents = payrollLoanQ1Cents,
    payrollLoanQ2Cents = payrollLoanQ2Cents,
    notes = notes ?: "",
    deletedAt = deletedAt,
)

fun TransactionEntity.toDto() = TransactionDto(
    id = id,
    userId = userId,
    planId = planId,
    categoryId = categoryId,
    accountId = accountId,
    creditCardId = creditCardId,
    recurrenceId = recurrenceId,
    installmentNumber = installmentNumber,
    installmentTotal = installmentTotal,
    statementMonth = statementMonth,
    paymentMethod = paymentMethod,
    transferGroupId = transferGroupId,
    statementPaymentId = statementPaymentId,
    type = type,
    description = description,
    amountCents = amountCents,
    date = date,
    status = status,
    isMandatory = isMandatory,
    isCltPayrollLoan = isCltPayrollLoan,
    payrollLoanQ1Cents = payrollLoanQ1Cents,
    payrollLoanQ2Cents = payrollLoanQ2Cents,
    notes = notes,
    deletedAt = deletedAt,
)

fun PayScheduleDto.toEntity() = PayScheduleEntity(
    id = id,
    userId = userId,
    planId = planId,
    name = name,
    frequency = frequency,
    ruleType = ruleType,
    dayValue = dayValue,
    secondDayValue = secondDayValue,
    countSaturday = countSaturday,
    anticipateNonBusinessDay = anticipateNonBusinessDay,
    postponeIfSaturday = postponeIfSaturday,
    defaultAmountCents = defaultAmountCents,
    grossAmountCents = grossAmountCents,
    isClt = isClt,
    q1NetCents = q1NetCents,
    q2NetCents = q2NetCents,
    cltLoanQ1Cents = cltLoanQ1Cents,
    cltLoanQ2Cents = cltLoanQ2Cents,
    cltLoanEndMonth = cltLoanEndMonth,
    cltLoansJson = cltLoans?.toString() ?: "[]",
    salaryAdjustmentsJson = salaryAdjustments?.toString() ?: "[]",
    isActive = isActive,
    effectiveFrom = effectiveFrom,
    effectiveTo = effectiveTo,
)

fun PayScheduleEntity.toDto() = PayScheduleDto(
    id = id,
    userId = userId,
    planId = planId,
    name = name,
    frequency = frequency,
    ruleType = ruleType,
    dayValue = dayValue,
    secondDayValue = secondDayValue,
    countSaturday = countSaturday,
    anticipateNonBusinessDay = anticipateNonBusinessDay,
    postponeIfSaturday = postponeIfSaturday,
    defaultAmountCents = defaultAmountCents,
    grossAmountCents = grossAmountCents,
    isClt = isClt,
    q1NetCents = q1NetCents,
    q2NetCents = q2NetCents,
    cltLoanQ1Cents = cltLoanQ1Cents,
    cltLoanQ2Cents = cltLoanQ2Cents,
    cltLoanEndMonth = cltLoanEndMonth,
    cltLoans = null,
    salaryAdjustments = null,
    isActive = isActive,
    effectiveFrom = effectiveFrom,
    effectiveTo = effectiveTo,
)

fun PayEventDto.toEntity() = PayEventEntity(
    id = id,
    userId = userId,
    planId = planId,
    payScheduleId = payScheduleId,
    referenceMonth = referenceMonth,
    eventType = eventType,
    label = label,
    scheduledDate = scheduledDate,
    adjustedDate = adjustedDate,
    amountCents = amountCents,
    status = status,
    notes = notes ?: "",
)

fun PayEventEntity.toDto() = PayEventDto(
    id = id,
    userId = userId,
    planId = planId,
    payScheduleId = payScheduleId,
    referenceMonth = referenceMonth,
    eventType = eventType,
    label = label,
    scheduledDate = scheduledDate,
    adjustedDate = adjustedDate,
    amountCents = amountCents,
    status = status,
    notes = notes,
)

fun HolidayDto.toEntity() = HolidayEntity(
    id = id,
    userId = userId,
    planId = planId,
    date = date,
    name = name,
    scope = scope,
    isRecurringAnnual = isRecurringAnnual,
)

fun HolidayEntity.toDto() = HolidayDto(
    id = id,
    userId = userId,
    planId = planId,
    date = date,
    name = name,
    scope = scope,
    isRecurringAnnual = isRecurringAnnual,
)
