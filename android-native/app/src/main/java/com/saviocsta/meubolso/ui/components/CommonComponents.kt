package com.saviocsta.meubolso.ui.components

import android.graphics.BitmapFactory
import android.util.Base64
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.PickVisualMediaRequest
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ColumnScope
import androidx.compose.foundation.layout.ExperimentalLayoutApi
import androidx.compose.foundation.layout.FlowRow
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.rounded.AutoFixHigh
import androidx.compose.material.icons.rounded.Check
import androidx.compose.material.icons.rounded.Close
import androidx.compose.material.icons.rounded.CreditCard
import androidx.compose.material.icons.rounded.PhotoCamera
import androidx.compose.material.icons.rounded.Repeat
import androidx.compose.ui.platform.LocalContext
import java.io.ByteArrayOutputStream
import androidx.compose.material3.Button
import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.FilterChip
import androidx.compose.material3.FilterChipDefaults
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.ModalBottomSheet
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.OutlinedTextFieldDefaults
import androidx.compose.material3.Surface
import androidx.compose.material3.Switch
import androidx.compose.material3.SwitchDefaults
import androidx.compose.material3.Text
import androidx.compose.material3.rememberModalBottomSheetState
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
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.saviocsta.meubolso.core.theme.MbColors
import com.saviocsta.meubolso.core.theme.parseHexColor
import com.saviocsta.meubolso.data.local.AccountEntity
import com.saviocsta.meubolso.data.local.CategoryEntity
import com.saviocsta.meubolso.data.local.CreditCardEntity
import com.saviocsta.meubolso.data.local.TransactionEntity
import com.saviocsta.meubolso.domain.finance.CreditCardEngine
import com.saviocsta.meubolso.domain.finance.MoneyAndDates
import com.saviocsta.meubolso.domain.finance.ParsedQuickEntry
import com.saviocsta.meubolso.domain.finance.QuickEntryParser

@Composable
fun MbCard(
    modifier: Modifier = Modifier,
    cornerRadius: Dp = 20.dp,
    containerColor: Color = MbColors.Surface,
    borderColor: Color = MbColors.Border,
    contentPadding: Dp = 16.dp,
    onClick: (() -> Unit)? = null,
    content: @Composable ColumnScope.() -> Unit,
) {
    if (onClick != null) {
        Surface(
            onClick = onClick,
            modifier = modifier
                .fillMaxWidth()
                .bounceClick(0.985f),
            shape = RoundedCornerShape(cornerRadius),
            color = containerColor,
            border = BorderStroke(0.6.dp, borderColor),
            shadowElevation = 2.dp,
        ) {
            Column(modifier = Modifier.padding(contentPadding), content = content)
        }
    } else {
        Surface(
            modifier = modifier.fillMaxWidth(),
            shape = RoundedCornerShape(cornerRadius),
            color = containerColor,
            border = BorderStroke(0.6.dp, borderColor),
            shadowElevation = 2.dp,
        ) {
            Column(modifier = Modifier.padding(contentPadding), content = content)
        }
    }
}

@Composable
fun StatusPill(
    text: String,
    color: Color = MbColors.Accent,
    backgroundColor: Color = MbColors.ActiveSurface,
) {
    Box(
        modifier = Modifier
            .clip(RoundedCornerShape(50))
            .background(backgroundColor)
            .padding(horizontal = 8.dp, vertical = 3.dp),
    ) {
        Text(
            text = text,
            color = color,
            fontSize = 11.sp,
            fontWeight = FontWeight.Medium,
        )
    }
}

@Composable
fun mbTextFieldColors() = OutlinedTextFieldDefaults.colors(
    focusedBorderColor = MbColors.Accent,
    unfocusedBorderColor = MbColors.Border,
    focusedTextColor = MbColors.Fg,
    unfocusedTextColor = MbColors.Fg,
    focusedLabelColor = MbColors.Accent,
    unfocusedLabelColor = MbColors.FgMuted,
    focusedContainerColor = MbColors.Surface,
    unfocusedContainerColor = MbColors.Surface,
    cursorColor = MbColors.Accent,
)

