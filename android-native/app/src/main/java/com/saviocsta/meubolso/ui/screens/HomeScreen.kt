package com.saviocsta.meubolso.ui.screens

import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.rounded.AccountBalance
import androidx.compose.material.icons.rounded.AutoFixHigh
import androidx.compose.material.icons.rounded.CheckCircle
import androidx.compose.material.icons.rounded.ChevronRight
import androidx.compose.material.icons.rounded.Close
import androidx.compose.material.icons.rounded.CreditCard
import androidx.compose.material.icons.rounded.NotificationsActive
import androidx.compose.material.icons.rounded.RadioButtonUnchecked
import androidx.compose.material.icons.rounded.ReceiptLong
import androidx.compose.material.icons.rounded.AutoAwesome
import androidx.compose.material3.Button
import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.LinearProgressIndicator
import androidx.compose.material3.ModalBottomSheet
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.saviocsta.meubolso.core.theme.MbColors
import com.saviocsta.meubolso.core.theme.parseHexColor
import com.saviocsta.meubolso.data.local.BankNotificationDraftEntity
import com.saviocsta.meubolso.domain.finance.CreditCardEngine
import com.saviocsta.meubolso.domain.finance.MoneyAndDates
import com.saviocsta.meubolso.ui.ComputedDashboardState
import com.saviocsta.meubolso.ui.components.MbCard
import com.saviocsta.meubolso.ui.components.StatusPill
import com.saviocsta.meubolso.ui.components.mbTextFieldColors

private data class UpcomingRowItem(
    val id: String,
    val title: String,
    val subtitle: String,
    val dateIso: String,
    val amountCents: Long,
    val color: Color,
    val isCardStatement: Boolean,
)

