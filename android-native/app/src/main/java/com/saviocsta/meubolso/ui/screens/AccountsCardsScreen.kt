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
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.rounded.Add
import androidx.compose.material.icons.rounded.CheckCircle
import androidx.compose.material.icons.rounded.ChevronLeft
import androidx.compose.material.icons.rounded.ChevronRight
import androidx.compose.material.icons.rounded.CreditCard
import androidx.compose.material.icons.rounded.Replay
import androidx.compose.material3.Button
import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.LinearProgressIndicator
import androidx.compose.material3.ModalBottomSheet
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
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
import com.saviocsta.meubolso.data.local.CreditCardEntity
import com.saviocsta.meubolso.domain.finance.AccountAndCycleEngine
import com.saviocsta.meubolso.domain.finance.CreditCardEngine
import com.saviocsta.meubolso.domain.finance.MoneyAndDates
import com.saviocsta.meubolso.ui.ComputedDashboardState
import com.saviocsta.meubolso.ui.components.MbCard
import com.saviocsta.meubolso.ui.components.StatusPill
import com.saviocsta.meubolso.ui.components.mbTextFieldColors

@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun AccountsCardsScreen(
    dashboard: ComputedDashboardState,
    hideValues: Boolean,
    initialSubTab: String = "accounts", // "accounts" | "cards"
    onSaveAccount: (name: String, initialBalanceCents: Long, balanceDate: String) -> Unit,
    onSaveCard: (name: String, limitCents: Long, closingDay: Int, dueDay: Int) -> Unit,
    onPayStatement: (card: CreditCardEntity, statementMonth: String, paidAmountCents: Long, paidAccountId: String?) -> Unit,
    onSaveCardCredit: (card: CreditCardEntity, statementMonth: String, description: String, amountCents: Long) -> Unit,
) {
    val snap = dashboard.snapshot
    val today = dashboard.todayIso
    val currentMonth = today.take(7)

    var subTab by remember { mutableStateOf(initialSubTab) }
    var cardMonth by remember { mutableStateOf(currentMonth) }
    var pendingDetailAccountId by remember { mutableStateOf<String?>(null) } // "all" or accountId
    var showNewAccount by remember { mutableStateOf(false) }
    var showNewCard by remember { mutableStateOf(false) }
    var activeCardForDetail by remember { mutableStateOf<CreditCardEntity?>(null) }

    val overview = dashboard.balanceBase?.accountsOverview
    val expectedMonthIncomes = remember(snap.paySchedules, snap.payEvents, snap.holidays, currentMonth, today) {
        AccountAndCycleEngine.buildEffectivePayEvents(
            schedules = snap.paySchedules,
            manualEvents = snap.payEvents,
            months = listOf(currentMonth),
            holidays = snap.holidays,
        ).filter { it.amountCents > 0L && it.adjustedDate.startsWith(currentMonth) && !AccountAndCycleEngine.isUnconfirmedPastExpected(it, today) }
    }

    LazyColumn(
        modifier = Modifier
            .fillMaxSize()
            .background(MbColors.Background),
        contentPadding = PaddingValues(start = 16.dp, end = 16.dp, top = 12.dp, bottom = 104.dp),
        verticalArrangement = Arrangement.spacedBy(12.dp),
    ) {
        // Seletor Contas | Cartões
        item {
            Row(
                modifier = Modifier
                    .fillMaxWidth()
                    .clip(RoundedCornerShape(50))
                    .background(MbColors.Surface)
                    .padding(4.dp),
                horizontalArrangement = Arrangement.spacedBy(4.dp),
            ) {
                listOf("accounts" to "Contas", "cards" to "Cartões").forEach { (id, label) ->
                    val active = subTab == id
                    Box(
                        modifier = Modifier
                            .weight(1f)
                            .clip(RoundedCornerShape(50))
                            .background(if (active) MbColors.SegmentActive else Color.Transparent)
                            .clickable { subTab = id }
                            .padding(vertical = 9.dp),
                        contentAlignment = Alignment.Center,
                    ) {
                        Text(label, fontSize = 13.sp, fontWeight = FontWeight.Medium, color = if (active) MbColors.Fg else MbColors.FgMuted)
                    }
                }
            }
        }

        if (subTab == "accounts") {
            // Resumo consolidado: Em conta hoje + Se nada entrar (tocável!)
            item {
                val totalNow = overview?.totalCurrentBalanceCents ?: 0L
                val totalIfNothing = overview?.totalProjectedBalanceCents ?: 0L
                MbCard(cornerRadius = 24.dp, contentPadding = 20.dp) {
                    Row(
                        modifier = Modifier.fillMaxWidth(),
                        horizontalArrangement = Arrangement.SpaceBetween,
                        verticalAlignment = Alignment.CenterVertically,
                    ) {
                        Column(modifier = Modifier.weight(1f)) {
                            Text("Em conta hoje (${overview?.summaries?.size ?: 0})", fontSize = 12.sp, color = MbColors.FgMuted)
                            Text(
                                text = MoneyAndDates.formatBrl(totalNow, hideValues),
                                fontSize = 28.sp,
                                fontWeight = FontWeight.Medium,
                                color = if (totalNow < 0L) MbColors.Danger else MbColors.Fg,
                            )
                            if (totalIfNothing != totalNow) {
                                Spacer(Modifier.height(6.dp))
                                Surface(
                                    modifier = Modifier.clickable { pendingDetailAccountId = "all" },
                                    shape = RoundedCornerShape(50),
                                    color = MbColors.Background,
                                ) {
                                    Row(
                                        modifier = Modifier.padding(horizontal = 10.dp, vertical = 5.dp),
                                        verticalAlignment = Alignment.CenterVertically,
                                    ) {
                                        Text("Se nada entrar: ", fontSize = 12.sp, color = MbColors.FgMuted)
                                        Text(
                                            text = MoneyAndDates.formatBrl(totalIfNothing, hideValues),
                                            fontSize = 12.sp,
                                            fontWeight = FontWeight.Medium,
                                            color = if (totalIfNothing < 0L) MbColors.Danger else MbColors.Fg,
                                        )
                                        Icon(Icons.Rounded.ChevronRight, contentDescription = null, tint = MbColors.FgMuted, modifier = Modifier.size(16.dp))
                                    }
                                }
                            }
                        }
                        Button(
                            onClick = { showNewAccount = true },
                            shape = RoundedCornerShape(50),
                            colors = ButtonDefaults.buttonColors(containerColor = MbColors.Accent, contentColor = MbColors.AccentFg),
                        ) {
                            Icon(Icons.Rounded.Add, contentDescription = null, modifier = Modifier.size(16.dp))
                            Spacer(Modifier.width(4.dp))
                            Text("Conta", fontSize = 13.sp, fontWeight = FontWeight.Medium)
                        }
                    }
                }
            }

            items(overview?.summaries.orEmpty(), key = { it.account.id }) { sum ->
                MbCard(cornerRadius = 20.dp, contentPadding = 16.dp) {
                    Row(modifier = Modifier.fillMaxWidth(), verticalAlignment = Alignment.CenterVertically) {
                        Box(
                            modifier = Modifier
                                .size(40.dp)
                                .clip(RoundedCornerShape(12.dp))
                                .background(parseHexColor(sum.account.color, MbColors.Purple)),
                            contentAlignment = Alignment.Center,
                        ) {
                            Text(sum.account.name.take(2).uppercase(), color = Color.White, fontSize = 13.sp, fontWeight = FontWeight.Medium)
                        }
                        Spacer(Modifier.width(12.dp))
                        Column(modifier = Modifier.weight(1f)) {
                            Text(sum.account.name, fontSize = 15.sp, fontWeight = FontWeight.Medium, color = MbColors.Fg)
                            Text("Desde ${MoneyAndDates.formatIsoBr(sum.account.balanceDate)}", fontSize = 12.sp, color = MbColors.FgMuted)
                        }
                        Column(horizontalAlignment = Alignment.End) {
                            Text("EM CONTA HOJE", fontSize = 10.sp, color = MbColors.FgMuted)
                            Text(
                                text = MoneyAndDates.formatBrl(sum.currentBalanceCents, hideValues),
                                fontSize = 16.sp,
                                fontWeight = FontWeight.Medium,
                                color = if (sum.currentBalanceCents < 0L) MbColors.Danger else MbColors.Fg,
                            )
                            if (sum.pendingNetCents != 0L) {
                                Row(
                                    modifier = Modifier.clickable { pendingDetailAccountId = sum.account.id },
                                    verticalAlignment = Alignment.CenterVertically,
                                ) {
                                    Text("Se nada entrar: ", fontSize = 12.sp, color = MbColors.FgMuted)
                                    Text(
                                        text = MoneyAndDates.formatBrl(sum.projectedBalanceCents, hideValues),
                                        fontSize = 12.sp,
                                        fontWeight = FontWeight.Medium,
                                        color = if (sum.projectedBalanceCents < 0L) MbColors.Danger else MbColors.Success,
                                    )
                                    Icon(Icons.Rounded.ChevronRight, contentDescription = null, tint = MbColors.FgMuted, modifier = Modifier.size(14.dp))
                                }
                            }
                        }
                    }
                }
            }
        } else {
            // Aba Cartões: seletor de mês + botão Novo cartão
            item {
                Row(
                    modifier = Modifier.fillMaxWidth(),
                    horizontalArrangement = Arrangement.spacedBy(8.dp),
                    verticalAlignment = Alignment.CenterVertically,
                ) {
                    Surface(
                        modifier = Modifier.weight(1f),
                        shape = RoundedCornerShape(50),
                        color = MbColors.Surface,
                        border = BorderStroke(0.5.dp, MbColors.Border),
                    ) {
                        Row(
                            modifier = Modifier.padding(horizontal = 4.dp, vertical = 2.dp),
                            verticalAlignment = Alignment.CenterVertically,
                            horizontalArrangement = Arrangement.SpaceBetween,
                        ) {
                            IconButton(onClick = { cardMonth = MoneyAndDates.addYearMonths(cardMonth, -1) }) {
                                Icon(Icons.Rounded.ChevronLeft, contentDescription = "Fatura anterior", tint = MbColors.FgMuted)
                            }
                            Text("Fatura ${MoneyAndDates.formatYearMonthPt(cardMonth)}", fontSize = 14.sp, fontWeight = FontWeight.Medium, color = MbColors.Fg)
                            IconButton(onClick = { cardMonth = MoneyAndDates.addYearMonths(cardMonth, 1) }) {
                                Icon(Icons.Rounded.ChevronRight, contentDescription = "Próxima fatura", tint = MbColors.FgMuted)
                            }
                        }
                    }
                    Button(
                        onClick = { showNewCard = true },
                        shape = RoundedCornerShape(50),
                        colors = ButtonDefaults.buttonColors(containerColor = MbColors.Accent, contentColor = MbColors.AccentFg),
                    ) {
                        Icon(Icons.Rounded.Add, contentDescription = null, modifier = Modifier.size(16.dp))
                        Spacer(Modifier.width(4.dp))
                        Text("Cartão", fontSize = 13.sp, fontWeight = FontWeight.Medium)
                    }
                }
            }

            items(snap.creditCards.filter { it.isActive }, key = { it.id }) { card ->
                val summary = remember(card, cardMonth, snap.transactions, snap.statements, today) {
                    CreditCardEngine.computeCardStatementSummary(card, cardMonth, snap.transactions, snap.statements, today)
                }
                val cardColor = parseHexColor(card.color, MbColors.Purple)
                MbCard(
                    cornerRadius = 22.dp,
                    contentPadding = 18.dp,
                    modifier = Modifier.clickable { activeCardForDetail = card },
                ) {
                    Row(modifier = Modifier.fillMaxWidth(), verticalAlignment = Alignment.CenterVertically) {
                        Box(
                            modifier = Modifier
                                .size(40.dp)
                                .clip(RoundedCornerShape(12.dp))
                                .background(cardColor),
                            contentAlignment = Alignment.Center,
                        ) {
                            Icon(Icons.Rounded.CreditCard, contentDescription = null, tint = Color.White, modifier = Modifier.size(20.dp))
                        }
                        Spacer(Modifier.width(12.dp))
                        Column(modifier = Modifier.weight(1f)) {
                            Text(card.name, fontSize = 16.sp, fontWeight = FontWeight.Medium, color = MbColors.Fg)
                            Text(
                                "Fecha ${MoneyAndDates.formatShortDayMonth(summary.closingDateIso)} · vence ${MoneyAndDates.formatShortDayMonth(summary.dueDateIso)}",
                                fontSize = 12.sp,
                                color = MbColors.FgMuted,
                            )
                        }
                        StatusPill(
                            text = when (summary.statementStatus) {
                                "paid" -> "Paga"
                                "overdue" -> "Vencida"
                                "closed" -> "Fechada"
                                else -> "Aberta"
                            },
                            color = when (summary.statementStatus) {
                                "paid" -> MbColors.Success
                                "overdue" -> MbColors.Danger
                                "closed" -> MbColors.Warning
                                else -> MbColors.Accent
                            },
                        )
                    }
                    Spacer(Modifier.height(14.dp))
                    Row(modifier = Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.SpaceBetween) {
                        Column {
                            Text("Fatura ${MoneyAndDates.formatYearMonthPt(cardMonth)}", fontSize = 11.sp, color = MbColors.FgMuted)
                            Text(MoneyAndDates.formatBrl(summary.statementTotalCents, hideValues), fontSize = 22.sp, fontWeight = FontWeight.Medium, color = MbColors.Fg)
                        }
                        Column(horizontalAlignment = Alignment.End) {
                            Text("Limite livre", fontSize = 11.sp, color = MbColors.FgMuted)
                            Text(
                                MoneyAndDates.formatBrl(summary.availableLimitCents, hideValues),
                                fontSize = 16.sp,
                                fontWeight = FontWeight.Medium,
                                color = if (summary.availableLimitCents < 0L) MbColors.Danger else MbColors.Success,
                            )
                        }
                    }
                    Spacer(Modifier.height(10.dp))
                    LinearProgressIndicator(
                        progress = { (summary.limitUsagePct / 100f).coerceIn(0f, 1f) },
                        modifier = Modifier.fillMaxWidth().height(6.dp).clip(RoundedCornerShape(50)),
                        color = if (summary.limitUsagePct >= 100) MbColors.Danger else cardColor,
                        trackColor = MbColors.SurfaceMuted,
                    )
                }
            }
        }
    }

    // Sheet Detalhamento "Se nada entrar"
    if (pendingDetailAccountId != null && overview != null) {
        val targetSum = if (pendingDetailAccountId == "all") null else overview.summaries.firstOrNull { it.account.id == pendingDetailAccountId }
        val items = targetSum?.pendingTransactions ?: overview.summaries.flatMap { it.pendingTransactions }.sortedBy { it.date }
        val monthItems = items.filter { it.date.startsWith(currentMonth) }
        val futureItems = items.filter { it.date.take(7) > currentMonth }
        val curBal = targetSum?.currentBalanceCents ?: overview.totalCurrentBalanceCents
        val projBal = targetSum?.projectedBalanceCents ?: overview.totalProjectedBalanceCents

        ModalBottomSheet(
            onDismissRequest = { pendingDetailAccountId = null },
            containerColor = MbColors.Background,
            contentColor = MbColors.Fg,
        ) {
            Column(
                modifier = Modifier
                    .fillMaxWidth()
                    .padding(horizontal = 20.dp)
                    .padding(bottom = 28.dp)
                    .verticalScroll(rememberScrollState()),
                verticalArrangement = Arrangement.spacedBy(12.dp),
            ) {
                Text(
                    text = targetSum?.let { "Detalhe · ${it.account.name}" } ?: "Detalhe · Todas as contas",
                    fontSize = 17.sp,
                    fontWeight = FontWeight.Medium,
                    color = MbColors.Fg,
                )
                MbCard {
                    Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.SpaceBetween) {
                        Text("Em conta hoje", fontSize = 13.sp, color = MbColors.FgMuted)
                        Text(MoneyAndDates.formatBrl(curBal, hideValues), fontSize = 13.sp, fontWeight = FontWeight.Medium, color = MbColors.Fg)
                    }
                    Spacer(Modifier.height(6.dp))
                    Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.SpaceBetween) {
                        Text("Pendências neste mês (${monthItems.size})", fontSize = 13.sp, color = MbColors.FgMuted)
                        Text(MoneyAndDates.formatBrl(monthItems.sumOf { if (it.type == "income") it.amountCents else -it.amountCents }, hideValues), fontSize = 13.sp, color = MbColors.Danger)
                    }
                    if (futureItems.isNotEmpty()) {
                        Spacer(Modifier.height(6.dp))
                        Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.SpaceBetween) {
                            Text("Pendências meses futuros (${futureItems.size})", fontSize = 13.sp, color = MbColors.FgMuted)
                            Text(MoneyAndDates.formatBrl(futureItems.sumOf { if (it.type == "income") it.amountCents else -it.amountCents }, hideValues), fontSize = 13.sp, color = MbColors.Danger)
                        }
                    }
                    Spacer(Modifier.height(8.dp))
                    HorizontalDivider(color = MbColors.Border, thickness = 0.5.dp)
                    Spacer(Modifier.height(8.dp))
                    Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.SpaceBetween) {
                        Text("Se nada entrar (todos os meses)", fontSize = 13.sp, fontWeight = FontWeight.Medium, color = MbColors.Fg)
                        Text(MoneyAndDates.formatBrl(projBal, hideValues), fontSize = 14.sp, fontWeight = FontWeight.Medium, color = if (projBal < 0L) MbColors.Danger else MbColors.Success)
                    }
                }

                if (expectedMonthIncomes.isNotEmpty()) {
                    MbCard(
                        containerColor = MbColors.Success.copy(alpha = 0.1f),
                        borderColor = MbColors.Success.copy(alpha = 0.35f),
                    ) {
                        Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.SpaceBetween) {
                            Text("Entradas previstas neste mês", fontSize = 13.sp, fontWeight = FontWeight.Medium, color = MbColors.Fg)
                            Text(
                                MoneyAndDates.formatBrl(expectedMonthIncomes.sumOf { it.amountCents }, hideValues, "+"),
                                fontSize = 13.sp,
                                fontWeight = FontWeight.Medium,
                                color = MbColors.Success,
                            )
                        }
                        Spacer(Modifier.height(6.dp))
                        expectedMonthIncomes.forEach { ev ->
                            Row(Modifier.fillMaxWidth().padding(vertical = 2.dp), horizontalArrangement = Arrangement.SpaceBetween) {
                                Text("${ev.label} · ${MoneyAndDates.formatShortDayMonth(ev.adjustedDate)}", fontSize = 12.sp, color = MbColors.FgMuted)
                                Text(MoneyAndDates.formatBrl(ev.amountCents, hideValues, "+"), fontSize = 12.sp, color = MbColors.Success)
                            }
                        }
                    }
                }

                Text("Lançamentos pendentes vinculados (${items.size})", fontSize = 12.sp, color = MbColors.FgMuted)
                items.forEach { tx ->
                    Row(Modifier.fillMaxWidth().padding(vertical = 4.dp), horizontalArrangement = Arrangement.SpaceBetween) {
                        Column(Modifier.weight(1f)) {
                            Text(tx.description, fontSize = 13.sp, fontWeight = FontWeight.Medium, color = MbColors.Fg, maxLines = 1, overflow = TextOverflow.Ellipsis)
                            Text(MoneyAndDates.formatIsoBr(tx.date), fontSize = 11.sp, color = MbColors.FgMuted)
                        }
                        Text(
                            MoneyAndDates.formatBrl(tx.amountCents, hideValues, if (tx.type == "income") "+" else "-"),
                            fontSize = 13.sp,
                            fontWeight = FontWeight.Medium,
                            color = if (tx.type == "income") MbColors.Success else MbColors.Danger,
                        )
                    }
                }
            }
        }
    }

    // Sheet Detalhe do Cartão: pagar fatura + lançar estorno/crédito + itens da fatura
    activeCardForDetail?.let { card ->
        val summary = CreditCardEngine.computeCardStatementSummary(card, cardMonth, snap.transactions, snap.statements, today)
        var showCreditForm by remember { mutableStateOf(false) }
        var creditDesc by remember { mutableStateOf("Estorno na fatura") }
        var creditAmount by remember { mutableStateOf("") }
        var selectedPayAccId by remember { mutableStateOf(snap.accounts.firstOrNull { it.isActive }?.id) }

        val cardItems = snap.transactions.filter { tx ->
            tx.deletedAt == null && tx.creditCardId == card.id && tx.statementPaymentId == null &&
                (tx.type == "expense" || CreditCardEngine.isCardCredit(tx.notes)) &&
                CreditCardEngine.resolveTransactionStatementMonth(tx, card) == cardMonth
        }

        ModalBottomSheet(
            onDismissRequest = { activeCardForDetail = null },
            containerColor = MbColors.Background,
            contentColor = MbColors.Fg,
        ) {
            Column(
                modifier = Modifier
                    .fillMaxWidth()
                    .padding(horizontal = 20.dp)
                    .padding(bottom = 28.dp)
                    .verticalScroll(rememberScrollState()),
                verticalArrangement = Arrangement.spacedBy(12.dp),
            ) {
                Text("${card.name} · Fatura ${MoneyAndDates.formatYearMonthPt(cardMonth)}", fontSize = 17.sp, fontWeight = FontWeight.Medium, color = MbColors.Fg)
                Text(
                    "Fecha ${MoneyAndDates.formatIsoBr(summary.closingDateIso)} · Vence ${MoneyAndDates.formatIsoBr(summary.dueDateIso)}",
                    fontSize = 12.sp,
                    color = MbColors.FgMuted,
                )

                Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                    if (summary.statementPendingCents > 0L) {
                        Button(
                            onClick = {
                                onPayStatement(card, cardMonth, summary.statementPendingCents, selectedPayAccId)
                                activeCardForDetail = null
                            },
                            shape = RoundedCornerShape(50),
                            colors = ButtonDefaults.buttonColors(containerColor = MbColors.Accent, contentColor = MbColors.AccentFg),
                        ) {
                            Icon(Icons.Rounded.CheckCircle, contentDescription = null, modifier = Modifier.size(16.dp))
                            Spacer(Modifier.width(6.dp))
                            Text("Marcar paga (${MoneyAndDates.formatBrl(summary.statementPendingCents, hideValues)})", fontSize = 12.sp)
                        }
                    }
                    OutlinedButton(
                        onClick = { showCreditForm = !showCreditForm },
                        shape = RoundedCornerShape(50),
                        border = BorderStroke(0.5.dp, MbColors.Border),
                    ) {
                        Icon(Icons.Rounded.Replay, contentDescription = null, tint = MbColors.Success, modifier = Modifier.size(15.dp))
                        Spacer(Modifier.width(4.dp))
                        Text("Estorno", fontSize = 12.sp, color = MbColors.Fg)
                    }
                }

                if (showCreditForm) {
                    MbCard {
                        Text("Estorno / Cashback na fatura", fontSize = 13.sp, fontWeight = FontWeight.Medium, color = MbColors.Fg)
                        Spacer(Modifier.height(8.dp))
                        OutlinedTextField(
                            value = creditDesc,
                            onValueChange = { creditDesc = it },
                            modifier = Modifier.fillMaxWidth(),
                            label = { Text("Descrição") },
                            singleLine = true,
                            shape = RoundedCornerShape(14.dp),
                            colors = mbTextFieldColors(),
                        )
                        Spacer(Modifier.height(8.dp))
                        OutlinedTextField(
                            value = creditAmount,
                            onValueChange = { creditAmount = it },
                            modifier = Modifier.fillMaxWidth(),
                            label = { Text("Valor (R$)") },
                            keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Decimal),
                            singleLine = true,
                            shape = RoundedCornerShape(14.dp),
                            colors = mbTextFieldColors(),
                        )
                        Spacer(Modifier.height(10.dp))
                        Button(
                            onClick = {
                                val cents = MoneyAndDates.parseBrlToCents(creditAmount)
                                if (cents > 0L) {
                                    onSaveCardCredit(card, cardMonth, creditDesc, cents)
                                    showCreditForm = false
                                    creditAmount = ""
                                }
                            },
                            modifier = Modifier.fillMaxWidth(),
                            shape = RoundedCornerShape(50),
                            colors = ButtonDefaults.buttonColors(containerColor = MbColors.Accent, contentColor = MbColors.AccentFg),
                        ) {
                            Text("Aplicar crédito na fatura")
                        }
                    }
                }

                Text("Itens na fatura (${cardItems.size})", fontSize = 12.sp, color = MbColors.FgMuted)
                cardItems.forEach { tx ->
                    val isCredit = CreditCardEngine.isCardCredit(tx.notes)
                    val isSub = CreditCardEngine.isSubscription(tx.notes)
                    Row(Modifier.fillMaxWidth().padding(vertical = 4.dp), horizontalArrangement = Arrangement.SpaceBetween) {
                        Column(Modifier.weight(1f)) {
                            Text(tx.description, fontSize = 13.sp, fontWeight = FontWeight.Medium, color = MbColors.Fg)
                            Text(
                                text = if (isSub) "${MoneyAndDates.formatIsoBr(tx.date)} · Assinatura · todo dia ${tx.date.takeLast(2).toIntOrNull() ?: 1}"
                                else if (isCredit) "${MoneyAndDates.formatIsoBr(tx.date)} · Estorno / Crédito"
                                else MoneyAndDates.formatIsoBr(tx.date),
                                fontSize = 11.sp,
                                color = if (isCredit) MbColors.Success else MbColors.FgMuted,
                            )
                        }
                        Text(
                            MoneyAndDates.formatBrl(tx.amountCents, hideValues, if (isCredit) "-" else ""),
                            fontSize = 13.sp,
                            fontWeight = FontWeight.Medium,
                            color = if (isCredit) MbColors.Success else MbColors.Fg,
                        )
                    }
                }
            }
        }
    }

    // Sheet Nova Conta
    if (showNewAccount) {
        var name by remember { mutableStateOf("") }
        var balance by remember { mutableStateOf("") }
        ModalBottomSheet(onDismissRequest = { showNewAccount = false }, containerColor = MbColors.Background, contentColor = MbColors.Fg) {
            Column(Modifier.fillMaxWidth().padding(20.dp), verticalArrangement = Arrangement.spacedBy(12.dp)) {
                Text("Nova conta bancária", fontSize = 17.sp, fontWeight = FontWeight.Medium, color = MbColors.Fg)
                OutlinedTextField(value = name, onValueChange = { name = it }, label = { Text("Nome da conta") }, placeholder = { Text("Ex.: Nubank, Inter") }, singleLine = true, modifier = Modifier.fillMaxWidth(), shape = RoundedCornerShape(14.dp), colors = mbTextFieldColors())
                OutlinedTextField(value = balance, onValueChange = { balance = it }, label = { Text("Saldo atual hoje (R$)") }, placeholder = { Text("0,00") }, keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Decimal), singleLine = true, modifier = Modifier.fillMaxWidth(), shape = RoundedCornerShape(14.dp), colors = mbTextFieldColors())
                Button(
                    onClick = {
                        if (name.isNotBlank()) {
                            onSaveAccount(name, MoneyAndDates.parseBrlToCents(balance), today)
                            showNewAccount = false
                        }
                    },
                    enabled = name.isNotBlank(),
                    modifier = Modifier.fillMaxWidth().height(48.dp),
                    shape = RoundedCornerShape(50),
                    colors = ButtonDefaults.buttonColors(containerColor = MbColors.Accent, contentColor = MbColors.AccentFg),
                ) {
                    Text("Salvar conta")
                }
                Spacer(Modifier.height(12.dp))
            }
        }
    }

    // Sheet Novo Cartão
    if (showNewCard) {
        var name by remember { mutableStateOf("") }
        var limit by remember { mutableStateOf("") }
        var closing by remember { mutableStateOf("25") }
        var due by remember { mutableStateOf("1") }
        ModalBottomSheet(onDismissRequest = { showNewCard = false }, containerColor = MbColors.Background, contentColor = MbColors.Fg) {
            Column(Modifier.fillMaxWidth().padding(20.dp), verticalArrangement = Arrangement.spacedBy(12.dp)) {
                Text("Novo cartão de crédito", fontSize = 17.sp, fontWeight = FontWeight.Medium, color = MbColors.Fg)
                OutlinedTextField(value = name, onValueChange = { name = it }, label = { Text("Nome do cartão") }, placeholder = { Text("Ex.: Nubank, PicPay") }, singleLine = true, modifier = Modifier.fillMaxWidth(), shape = RoundedCornerShape(14.dp), colors = mbTextFieldColors())
                OutlinedTextField(value = limit, onValueChange = { limit = it }, label = { Text("Limite total (R$)") }, keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Decimal), singleLine = true, modifier = Modifier.fillMaxWidth(), shape = RoundedCornerShape(14.dp), colors = mbTextFieldColors())
                Row(horizontalArrangement = Arrangement.spacedBy(10.dp)) {
                    OutlinedTextField(value = closing, onValueChange = { closing = it.filter { c -> c.isDigit() }.take(2) }, label = { Text("Dia fechamento") }, keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Number), singleLine = true, modifier = Modifier.weight(1f), shape = RoundedCornerShape(14.dp), colors = mbTextFieldColors())
                    OutlinedTextField(value = due, onValueChange = { due = it.filter { c -> c.isDigit() }.take(2) }, label = { Text("Dia vencimento") }, keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Number), singleLine = true, modifier = Modifier.weight(1f), shape = RoundedCornerShape(14.dp), colors = mbTextFieldColors())
                }
                Button(
                    onClick = {
                        if (name.isNotBlank()) {
                            onSaveCard(name, MoneyAndDates.parseBrlToCents(limit), closing.toIntOrNull() ?: 25, due.toIntOrNull() ?: 1)
                            showNewCard = false
                        }
                    },
                    enabled = name.isNotBlank(),
                    modifier = Modifier.fillMaxWidth().height(48.dp),
                    shape = RoundedCornerShape(50),
                    colors = ButtonDefaults.buttonColors(containerColor = MbColors.Accent, contentColor = MbColors.AccentFg),
                ) {
                    Text("Salvar cartão")
                }
                Spacer(Modifier.height(12.dp))
            }
        }
    }
}