@OptIn(ExperimentalMaterial3Api::class, ExperimentalLayoutApi::class)
@Composable
fun QuickEntryBottomSheet(
    todayIso: String,
    categories: List<CategoryEntity>,
    creditCards: List<CreditCardEntity>,
    accounts: List<AccountEntity>,
    hideValues: Boolean,
    onDismiss: () -> Unit,
    onAdjustInFullModal: (ParsedQuickEntry) -> Unit,
    onSaveDirect: (ParsedQuickEntry) -> Unit,
    onPickReceiptPhoto: ((String) -> Unit)? = null,
) {
    val context = LocalContext.current
    val sheetState = rememberModalBottomSheetState(skipPartiallyExpanded = true)
    var inputText by remember { mutableStateOf("") }

    val photoPicker = rememberLauncherForActivityResult(
        contract = ActivityResultContracts.PickVisualMedia(),
    ) { uri ->
        if (uri != null && onPickReceiptPhoto != null) {
            runCatching {
                val inputStream = context.contentResolver.openInputStream(uri)
                val bmp = BitmapFactory.decodeStream(inputStream)
                inputStream?.close()
                if (bmp != null) {
                    val maxDim = 1280
                    val scaled = if (bmp.width > maxDim || bmp.height > maxDim) {
                        val ratio = minOf(maxDim.toFloat() / bmp.width, maxDim.toFloat() / bmp.height)
                        android.graphics.Bitmap.createScaledBitmap(
                            bmp,
                            (bmp.width * ratio).toInt().coerceAtLeast(1),
                            (bmp.height * ratio).toInt().coerceAtLeast(1),
                            true,
                        )
                    } else {
                        bmp
                    }
                    val baos = ByteArrayOutputStream()
                    scaled.compress(android.graphics.Bitmap.CompressFormat.JPEG, 82, baos)
                    val b64 = Base64.encodeToString(baos.toByteArray(), Base64.NO_WRAP)
                    onPickReceiptPhoto("data:image/jpeg;base64,$b64")
                }
            }
        }
    }

    val parsed = remember(inputText, todayIso, categories, creditCards, accounts) {
        if (inputText.isBlank()) null
        else QuickEntryParser.parse(inputText, todayIso, categories, creditCards, accounts)
    }

    val matchedCard = remember(parsed, creditCards) {
        parsed?.creditCardId?.let { cid -> creditCards.firstOrNull { it.id == cid } }
    }

    val examples = listOf(
        "Mercado 87,50 no Nubank",
        "Netflix 39,90 assinatura todo dia 15",
        "Pix recebido 250 freela ontem",
        "Aluguel 1200 dia 10 pix",
    )

    ModalBottomSheet(
        onDismissRequest = onDismiss,
        sheetState = sheetState,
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
            Row(
                modifier = Modifier.fillMaxWidth(),
                horizontalArrangement = Arrangement.SpaceBetween,
                verticalAlignment = Alignment.CenterVertically,
            ) {
                Row(verticalAlignment = Alignment.CenterVertically) {
                    Icon(
                        Icons.Rounded.AutoFixHigh,
                        contentDescription = null,
                        tint = MbColors.Accent,
                        modifier = Modifier.size(20.dp),
                    )
                    Spacer(Modifier.width(8.dp))
                    Text(
                        "Lançamento rápido (offline)",
                        fontSize = 17.sp,
                        fontWeight = FontWeight.Medium,
                        color = MbColors.Fg,
                    )
                }
                IconButton(onClick = onDismiss) {
                    Icon(Icons.Rounded.Close, contentDescription = "Fechar", tint = MbColors.FgMuted)
                }
            }

            OutlinedTextField(
                value = inputText,
                onValueChange = { inputText = it },
                modifier = Modifier.fillMaxWidth(),
                label = { Text("Digite uma frase curta") },
                placeholder = { Text("Ex.: Mercado 87,50 no Nubank") },
                minLines = 2,
                shape = RoundedCornerShape(16.dp),
                colors = mbTextFieldColors(),
            )

            if (onPickReceiptPhoto != null) {
                OutlinedButton(
                    onClick = {
                        photoPicker.launch(
                            PickVisualMediaRequest(ActivityResultContracts.PickVisualMedia.ImageOnly),
                        )
                    },
                    modifier = Modifier.fillMaxWidth().height(44.dp),
                    shape = RoundedCornerShape(50),
                    border = BorderStroke(0.6.dp, MbColors.Accent.copy(alpha = 0.5f)),
                ) {
                    Icon(Icons.Rounded.PhotoCamera, contentDescription = null, tint = MbColors.AccentBright, modifier = Modifier.size(18.dp))
                    Spacer(Modifier.width(8.dp))
                    Text("Ler comprovante / print da galeria (IA)", color = MbColors.AccentBright, fontSize = 13.sp, fontWeight = FontWeight.Medium)
                }
            }

            if (inputText.isBlank()) {
                FlowRow(
                    horizontalArrangement = Arrangement.spacedBy(8.dp),
                    verticalArrangement = Arrangement.spacedBy(6.dp),
                ) {
                    examples.forEach { ex ->
                        FilterChip(
                            selected = false,
                            onClick = { inputText = ex },
                            label = { Text(ex, fontSize = 12.sp) },
                            colors = FilterChipDefaults.filterChipColors(
                                containerColor = MbColors.Surface,
                                labelColor = MbColors.FgMuted,
                            ),
                        )
                    }
                }
            }

            if (parsed != null) {
                MbCard(
                    containerColor = MbColors.Surface,
                    borderColor = MbColors.Accent.copy(alpha = 0.45f),
                ) {
                    Row(
                        modifier = Modifier.fillMaxWidth(),
                        horizontalArrangement = Arrangement.SpaceBetween,
                        verticalAlignment = Alignment.Top,
                    ) {
                        Column(modifier = Modifier.weight(1f)) {
                            Row(horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                                StatusPill(
                                    text = when (parsed.type) {
                                        "income" -> "Entrada"
                                        "savings" -> "Guardado"
                                        else -> "Saída"
                                    },
                                    color = when (parsed.type) {
                                        "income" -> MbColors.Success
                                        "savings" -> MbColors.Accent
                                        else -> MbColors.Danger
                                    },
                                )
                                if (parsed.isSubscription) {
                                    StatusPill(
                                        text = "Assinatura · todo dia ${parsed.subscriptionBillingDay ?: 1}",
                                    )
                                }
                            }
                            Spacer(Modifier.height(6.dp))
                            Text(
                                text = parsed.description,
                                fontSize = 16.sp,
                                fontWeight = FontWeight.Medium,
                                color = MbColors.Fg,
                            )
                        }
                        Text(
                            text = parsed.amountCents?.let {
                                MoneyAndDates.formatBrl(
                                    it,
                                    hideValues = hideValues,
                                    prefix = if (parsed.type == "income") "+" else "-",
                                )
                            } ?: "Informe o valor",
                            fontSize = 18.sp,
                            fontWeight = FontWeight.Medium,
                            color = when {
                                parsed.amountCents == null -> MbColors.Warning
                                parsed.type == "income" -> MbColors.Success
                                else -> MbColors.Danger
                            },
                        )
                    }

                    Spacer(Modifier.height(8.dp))
                    HorizontalDivider(color = MbColors.Border, thickness = 0.5.dp)
                    Spacer(Modifier.height(8.dp))

                    Text(
                        text = "${MoneyAndDates.formatIsoBr(parsed.date)} · ${parsed.categoryName ?: "Sem categoria"} · ${
                            matchedCard?.let {
                                if (parsed.paymentMethod == "pix_credit") "Pix no crédito · ${it.name}" else "Cartão ${it.name}"
                            } ?: parsed.paymentMethod.uppercase()
                        }",
                        fontSize = 12.sp,
                        color = MbColors.FgMuted,
                    )

                    if (matchedCard != null && parsed.type == "expense") {
                        val stmtYm = CreditCardEngine.computeStatementMonth(
                            parsed.date,
                            matchedCard.closingDay,
                            matchedCard.dueDay,
                        )
                        Spacer(Modifier.height(6.dp))
                        Text(
                            text = CreditCardEngine.formatStatementEntryLabel(
                                stmtYm,
                                matchedCard.closingDay,
                                matchedCard.dueDay,
                            ),
                            fontSize = 11.sp,
                            fontWeight = FontWeight.Medium,
                            color = MbColors.Accent,
                        )
                    }
                }
            }

            Row(
                modifier = Modifier.fillMaxWidth(),
                horizontalArrangement = Arrangement.spacedBy(10.dp),
            ) {
                OutlinedButton(
                    onClick = { parsed?.let(onAdjustInFullModal) },
                    enabled = parsed != null,
                    modifier = Modifier.weight(0.4f).height(48.dp),
                    shape = RoundedCornerShape(50),
                    border = BorderStroke(0.5.dp, MbColors.Border),
                ) {
                    Text("Ajustar", color = MbColors.Fg)
                }
                Button(
                    onClick = { parsed?.let(onSaveDirect) },
                    enabled = parsed?.amountCents != null,
                    modifier = Modifier.weight(0.6f).height(48.dp),
                    shape = RoundedCornerShape(50),
                    colors = ButtonDefaults.buttonColors(
                        containerColor = MbColors.Accent,
                        contentColor = MbColors.AccentFg,
                    ),
                ) {
                    Text("Salvar agora", fontWeight = FontWeight.Medium)
                }
            }
        }
    }
}