@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun HomeScreen(
    dashboard: ComputedDashboardState,
    hideValues: Boolean,
    pendingBankDrafts: List<BankNotificationDraftEntity>,
    onOpenAccounts: () -> Unit,
    onOpenCards: () -> Unit,
    onOpenTransactions: () -> Unit,
    onOpenQuickEntry: () -> Unit,
    onToggleBillPaid: (String) -> Unit,
    onApproveBankDraft: (BankNotificationDraftEntity) -> Unit,
    onDismissBankDraft: (String) -> Unit,
) {
    val cycle = dashboard.cycleSummary
    val balanceBase = dashboard.balanceBase
    val snap = dashboard.snapshot
    val today = dashboard.todayIso
    var showCanIBuy by remember { mutableStateOf(false) }

    val registeredCardIds = remember(snap.creditCards) { snap.creditCards.map { it.id }.toSet() }
    val catById = remember(snap.categories) { snap.categories.associateBy { it.id } }

    val upcomingBills = remember(snap.transactions, dashboard.statementBills, registeredCardIds, catById) {
        val nonCard = snap.transactions
            .filter { tx ->
                tx.deletedAt == null &&
                    tx.type == "expense" &&
                    !(tx.creditCardId != null && tx.creditCardId in registeredCardIds) &&
                    !tx.isCltPayrollLoan &&
                    !CreditCardEngine.isNeutralForBudgetTotals(tx) &&
                    tx.status == "pending"
            }
            .map { tx ->
                val cat = tx.categoryId?.let { catById[it] }
                UpcomingRowItem(
                    id = tx.id,
                    title = tx.description,
                    subtitle = "${MoneyAndDates.formatIsoBr(tx.date)} · ${cat?.name ?: "Sem categoria"}",
                    dateIso = tx.date,
                    amountCents = tx.amountCents,
                    color = parseHexColor(cat?.color, MbColors.FgMuted),
                    isCardStatement = false,
                )
            }
        val statements = dashboard.statementBills
            .filter { it.pendingCents > 0L }
            .map { b ->
                UpcomingRowItem(
                    id = b.id,
                    title = b.description,
                    subtitle = "Vence ${MoneyAndDates.formatIsoBr(b.dueDateIso)} · Fecha ${MoneyAndDates.formatShortDayMonth(b.closingDateIso)}",
                    dateIso = b.dueDateIso,
                    amountCents = b.pendingCents,
                    color = parseHexColor(b.cardColor, MbColors.Purple),
                    isCardStatement = true,
                )
            }
        (nonCard + statements).sortedBy { it.dateIso }
    }

    LazyColumn(
        modifier = Modifier
            .fillMaxSize()
            .background(MbColors.Background),
        contentPadding = PaddingValues(start = 16.dp, end = 16.dp, top = 12.dp, bottom = 104.dp),
        verticalArrangement = Arrangement.spacedBy(14.dp),
    ) {
        // Card principal: Em conta hoje + Disponível por dia + Sobra no ciclo + Barra do ciclo
        item {
            MbCard(cornerRadius = 24.dp, contentPadding = 20.dp) {
                Row(
                    modifier = Modifier.fillMaxWidth(),
                    horizontalArrangement = Arrangement.SpaceBetween,
                    verticalAlignment = Alignment.CenterVertically,
                ) {
                    Row(
                        modifier = Modifier
                            .clip(RoundedCornerShape(10.dp))
                            .clickable(onClick = onOpenAccounts)
                            .padding(vertical = 2.dp),
                        verticalAlignment = Alignment.CenterVertically,
                    ) {
                        Text("Em conta hoje  ", fontSize = 12.sp, color = MbColors.FgMuted)
                        val inAcc = balanceBase?.inAccountsTodayCents ?: 0L
                        Text(
                            text = MoneyAndDates.formatBrl(inAcc, hideValues = hideValues),
                            fontSize = 15.sp,
                            fontWeight = FontWeight.Medium,
                            color = if (inAcc < 0L) MbColors.Danger else MbColors.Fg,
                        )
                    }

                    Surface(
                        modifier = Modifier.clickable { showCanIBuy = true },
                        shape = RoundedCornerShape(50),
                        color = MbColors.ActiveSurface,
                        border = BorderStroke(0.5.dp, MbColors.Accent.copy(alpha = 0.45f)),
                    ) {
                        Text(
                            text = "Posso comprar?",
                            color = MbColors.Accent,
                            fontSize = 12.sp,
                            fontWeight = FontWeight.Medium,
                            modifier = Modifier.padding(horizontal = 12.dp, vertical = 6.dp),
                        )
                    }
                }

                Spacer(Modifier.height(10.dp))
                HorizontalDivider(color = MbColors.Border, thickness = 0.5.dp)
                Spacer(Modifier.height(14.dp))

                Text("Disponível por dia", fontSize = 12.sp, color = MbColors.FgMuted)
                val perDay = cycle?.availablePerDayCents ?: 0L
                val perDayColor = when {
                    perDay < 0L -> MbColors.Danger
                    perDay > 0L -> MbColors.Success
                    else -> MbColors.Fg
                }
                Text(
                    text = MoneyAndDates.formatBrl(perDay, hideValues = hideValues),
                    fontSize = 36.sp,
                    lineHeight = 40.sp,
                    fontWeight = FontWeight.Medium,
                    color = perDayColor,
                )

                Spacer(Modifier.height(8.dp))
                Row(verticalAlignment = Alignment.CenterVertically) {
                    Text("Sobra no ciclo  ", fontSize = 12.sp, color = MbColors.FgMuted)
                    val rem = cycle?.remainingCents ?: 0L
                    Text(
                        text = MoneyAndDates.formatBrl(rem, hideValues = hideValues),
                        fontSize = 14.sp,
                        fontWeight = FontWeight.Medium,
                        color = when {
                            rem < 0L -> MbColors.Danger
                            rem > 0L -> MbColors.Success
                            else -> MbColors.Fg
                        },
                    )
                }

                if (cycle != null) {
                    Spacer(Modifier.height(14.dp))
                    Row(
                        modifier = Modifier.fillMaxWidth(),
                        horizontalArrangement = Arrangement.SpaceBetween,
                    ) {
                        Text(
                            text = "${MoneyAndDates.formatIsoBr(cycle.cycleStartDate)} → ${MoneyAndDates.formatIsoBr(cycle.nextPayDate)}",
                            fontSize = 12.sp,
                            color = MbColors.FgMuted,
                        )
                        Text(
                            text = "Faltam ${cycle.remainingDays} ${if (cycle.remainingDays == 1) "dia" else "dias"}",
                            fontSize = 12.sp,
                            fontWeight = FontWeight.Medium,
                            color = MbColors.Fg,
                        )
                    }
                    Spacer(Modifier.height(8.dp))
                    val progress = ((cycle.totalDays - cycle.remainingDays).toFloat() / cycle.totalDays.coerceAtLeast(1))
                        .coerceIn(0.05f, 1f)
                    LinearProgressIndicator(
                        progress = { progress },
                        modifier = Modifier
                            .fillMaxWidth()
                            .height(6.dp)
                            .clip(RoundedCornerShape(50)),
                        color = MbColors.Accent,
                        trackColor = MbColors.ActiveSurface,
                    )

                    Spacer(Modifier.height(16.dp))
                    HorizontalDivider(color = MbColors.Border, thickness = 0.5.dp)
                    Spacer(Modifier.height(14.dp))

                    Row(modifier = Modifier.fillMaxWidth()) {
                        Column(modifier = Modifier.weight(1f)) {
                            Text("Saldo inicial", fontSize = 11.sp, color = MbColors.FgMuted)
                            Spacer(Modifier.height(3.dp))
                            Text(
                                text = MoneyAndDates.formatBrl(cycle.openingBalanceCents, hideValues = hideValues),
                                fontSize = 14.sp,
                                fontWeight = FontWeight.Medium,
                                color = if (cycle.openingBalanceCents < 0L) MbColors.Danger else MbColors.Fg,
                                maxLines = 1,
                                overflow = TextOverflow.Ellipsis,
                            )
                        }
                        Column(modifier = Modifier.weight(1f)) {
                            Text("Entradas", fontSize = 11.sp, color = MbColors.FgMuted)
                            Spacer(Modifier.height(3.dp))
                            Text(
                                text = MoneyAndDates.formatBrl(cycle.totalInflowsCents, hideValues = hideValues, prefix = "+"),
                                fontSize = 14.sp,
                                fontWeight = FontWeight.Medium,
                                color = MbColors.Success,
                                maxLines = 1,
                                overflow = TextOverflow.Ellipsis,
                            )
                        }
                        Column(modifier = Modifier.weight(1f)) {
                            Text("Saídas", fontSize = 11.sp, color = MbColors.FgMuted)
                            Spacer(Modifier.height(3.dp))
                            Text(
                                text = MoneyAndDates.formatBrl(cycle.totalOutflowsCents, hideValues = hideValues, prefix = "-"),
                                fontSize = 14.sp,
                                fontWeight = FontWeight.Medium,
                                color = MbColors.Danger,
                                maxLines = 1,
                                overflow = TextOverflow.Ellipsis,
                            )
                        }
                    }
                }
            }
        }

        // Notificações bancárias detectadas localmente (1 toque para aprovar)
        if (pendingBankDrafts.isNotEmpty()) {
            item {
                MbCard(
                    containerColor = MbColors.ActiveSurface,
                    borderColor = MbColors.Accent.copy(alpha = 0.45f),
                ) {
                    Row(verticalAlignment = Alignment.CenterVertically) {
                        Icon(Icons.Rounded.NotificationsActive, contentDescription = null, tint = MbColors.Accent, modifier = Modifier.size(18.dp))
                        Spacer(Modifier.width(8.dp))
                        Text(
                            "Notificações bancárias (${pendingBankDrafts.size})",
                            fontSize = 14.sp,
                            fontWeight = FontWeight.Medium,
                            color = MbColors.Fg,
                        )
                    }
                    Spacer(Modifier.height(10.dp))
                    pendingBankDrafts.take(3).forEach { draft ->
                        Row(
                            modifier = Modifier
                                .fillMaxWidth()
                                .padding(vertical = 6.dp),
                            verticalAlignment = Alignment.CenterVertically,
                        ) {
                            Column(modifier = Modifier.weight(1f)) {
                                Text(draft.suggestedDescription, fontSize = 14.sp, fontWeight = FontWeight.Medium, color = MbColors.Fg, maxLines = 1, overflow = TextOverflow.Ellipsis)
                                Text(
                                    "${draft.bankLabel} · ${MoneyAndDates.formatBrl(draft.suggestedAmountCents, hideValues = hideValues)}",
                                    fontSize = 12.sp,
                                    color = MbColors.FgMuted,
                                )
                            }
                            TextButton(onClick = { onDismissBankDraft(draft.id) }) {
                                Text("Ignorar", color = MbColors.FgMuted, fontSize = 12.sp)
                            }
                            Button(
                                onClick = { onApproveBankDraft(draft) },
                                shape = RoundedCornerShape(50),
                                contentPadding = PaddingValues(horizontal = 12.dp, vertical = 4.dp),
                                colors = ButtonDefaults.buttonColors(containerColor = MbColors.Accent, contentColor = MbColors.AccentFg),
                            ) {
                                Text("Lançar", fontSize = 12.sp, fontWeight = FontWeight.Medium)
                            }
                        }
                    }
                }
            }
        }

        // Próximas contas (contas comuns + faturas consolidadas, nunca compras avulsas no cartão)
        if (upcomingBills.isNotEmpty()) {
            item {
                MbCard(cornerRadius = 22.dp, contentPadding = 16.dp) {
                    Row(
                        modifier = Modifier.fillMaxWidth(),
                        horizontalArrangement = Arrangement.SpaceBetween,
                        verticalAlignment = Alignment.CenterVertically,
                    ) {
                        Text("Próximas contas", fontSize = 15.sp, fontWeight = FontWeight.Medium, color = MbColors.Fg)
                        Text(
                            text = "Ver todas (${upcomingBills.size})",
                            fontSize = 12.sp,
                            fontWeight = FontWeight.Medium,
                            color = MbColors.Accent,
                            modifier = Modifier.clickable(onClick = onOpenTransactions),
                        )
                    }
                    Spacer(Modifier.height(10.dp))
                    upcomingBills.take(4).forEachIndexed { idx, bill ->
                        if (idx > 0) HorizontalDivider(color = MbColors.Border, thickness = 0.5.dp, modifier = Modifier.padding(vertical = 8.dp))
                        val isOverdue = bill.dateIso < today
                        Row(
                            modifier = Modifier
                                .fillMaxWidth()
                                .clickable { if (bill.isCardStatement) onOpenCards() },
                            verticalAlignment = Alignment.CenterVertically,
                        ) {
                            Box(
                                modifier = Modifier
                                    .size(38.dp)
                                    .clip(RoundedCornerShape(12.dp))
                                    .background(bill.color.copy(alpha = 0.18f)),
                                contentAlignment = Alignment.Center,
                            ) {
                                Icon(
                                    imageVector = if (bill.isCardStatement) Icons.Rounded.CreditCard else Icons.Rounded.ReceiptLong,
                                    contentDescription = null,
                                    tint = bill.color,
                                    modifier = Modifier.size(18.dp),
                                )
                            }
                            Spacer(Modifier.width(12.dp))
                            Column(modifier = Modifier.weight(1f)) {
                                Text(bill.title, fontSize = 14.sp, fontWeight = FontWeight.Medium, color = MbColors.Fg, maxLines = 1, overflow = TextOverflow.Ellipsis)
                                Text(
                                    text = if (isOverdue) "${if (bill.isCardStatement) "Vencida" else "Atrasada"} · ${bill.subtitle}" else bill.subtitle,
                                    fontSize = 12.sp,
                                    color = if (isOverdue) MbColors.Danger else MbColors.FgMuted,
                                    maxLines = 1,
                                    overflow = TextOverflow.Ellipsis,
                                )
                            }
                            Spacer(Modifier.width(8.dp))
                            Text(
                                text = MoneyAndDates.formatBrl(bill.amountCents, hideValues = hideValues, prefix = "-"),
                                fontSize = 14.sp,
                                fontWeight = FontWeight.Medium,
                                color = MbColors.Danger,
                            )
                            if (bill.isCardStatement) {
                                Icon(Icons.Rounded.ChevronRight, contentDescription = "Ver fatura", tint = MbColors.FgMuted, modifier = Modifier.size(20.dp))
                            } else {
                                IconButton(
                                    onClick = { onToggleBillPaid(bill.id) },
                                    modifier = Modifier.size(32.dp),
                                ) {
                                    Icon(
                                        Icons.Rounded.RadioButtonUnchecked,
                                        contentDescription = "Marcar paga",
                                        tint = MbColors.FgMuted,
                                        modifier = Modifier.size(20.dp),
                                    )
                                }
                            }
                        }
                    }
                }
            }
        }

        // Atalhos rápidos
        item {
            Row(
                modifier = Modifier.fillMaxWidth(),
                horizontalArrangement = Arrangement.spacedBy(10.dp),
            ) {
                Surface(
                    modifier = Modifier.weight(1f).clickable(onClick = onOpenQuickEntry),
                    shape = RoundedCornerShape(50),
                    color = MbColors.ActiveSurface,
                    border = BorderStroke(0.5.dp, MbColors.Accent.copy(alpha = 0.4f)),
                ) {
                    Row(
                        modifier = Modifier.padding(horizontal = 14.dp, vertical = 11.dp),
                        verticalAlignment = Alignment.CenterVertically,
                        horizontalArrangement = Arrangement.Center,
                    ) {
                        Icon(Icons.Rounded.AutoFixHigh, contentDescription = null, tint = MbColors.Accent, modifier = Modifier.size(16.dp))
                        Spacer(Modifier.width(6.dp))
                        Text("Lançar rápido", fontSize = 13.sp, fontWeight = FontWeight.Medium, color = MbColors.Accent)
                    }
                }
                Surface(
                    modifier = Modifier.weight(1f).clickable(onClick = onOpenAccounts),
                    shape = RoundedCornerShape(50),
                    color = MbColors.Surface,
                    border = BorderStroke(0.5.dp, MbColors.Border),
                ) {
                    Row(
                        modifier = Modifier.padding(horizontal = 14.dp, vertical = 11.dp),
                        verticalAlignment = Alignment.CenterVertically,
                        horizontalArrangement = Arrangement.Center,
                    ) {
                        Icon(Icons.Rounded.AccountBalance, contentDescription = null, tint = MbColors.Accent, modifier = Modifier.size(16.dp))
                        Spacer(Modifier.width(6.dp))
                        Text("Contas e cartões", fontSize = 13.sp, fontWeight = FontWeight.Medium, color = MbColors.Fg)
                    }
                }
            }
        }
    }

    // Simulador "Posso comprar?" instantâneo (offline)
    if (showCanIBuy && cycle != null) {
        var simAmount by remember { mutableStateOf("") }
        val cents = MoneyAndDates.parseBrlToCents(simAmount)
        val newRemaining = cycle.remainingCents - cents
        val newPerDay = kotlin.math.floor(newRemaining.toDouble() / cycle.remainingDays.coerceAtLeast(1)).toLong()
        ModalBottomSheet(
            onDismissRequest = { showCanIBuy = false },
            containerColor = MbColors.Background,
            contentColor = MbColors.Fg,
        ) {
            Column(
                modifier = Modifier
                    .fillMaxWidth()
                    .padding(horizontal = 20.dp)
                    .padding(bottom = 28.dp),
                verticalArrangement = Arrangement.spacedBy(12.dp),
            ) {
                Row(verticalAlignment = Alignment.CenterVertically) {
                    Icon(Icons.Rounded.AutoAwesome, contentDescription = null, tint = MbColors.Accent, modifier = Modifier.size(20.dp))
                    Spacer(Modifier.width(8.dp))
                    Text("Posso comprar?", fontSize = 17.sp, fontWeight = FontWeight.Medium, color = MbColors.Fg)
                }
                OutlinedTextField(
                    value = simAmount,
                    onValueChange = { simAmount = it },
                    modifier = Modifier.fillMaxWidth(),
                    label = { Text("Valor da compra (R$)") },
                    placeholder = { Text("Ex.: 50,00") },
                    keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Decimal),
                    singleLine = true,
                    shape = RoundedCornerShape(16.dp),
                    colors = mbTextFieldColors(),
                )
                if (cents > 0L) {
                    val safe = newRemaining >= 0L
                    MbCard(
                        containerColor = if (safe) MbColors.Success.copy(alpha = 0.12f) else MbColors.Danger.copy(alpha = 0.12f),
                        borderColor = if (safe) MbColors.Success.copy(alpha = 0.4f) else MbColors.Danger.copy(alpha = 0.4f),
                    ) {
                        Text(
                            text = if (safe) "Cabe no ciclo atual!" else "Estoura a sobra do ciclo atual",
                            fontSize = 15.sp,
                            fontWeight = FontWeight.Medium,
                            color = if (safe) MbColors.Success else MbColors.Danger,
                        )
                        Spacer(Modifier.height(4.dp))
                        Text(
                            text = "Nova sobra: ${MoneyAndDates.formatBrl(newRemaining, hideValues)} · Novo disponível/dia: ${MoneyAndDates.formatBrl(newPerDay, hideValues)}",
                            fontSize = 13.sp,
                            color = MbColors.Fg,
                        )
                    }
                }
            }
        }
    }
}