@OptIn(ExperimentalMaterial3Api::class, ExperimentalLayoutApi::class)
@Composable
fun TransactionFormBottomSheet(
    todayIso: String,
    presetDate: String? = null,
    editing: TransactionEntity? = null,
    quickPreset: ParsedQuickEntry? = null,
    categories: List<CategoryEntity>,
    creditCards: List<CreditCardEntity>,
    accounts: List<AccountEntity>,
    onDismiss: () -> Unit,
    onDelete: ((String) -> Unit)? = null,
    onSave: (
        existingId: String?,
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
        occurrences: Int,
        notes: String,
    ) -> Unit,
) {
    val sheetState = rememberModalBottomSheetState(skipPartiallyExpanded = true)

    var type by remember { mutableStateOf(editing?.type ?: quickPreset?.type ?: "expense") }
    var description by remember { mutableStateOf(editing?.description ?: quickPreset?.description ?: "") }
    var amountText by remember {
        mutableStateOf(
            when {
                editing != null -> MoneyAndDates.centsToInput(editing.amountCents)
                quickPreset?.amountCents != null -> MoneyAndDates.centsToInput(quickPreset.amountCents)
                else -> ""
            },
        )
    }
    var dateText by remember {
        mutableStateOf(editing?.date ?: quickPreset?.date ?: presetDate ?: todayIso)
    }
    var status by remember { mutableStateOf(editing?.status ?: quickPreset?.status ?: "pending") }
    var paymentMethod by remember {
        mutableStateOf(
            when {
                editing != null && !editing.creditCardId.isNullOrBlank() ->
                    if (CreditCardEngine.isPixCredit(editing.notes)) "pix_credit" else "credit"
                editing != null -> editing.paymentMethod
                quickPreset != null -> quickPreset.paymentMethod
                else -> "pix"
            },
        )
    }
    var selectedCategoryId by remember {
        mutableStateOf(editing?.categoryId ?: quickPreset?.categoryId)
    }
    var selectedCardId by remember {
        mutableStateOf(editing?.creditCardId ?: quickPreset?.creditCardId)
    }
    var selectedAccountId by remember {
        mutableStateOf(editing?.accountId ?: quickPreset?.accountId)
    }
    var isSubscription by remember {
        mutableStateOf(
            (editing != null && CreditCardEngine.isSubscription(editing.notes)) ||
                (quickPreset?.isSubscription == true),
        )
    }
    var isInstallment by remember { mutableStateOf(false) }
    var installmentsText by remember { mutableStateOf("2") }
    var billingDayText by remember {
        mutableStateOf(
            when {
                editing != null && CreditCardEngine.isSubscription(editing.notes) ->
                    editing.date.takeLast(2).toIntOrNull()?.toString() ?: "1"
                quickPreset?.subscriptionBillingDay != null -> quickPreset.subscriptionBillingDay.toString()
                else -> dateText.takeLast(2).toIntOrNull()?.toString() ?: "1"
            },
        )
    }
    var notes by remember {
        mutableStateOf(CreditCardEngine.stripMetaTags(editing?.notes))
    }

    val usesCard = type == "expense" && (paymentMethod == "credit" || paymentMethod == "pix_credit")
    val selectedCard = creditCards.firstOrNull { it.id == selectedCardId }
    val subCategory = categories.firstOrNull { MoneyAndDates.stripAccents(it.name).contains("assinatura") }

    ModalBottomSheet(
        onDismissRequest = onDismiss,
        sheetState = sheetState,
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
            Row(
                modifier = Modifier.fillMaxWidth(),
                horizontalArrangement = Arrangement.SpaceBetween,
                verticalAlignment = Alignment.CenterVertically,
            ) {
                Text(
                    text = if (editing != null) "Editar lançamento" else "Novo lançamento",
                    fontSize = 17.sp,
                    fontWeight = FontWeight.Medium,
                    color = MbColors.Fg,
                )
                IconButton(onClick = onDismiss) {
                    Icon(Icons.Rounded.Close, contentDescription = "Fechar", tint = MbColors.FgMuted)
                }
            }

            // Tipo: Saída / Entrada / Guardado
            Row(
                modifier = Modifier
                    .fillMaxWidth()
                    .clip(RoundedCornerShape(50))
                    .background(MbColors.Surface)
                    .padding(4.dp),
                horizontalArrangement = Arrangement.spacedBy(4.dp),
            ) {
                listOf("expense" to "Saída", "income" to "Entrada", "savings" to "Guardado").forEach { (id, label) ->
                    val active = type == id
                    val activeColor = when (id) {
                        "income" -> MbColors.Success
                        "savings" -> MbColors.Accent
                        else -> MbColors.Danger
                    }
                    Box(
                        modifier = Modifier
                            .weight(1f)
                            .clip(RoundedCornerShape(50))
                            .background(if (active) activeColor.copy(alpha = 0.18f) else Color.Transparent)
                            .clickable {
                                type = id
                                if (id != "expense" && (paymentMethod == "credit" || paymentMethod == "pix_credit")) {
                                    paymentMethod = "pix"
                                    selectedCardId = null
                                    isSubscription = false
                                }
                            }
                            .padding(vertical = 8.dp),
                        contentAlignment = Alignment.Center,
                    ) {
                        Text(
                            text = label,
                            color = if (active) activeColor else MbColors.FgMuted,
                            fontSize = 13.sp,
                            fontWeight = FontWeight.Medium,
                        )
                    }
                }
            }

            OutlinedTextField(
                value = amountText,
                onValueChange = { amountText = it },
                modifier = Modifier.fillMaxWidth(),
                label = { Text("Valor (R$)") },
                placeholder = { Text("0,00") },
                keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Decimal),
                singleLine = true,
                shape = RoundedCornerShape(16.dp),
                colors = mbTextFieldColors(),
            )

            OutlinedTextField(
                value = description,
                onValueChange = { description = it },
                modifier = Modifier.fillMaxWidth(),
                label = { Text("Descrição") },
                placeholder = { Text("Ex.: Mercado, Aluguel, Netflix") },
                singleLine = true,
                shape = RoundedCornerShape(16.dp),
                colors = mbTextFieldColors(),
            )

            OutlinedTextField(
                value = dateText,
                onValueChange = { dateText = it },
                modifier = Modifier.fillMaxWidth(),
                label = { Text("Data (AAAA-MM-DD)") },
                singleLine = true,
                shape = RoundedCornerShape(16.dp),
                colors = mbTextFieldColors(),
            )

            // Forma de pagamento
            Text("Forma de pagamento", fontSize = 12.sp, color = MbColors.FgMuted)
            FlowRow(
                horizontalArrangement = Arrangement.spacedBy(8.dp),
                verticalArrangement = Arrangement.spacedBy(6.dp),
            ) {
                val methods = buildList {
                    add("pix" to "Pix")
                    add("debit" to "Débito")
                    if (type == "expense" && creditCards.isNotEmpty()) {
                        add("credit" to "Cartão de crédito")
                        add("pix_credit" to "Pix no crédito")
                    }
                    add("cash" to "Dinheiro")
                    add("boleto" to "Boleto")
                }
                methods.forEach { (id, label) ->
                    FilterChip(
                        selected = paymentMethod == id,
                        onClick = {
                            paymentMethod = id
                            if (id == "credit" || id == "pix_credit") {
                                selectedAccountId = null
                                if (selectedCardId == null) selectedCardId = creditCards.firstOrNull { it.isActive }?.id
                            } else {
                                selectedCardId = null
                            }
                        },
                        label = { Text(label, fontSize = 12.sp) },
                        colors = FilterChipDefaults.filterChipColors(
                            selectedContainerColor = MbColors.ActiveSurface,
                            selectedLabelColor = MbColors.Accent,
                            containerColor = MbColors.Surface,
                            labelColor = MbColors.FgMuted,
                        ),
                    )
                }
            }

            if (usesCard) {
                Text("Em qual cartão?", fontSize = 12.sp, color = MbColors.FgMuted)
                creditCards.filter { it.isActive }.forEach { card ->
                    val selected = selectedCardId == card.id
                    Surface(
                        modifier = Modifier
                            .fillMaxWidth()
                            .clickable { selectedCardId = card.id },
                        shape = RoundedCornerShape(16.dp),
                        color = if (selected) MbColors.ActiveSurface else MbColors.Surface,
                        border = BorderStroke(
                            if (selected) 1.5.dp else 0.5.dp,
                            if (selected) MbColors.Accent else MbColors.Border,
                        ),
                    ) {
                        Row(
                            modifier = Modifier.padding(12.dp),
                            verticalAlignment = Alignment.CenterVertically,
                        ) {
                            Box(
                                modifier = Modifier
                                    .size(34.dp)
                                    .clip(RoundedCornerShape(10.dp))
                                    .background(parseHexColor(card.color, MbColors.Purple)),
                                contentAlignment = Alignment.Center,
                            ) {
                                Icon(Icons.Rounded.CreditCard, contentDescription = null, tint = Color.White, modifier = Modifier.size(18.dp))
                            }
                            Spacer(Modifier.width(10.dp))
                            Column(modifier = Modifier.weight(1f)) {
                                Text(card.name, fontSize = 14.sp, fontWeight = FontWeight.Medium, color = MbColors.Fg)
                                Text("Fecha dia ${card.closingDay} · vence dia ${card.dueDay}", fontSize = 12.sp, color = MbColors.FgMuted)
                            }
                            if (selected) {
                                Icon(Icons.Rounded.Check, contentDescription = null, tint = MbColors.Accent)
                            }
                        }
                    }
                }

                if (selectedCard != null && Regex("^\\d{4}-\\d{2}-\\d{2}$").matches(dateText)) {
                    val stmtYm = CreditCardEngine.computeStatementMonth(dateText, selectedCard.closingDay, selectedCard.dueDay)
                    Text(
                        text = "${CreditCardEngine.formatStatementEntryLabel(stmtYm, selectedCard.closingDay, selectedCard.dueDay)} (${selectedCard.name}) · Status: No cartão",
                        fontSize = 12.sp,
                        color = MbColors.Accent,
                    )
                }
            } else {
                // Status (fora do cartão)
                Row(
                    modifier = Modifier.fillMaxWidth(),
                    horizontalArrangement = Arrangement.spacedBy(8.dp),
                ) {
                    listOf("pending" to "Pendente", "paid" to "Pago").forEach { (st, lbl) ->
                        FilterChip(
                            selected = status == st,
                            onClick = { status = st },
                            label = { Text(lbl, fontSize = 12.sp) },
                            colors = FilterChipDefaults.filterChipColors(
                                selectedContainerColor = MbColors.ActiveSurface,
                                selectedLabelColor = MbColors.Accent,
                                containerColor = MbColors.Surface,
                                labelColor = MbColors.FgMuted,
                            ),
                        )
                    }
                }

                if (accounts.any { it.isActive }) {
                    Text("Conta", fontSize = 12.sp, color = MbColors.FgMuted)
                    FlowRow(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                        FilterChip(
                            selected = selectedAccountId == null,
                            onClick = { selectedAccountId = null },
                            label = { Text("Sem conta", fontSize = 12.sp) },
                            colors = FilterChipDefaults.filterChipColors(
                                selectedContainerColor = MbColors.ActiveSurface,
                                selectedLabelColor = MbColors.Accent,
                                containerColor = MbColors.Surface,
                                labelColor = MbColors.FgMuted,
                            ),
                        )
                        accounts.filter { it.isActive }.forEach { acc ->
                            FilterChip(
                                selected = selectedAccountId == acc.id,
                                onClick = { selectedAccountId = acc.id },
                                label = { Text(acc.name, fontSize = 12.sp) },
                                colors = FilterChipDefaults.filterChipColors(
                                    selectedContainerColor = MbColors.ActiveSurface,
                                    selectedLabelColor = MbColors.Accent,
                                    containerColor = MbColors.Surface,
                                    labelColor = MbColors.FgMuted,
                                ),
                            )
                        }
                    }
                }
            }

            // Parcelamento em Nx ou Assinatura mensal
            if (type == "expense") {
                if (editing == null) {
                    val mode = when {
                        isSubscription -> "sub"
                        isInstallment -> "inst"
                        else -> "single"
                    }
                    MbSegmentedControl(
                        options = listOf("single" to "À vista", "inst" to "Parcelado Nx", "sub" to "Assinatura"),
                        selected = mode,
                        onSelect = { next ->
                            isInstallment = next == "inst"
                            isSubscription = next == "sub"
                            if (next == "sub" && selectedCategoryId == null && subCategory != null) {
                                selectedCategoryId = subCategory.id
                            }
                        },
                    )
                    if (isInstallment) {
                        val n = installmentsText.toIntOrNull()?.coerceIn(2, 420) ?: 2
                        val totalCents = MoneyAndDates.parseBrlToCents(amountText)
                        MbCard(containerColor = MbColors.Surface, contentPadding = 12.dp) {
                            OutlinedTextField(
                                value = installmentsText,
                                onValueChange = { installmentsText = it.filter { c -> c.isDigit() }.take(3) },
                                modifier = Modifier.fillMaxWidth(),
                                label = { Text("Número de parcelas (2 a 420)") },
                                keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Number),
                                singleLine = true,
                                shape = RoundedCornerShape(14.dp),
                                colors = mbTextFieldColors(),
                            )
                            if (totalCents > 0L) {
                                Spacer(Modifier.height(6.dp))
                                Text(
                                    text = "Serão criadas ${n}x parcelas de ${MoneyAndDates.formatBrl(totalCents)} (total ${MoneyAndDates.formatBrl(totalCents * n)})",
                                    fontSize = 12.sp,
                                    color = MbColors.AccentBright,
                                )
                            }
                        }
                    }
                    if (isSubscription) {
                        MbCard(containerColor = MbColors.Surface, contentPadding = 12.dp) {
                            Text(
                                "Usa a categoria Assinaturas e renova sempre na data fixa.",
                                fontSize = 11.sp,
                                color = MbColors.FgMuted,
                            )
                            Spacer(Modifier.height(8.dp))
                            OutlinedTextField(
                                value = billingDayText,
                                onValueChange = { billingDayText = it.filter { c -> c.isDigit() }.take(2) },
                                modifier = Modifier.fillMaxWidth(),
                                label = { Text("Dia de renovação (1 a 31)") },
                                keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Number),
                                singleLine = true,
                                shape = RoundedCornerShape(14.dp),
                                colors = mbTextFieldColors(),
                            )
                        }
                    }
                } else {
                    MbCard(containerColor = MbColors.Surface, contentPadding = 12.dp) {
                        Row(
                            modifier = Modifier.fillMaxWidth(),
                            horizontalArrangement = Arrangement.SpaceBetween,
                            verticalAlignment = Alignment.CenterVertically,
                        ) {
                            Row(verticalAlignment = Alignment.CenterVertically) {
                                Icon(Icons.Rounded.Repeat, contentDescription = null, tint = MbColors.Accent, modifier = Modifier.size(16.dp))
                                Spacer(Modifier.width(6.dp))
                                Text("Assinatura mensal", fontSize = 14.sp, fontWeight = FontWeight.Medium, color = MbColors.Fg)
                            }
                            Switch(
                                checked = isSubscription,
                                onCheckedChange = { isSubscription = it },
                                colors = SwitchDefaults.colors(
                                    checkedThumbColor = MbColors.AccentFg,
                                    checkedTrackColor = MbColors.Accent,
                                ),
                            )
                        }
                    }
                }
            }

            // Categoria
            if (categories.isNotEmpty()) {
                Text("Categoria", fontSize = 12.sp, color = MbColors.FgMuted)
                FlowRow(
                    horizontalArrangement = Arrangement.spacedBy(8.dp),
                    verticalArrangement = Arrangement.spacedBy(6.dp),
                ) {
                    categories.forEach { cat ->
                        FilterChip(
                            selected = selectedCategoryId == cat.id,
                            onClick = { selectedCategoryId = if (selectedCategoryId == cat.id) null else cat.id },
                            label = { Text(cat.name, fontSize = 12.sp) },
                            leadingIcon = {
                                Box(
                                    modifier = Modifier
                                        .size(8.dp)
                                        .clip(CircleShape)
                                        .background(parseHexColor(cat.color)),
                                )
                            },
                            colors = FilterChipDefaults.filterChipColors(
                                selectedContainerColor = MbColors.ActiveSurface,
                                selectedLabelColor = MbColors.Accent,
                                containerColor = MbColors.Surface,
                                labelColor = MbColors.FgMuted,
                            ),
                        )
                    }
                }
            }

            OutlinedTextField(
                value = notes,
                onValueChange = { notes = it },
                modifier = Modifier.fillMaxWidth(),
                label = { Text("Observação (opcional)") },
                singleLine = true,
                shape = RoundedCornerShape(16.dp),
                colors = mbTextFieldColors(),
            )

            Row(
                modifier = Modifier.fillMaxWidth(),
                horizontalArrangement = Arrangement.spacedBy(10.dp),
            ) {
                if (editing != null && onDelete != null) {
                    OutlinedButton(
                        onClick = {
                            onDelete(editing.id)
                            onDismiss()
                        },
                        modifier = Modifier.height(48.dp),
                        shape = RoundedCornerShape(50),
                        border = BorderStroke(0.5.dp, MbColors.Danger.copy(alpha = 0.5f)),
                    ) {
                        Text("Excluir", color = MbColors.Danger)
                    }
                }
                Button(
                    onClick = {
                        val cents = MoneyAndDates.parseBrlToCents(amountText)
                        val validDate = if (Regex("^\\d{4}-\\d{2}-\\d{2}$").matches(dateText.trim())) {
                            dateText.trim()
                        } else {
                            todayIso
                        }
                        if (description.isNotBlank() && cents > 0L && (!usesCard || selectedCardId != null)) {
                            onSave(
                                editing?.id,
                                type,
                                description.trim(),
                                cents,
                                validDate,
                                if (usesCard) "pending" else status,
                                paymentMethod,
                                selectedCategoryId,
                                if (usesCard) null else selectedAccountId,
                                if (usesCard) selectedCardId else null,
                                isSubscription,
                                billingDayText.toIntOrNull()?.coerceIn(1, 31),
                                when {
                                    editing != null -> 1
                                    isSubscription -> 12
                                    isInstallment -> (installmentsText.toIntOrNull() ?: 2).coerceIn(2, 420)
                                    else -> 1
                                },
                                notes.trim(),
                            )
                            onDismiss()
                        }
                    },
                    enabled = description.isNotBlank() &&
                        MoneyAndDates.parseBrlToCents(amountText) > 0L &&
                        (!usesCard || selectedCardId != null),
                    modifier = Modifier.weight(1f).height(48.dp),
                    shape = RoundedCornerShape(50),
                    colors = ButtonDefaults.buttonColors(
                        containerColor = MbColors.Accent,
                        contentColor = MbColors.AccentFg,
                    ),
                ) {
                    Text(
                        if (editing != null) "Salvar alterações" else "Salvar lançamento",
                        fontWeight = FontWeight.Medium,
                    )
                }
            }
        }
    }
}
