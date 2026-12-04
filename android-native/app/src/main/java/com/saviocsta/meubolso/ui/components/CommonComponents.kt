package com.saviocsta.meubolso.ui.components

import android.graphics.BitmapFactory
import android.util.Base64
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.PickVisualMediaRequest
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.animation.AnimatedVisibility
import androidx.compose.animation.expandVertically
import androidx.compose.animation.fadeIn
import androidx.compose.animation.fadeOut
import androidx.compose.animation.shrinkVertically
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
import androidx.compose.foundation.layout.imePadding
import androidx.compose.foundation.layout.navigationBarsPadding
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.BasicTextField
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.rounded.AutoFixHigh
import androidx.compose.material.icons.rounded.Check
import androidx.compose.material.icons.rounded.Close
import androidx.compose.material.icons.rounded.CreditCard
import androidx.compose.material.icons.rounded.PhotoCamera
import androidx.compose.material.icons.rounded.Repeat
import androidx.compose.ui.graphics.SolidColor
import androidx.compose.ui.hapticfeedback.HapticFeedbackType
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.platform.LocalHapticFeedback
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.text.style.TextOverflow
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
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import kotlinx.coroutines.launch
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
import com.saviocsta.meubolso.domain.finance.FORM_PAYMENT_METHODS
import com.saviocsta.meubolso.domain.finance.MoneyAndDates
import com.saviocsta.meubolso.domain.finance.ParsedQuickEntry
import com.saviocsta.meubolso.domain.finance.QuickEntryParser
import com.saviocsta.meubolso.domain.finance.validateTransactionForm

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
    hideValues: Boolean = false,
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
    val haptic = LocalHapticFeedback.current
    val scrollState = rememberScrollState()
    val coroutineScope = rememberCoroutineScope()

    var type by remember { mutableStateOf(editing?.type ?: quickPreset?.type ?: "expense") }
    var amountText by remember {
        mutableStateOf(
            when {
                editing != null -> MoneyAndDates.centsToInput(editing.amountCents)
                quickPreset?.amountCents != null -> MoneyAndDates.centsToInput(quickPreset.amountCents)
                else -> ""
            },
        )
    }
    var description by remember { mutableStateOf(editing?.description ?: quickPreset?.description ?: "") }
    val initialIso = editing?.date ?: quickPreset?.date ?: presetDate ?: todayIso
    var dateBr by remember { mutableStateOf(MoneyAndDates.formatIsoBr(initialIso)) }
    var status by remember { mutableStateOf(editing?.status ?: quickPreset?.status ?: "pending") }
    var paymentMethod by remember {
        mutableStateOf(
            when {
                editing != null && !editing.creditCardId.isNullOrBlank() -> "credit"
                editing != null -> if (editing.paymentMethod == "pix_credit") "credit" else editing.paymentMethod
                quickPreset != null -> if (quickPreset.paymentMethod == "pix_credit") "credit" else quickPreset.paymentMethod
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
                else -> initialIso.takeLast(2).toIntOrNull()?.toString() ?: "1"
            },
        )
    }
    var notes by remember {
        mutableStateOf(CreditCardEngine.stripMetaTags(editing?.notes))
    }

    // Erros inline (exibidos ao tocar Salvar sem preencher algo obrigatório)
    var amountError by remember { mutableStateOf<String?>(null) }
    var descriptionError by remember { mutableStateOf<String?>(null) }
    var dateError by remember { mutableStateOf<String?>(null) }
    var cardError by remember { mutableStateOf<String?>(null) }
    var installmentError by remember { mutableStateOf<String?>(null) }
    var billingDayError by remember { mutableStateOf<String?>(null) }

    val usesCard = type == "expense" && paymentMethod == "credit"
    val selectedCard = creditCards.firstOrNull { it.id == selectedCardId }
    val subCategory = categories.firstOrNull { MoneyAndDates.stripAccents(it.name).contains("assinatura") }
    val activeCards = remember(creditCards) { creditCards.filter { it.isActive } }
    val activeAccounts = remember(accounts) { accounts.filter { it.isActive } }

    ModalBottomSheet(
        onDismissRequest = onDismiss,
        sheetState = sheetState,
        containerColor = MbColors.Background,
        contentColor = MbColors.Fg,
    ) {
        Column(
            modifier = Modifier
                .fillMaxWidth()
                .imePadding()
                .navigationBarsPadding()
                .padding(horizontal = 20.dp)
                .padding(bottom = 24.dp)
                .verticalScroll(scrollState),
            verticalArrangement = Arrangement.spacedBy(14.dp),
        ) {
            // Cabeçalho + Tipo
            Row(
                modifier = Modifier.fillMaxWidth(),
                horizontalArrangement = Arrangement.SpaceBetween,
                verticalAlignment = Alignment.CenterVertically,
            ) {
                Text(
                    text = if (editing != null) "Editar lançamento" else "Novo lançamento",
                    fontSize = 18.sp,
                    fontWeight = FontWeight.Bold,
                    color = MbColors.Fg,
                )
                IconButton(onClick = onDismiss) {
                    Icon(Icons.Rounded.Close, contentDescription = "Fechar", tint = MbColors.FgMuted)
                }
            }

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
                                if (id != "expense") {
                                    if (paymentMethod == "credit") paymentMethod = "pix"
                                    selectedCardId = null
                                    isSubscription = false
                                    isInstallment = false
                                }
                            }
                            .padding(vertical = 9.dp),
                        contentAlignment = Alignment.Center,
                    ) {
                        Text(
                            text = label,
                            color = if (active) activeColor else MbColors.FgMuted,
                            fontSize = 13.sp,
                            fontWeight = if (active) FontWeight.SemiBold else FontWeight.Medium,
                        )
                    }
                }
            }

            // 1. QUANTO (Valor em destaque no topo com R$ fixo e teclado numérico)
            Column(verticalArrangement = Arrangement.spacedBy(6.dp)) {
                FormSectionHeader("Quanto")
                Surface(
                    shape = RoundedCornerShape(20.dp),
                    color = MbColors.Surface,
                    border = BorderStroke(
                        width = if (amountError != null) 1.5.dp else 1.dp,
                        color = if (amountError != null) MbColors.Danger else MbColors.AccentBorder,
                    ),
                ) {
                    Row(
                        modifier = Modifier
                            .fillMaxWidth()
                            .padding(horizontal = 16.dp, vertical = 14.dp),
                        verticalAlignment = Alignment.CenterVertically,
                    ) {
                        Text(
                            text = "R$",
                            fontSize = 22.sp,
                            fontWeight = FontWeight.Bold,
                            color = MbColors.AccentBright,
                        )
                        Spacer(Modifier.width(10.dp))
                        Box(modifier = Modifier.weight(1f), contentAlignment = Alignment.CenterStart) {
                            if (amountText.isEmpty()) {
                                Text(
                                    text = "0,00",
                                    fontSize = 30.sp,
                                    fontWeight = FontWeight.Bold,
                                    color = MbColors.FgMuted.copy(alpha = 0.55f),
                                )
                            }
                            BasicTextField(
                                value = amountText,
                                onValueChange = {
                                    amountText = it
                                    if (amountError != null) amountError = null
                                },
                                singleLine = true,
                                keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Decimal),
                                textStyle = TextStyle(
                                    color = MbColors.Fg,
                                    fontSize = 30.sp,
                                    fontWeight = FontWeight.Bold,
                                    fontFeatureSettings = "tnum",
                                ),
                                cursorBrush = SolidColor(MbColors.Accent),
                                modifier = Modifier.fillMaxWidth(),
                            )
                        }
                    }
                }
                if (amountError != null) {
                    Text(amountError!!, fontSize = 12.sp, color = MbColors.Danger)
                }

                OutlinedTextField(
                    value = description,
                    onValueChange = {
                        description = it
                        if (descriptionError != null) descriptionError = null
                    },
                    modifier = Modifier.fillMaxWidth(),
                    label = { Text("Descrição") },
                    placeholder = { Text("Ex.: Mercado, Aluguel, Netflix") },
                    isError = descriptionError != null,
                    supportingText = descriptionError?.let { err -> { Text(err, color = MbColors.Danger) } },
                    singleLine = true,
                    shape = RoundedCornerShape(16.dp),
                    colors = mbTextFieldColors(),
                )
            }

            // 2. QUANDO (dd/mm/aaaa + Hoje / Ontem + Pendente / Pago ao lado da data)
            Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                val todayBr = remember(todayIso) { MoneyAndDates.formatIsoBr(todayIso) }
                val yesterdayBr = remember(todayIso) { MoneyAndDates.formatIsoBr(MoneyAndDates.addDaysIso(todayIso, -1)) }

                Row(
                    modifier = Modifier.fillMaxWidth(),
                    horizontalArrangement = Arrangement.SpaceBetween,
                    verticalAlignment = Alignment.CenterVertically,
                ) {
                    FormSectionHeader("Quando")
                    Row(horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                        ShortcutDateChip(
                            label = "Hoje",
                            selected = dateBr == todayBr,
                            onClick = {
                                dateBr = todayBr
                                dateError = null
                            },
                        )
                        ShortcutDateChip(
                            label = "Ontem",
                            selected = dateBr == yesterdayBr,
                            onClick = {
                                dateBr = yesterdayBr
                                dateError = null
                            },
                        )
                    }
                }

                Row(
                    modifier = Modifier.fillMaxWidth(),
                    horizontalArrangement = Arrangement.spacedBy(8.dp),
                    verticalAlignment = Alignment.Top,
                ) {
                    OutlinedTextField(
                        value = dateBr,
                        onValueChange = {
                            dateBr = MoneyAndDates.formatBrDateInput(it)
                            if (dateError != null) dateError = null
                        },
                        modifier = Modifier.weight(1f),
                        label = { Text("Data") },
                        placeholder = { Text("dd/mm/aaaa") },
                        isError = dateError != null,
                        keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Number),
                        singleLine = true,
                        shape = RoundedCornerShape(16.dp),
                        colors = mbTextFieldColors(),
                    )

                    if (usesCard) {
                        Surface(
                            modifier = Modifier.padding(top = 6.dp).height(50.dp),
                            shape = RoundedCornerShape(14.dp),
                            color = MbColors.ActiveSurface,
                            border = BorderStroke(0.8.dp, MbColors.AccentBorder),
                        ) {
                            Box(
                                modifier = Modifier.padding(horizontal = 12.dp),
                                contentAlignment = Alignment.Center,
                            ) {
                                Text("No cartão", fontSize = 12.sp, fontWeight = FontWeight.SemiBold, color = MbColors.AccentBright)
                            }
                        }
                    } else {
                        Surface(
                            modifier = Modifier.padding(top = 6.dp).height(50.dp),
                            shape = RoundedCornerShape(16.dp),
                            color = MbColors.Surface,
                            border = BorderStroke(0.6.dp, MbColors.Border),
                        ) {
                            Row(
                                modifier = Modifier.padding(3.dp),
                                verticalAlignment = Alignment.CenterVertically,
                            ) {
                                listOf("pending" to "Pendente", "paid" to "Pago").forEach { (st, lbl) ->
                                    val active = status == st
                                    Box(
                                        modifier = Modifier
                                            .clip(RoundedCornerShape(12.dp))
                                            .background(if (active) MbColors.ActiveSurface else Color.Transparent)
                                            .clickable { status = st }
                                            .padding(horizontal = 10.dp, vertical = 10.dp),
                                        contentAlignment = Alignment.Center,
                                    ) {
                                        Text(
                                            text = lbl,
                                            fontSize = 12.sp,
                                            fontWeight = if (active) FontWeight.SemiBold else FontWeight.Medium,
                                            color = if (active) MbColors.AccentBright else MbColors.FgMuted,
                                        )
                                    }
                                }
                            }
                        }
                    }
                }
                if (dateError != null) {
                    Text(dateError!!, fontSize = 12.sp, color = MbColors.Danger)
                }

                // Modo: À vista / Parcelado / Assinatura (apenas Saída)
                if (type == "expense") {
                    if (editing == null) {
                        val mode = when {
                            isSubscription -> "sub"
                            isInstallment -> "inst"
                            else -> "single"
                        }
                        MbSegmentedControl(
                            options = listOf("single" to "À vista", "inst" to "Parcelado", "sub" to "Assinatura"),
                            selected = mode,
                            onSelect = { next ->
                                isInstallment = next == "inst"
                                isSubscription = next == "sub"
                                installmentError = null
                                billingDayError = null
                                if (next == "sub") {
                                    val parsedDay = MoneyAndDates.parseBrDateToIso(dateBr)?.takeLast(2)?.toIntOrNull()
                                    if (parsedDay != null) billingDayText = parsedDay.toString()
                                    if (selectedCategoryId == null && subCategory != null) {
                                        selectedCategoryId = subCategory.id
                                    }
                                }
                            },
                        )

                        AnimatedVisibility(
                            visible = isInstallment,
                            enter = expandVertically() + fadeIn(),
                            exit = shrinkVertically() + fadeOut(),
                        ) {
                            val n = installmentsText.toIntOrNull()?.coerceIn(2, 420) ?: 2
                            val totalCents = MoneyAndDates.parseBrlToCents(amountText)
                            MbCard(containerColor = MbColors.Surface, contentPadding = 12.dp) {
                                OutlinedTextField(
                                    value = installmentsText,
                                    onValueChange = {
                                        installmentsText = it.filter { c -> c.isDigit() }.take(3)
                                        installmentError = null
                                    },
                                    modifier = Modifier.fillMaxWidth(),
                                    label = { Text("Número de parcelas (2 a 420)") },
                                    isError = installmentError != null,
                                    supportingText = installmentError?.let { err -> { Text(err, color = MbColors.Danger) } },
                                    keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Number),
                                    singleLine = true,
                                    shape = RoundedCornerShape(14.dp),
                                    colors = mbTextFieldColors(),
                                )
                                if (totalCents > 0L) {
                                    Spacer(Modifier.height(6.dp))
                                    Text(
                                        text = "Serão criadas ${n}x parcelas de ${MoneyAndDates.formatBrl(totalCents, hideValues)} (total ${MoneyAndDates.formatBrl(totalCents * n, hideValues)})",
                                        fontSize = 12.sp,
                                        color = MbColors.AccentBright,
                                    )
                                }
                            }
                        }

                        AnimatedVisibility(
                            visible = isSubscription,
                            enter = expandVertically() + fadeIn(),
                            exit = shrinkVertically() + fadeOut(),
                        ) {
                            MbCard(containerColor = MbColors.Surface, contentPadding = 12.dp) {
                                Text(
                                    "Assinatura mensal · renova sempre na data fixa.",
                                    fontSize = 11.sp,
                                    color = MbColors.FgMuted,
                                )
                                Spacer(Modifier.height(8.dp))
                                OutlinedTextField(
                                    value = billingDayText,
                                    onValueChange = {
                                        billingDayText = it.filter { c -> c.isDigit() }.take(2)
                                        billingDayError = null
                                    },
                                    modifier = Modifier.fillMaxWidth(),
                                    label = { Text("Dia da cobrança (1 a 31)") },
                                    isError = billingDayError != null,
                                    supportingText = billingDayError?.let { err -> { Text(err, color = MbColors.Danger) } },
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
            }

            // 3. COMO PAGOU (sem "Pix no crédito")
            Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                FormSectionHeader("Como pagou")
                val visibleMethods = FORM_PAYMENT_METHODS.filter { (id, _) ->
                    id != "credit" || (type == "expense" && activeCards.isNotEmpty())
                }
                FlowRow(
                    horizontalArrangement = Arrangement.spacedBy(8.dp),
                    verticalArrangement = Arrangement.spacedBy(6.dp),
                ) {
                    visibleMethods.forEach { (id, label) ->
                        FilterChip(
                            selected = paymentMethod == id,
                            onClick = {
                                paymentMethod = id
                                cardError = null
                                if (id == "credit") {
                                    selectedAccountId = null
                                    if (selectedCardId == null) selectedCardId = activeCards.firstOrNull()?.id
                                } else {
                                    selectedCardId = null
                                }
                            },
                            label = { Text(label, fontSize = 12.sp) },
                            colors = FilterChipDefaults.filterChipColors(
                                selectedContainerColor = MbColors.ActiveSurface,
                                selectedLabelColor = MbColors.AccentBright,
                                containerColor = MbColors.Surface,
                                labelColor = MbColors.FgMuted,
                            ),
                        )
                    }
                }
            }

            // 4. ONDE (Cartão de crédito oculta Conta; fora do cartão mostra apenas Conta)
            Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                FormSectionHeader(if (usesCard) "Onde · Cartão de crédito" else "Onde · Conta")
                if (usesCard) {
                    activeCards.forEach { card ->
                        val selected = selectedCardId == card.id
                        Surface(
                            onClick = {
                                selectedCardId = card.id
                                cardError = null
                            },
                            modifier = Modifier.fillMaxWidth(),
                            shape = RoundedCornerShape(16.dp),
                            color = if (selected) MbColors.ActiveSurface else MbColors.Surface,
                            border = BorderStroke(
                                if (selected) 1.5.dp else 0.6.dp,
                                if (selected) MbColors.Accent else if (cardError != null) MbColors.Danger else MbColors.Border,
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
                                    Text(card.name, fontSize = 14.sp, fontWeight = FontWeight.SemiBold, color = MbColors.Fg)
                                    Text("Fecha dia ${card.closingDay} · vence dia ${card.dueDay}", fontSize = 12.sp, color = MbColors.FgMuted)
                                }
                                if (selected) {
                                    Icon(Icons.Rounded.Check, contentDescription = null, tint = MbColors.AccentBright)
                                }
                            }
                        }
                    }
                    if (cardError != null) {
                        Text(cardError!!, fontSize = 12.sp, color = MbColors.Danger)
                    }
                    val isoPreview = MoneyAndDates.parseBrDateToIso(dateBr)
                    if (selectedCard != null && isoPreview != null) {
                        val stmtYm = CreditCardEngine.computeStatementMonth(isoPreview, selectedCard.closingDay, selectedCard.dueDay)
                        Text(
                            text = "${CreditCardEngine.formatStatementEntryLabel(stmtYm, selectedCard.closingDay, selectedCard.dueDay)} (${selectedCard.name})",
                            fontSize = 12.sp,
                            fontWeight = FontWeight.Medium,
                            color = MbColors.AccentBright,
                        )
                    }
                } else {
                    FlowRow(
                        horizontalArrangement = Arrangement.spacedBy(8.dp),
                        verticalArrangement = Arrangement.spacedBy(6.dp),
                    ) {
                        FilterChip(
                            selected = selectedAccountId == null,
                            onClick = { selectedAccountId = null },
                            label = { Text("Sem conta", fontSize = 12.sp) },
                            colors = FilterChipDefaults.filterChipColors(
                                selectedContainerColor = MbColors.ActiveSurface,
                                selectedLabelColor = MbColors.AccentBright,
                                containerColor = MbColors.Surface,
                                labelColor = MbColors.FgMuted,
                            ),
                        )
                        activeAccounts.forEach { acc ->
                            FilterChip(
                                selected = selectedAccountId == acc.id,
                                onClick = { selectedAccountId = acc.id },
                                label = { Text(acc.name, fontSize = 12.sp) },
                                colors = FilterChipDefaults.filterChipColors(
                                    selectedContainerColor = MbColors.ActiveSurface,
                                    selectedLabelColor = MbColors.AccentBright,
                                    containerColor = MbColors.Surface,
                                    labelColor = MbColors.FgMuted,
                                ),
                            )
                        }
                    }
                }
            }

            // 5. CATEGORIA (Grade fixa de 3 colunas, exatamente com o mesmo tamanho)
            if (categories.isNotEmpty()) {
                Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                    FormSectionHeader("Categoria")
                    Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                        categories.chunked(3).forEach { rowCats ->
                            Row(
                                modifier = Modifier.fillMaxWidth(),
                                horizontalArrangement = Arrangement.spacedBy(8.dp),
                            ) {
                                rowCats.forEach { cat ->
                                    val selected = selectedCategoryId == cat.id
                                    val catColor = parseHexColor(cat.color)
                                    Surface(
                                        onClick = {
                                            selectedCategoryId = if (selected) null else cat.id
                                        },
                                        modifier = Modifier
                                            .weight(1f)
                                            .height(48.dp),
                                        shape = RoundedCornerShape(14.dp),
                                        color = if (selected) MbColors.ActiveSurface else MbColors.Surface,
                                        border = BorderStroke(
                                            width = if (selected) 1.4.dp else 0.6.dp,
                                            color = if (selected) MbColors.Accent else MbColors.Border,
                                        ),
                                    ) {
                                        Row(
                                            modifier = Modifier
                                                .fillMaxWidth()
                                                .padding(horizontal = 8.dp),
                                            verticalAlignment = Alignment.CenterVertically,
                                            horizontalArrangement = Arrangement.Center,
                                        ) {
                                            Box(
                                                modifier = Modifier
                                                    .size(8.dp)
                                                    .clip(CircleShape)
                                                    .background(catColor),
                                            )
                                            Spacer(Modifier.width(6.dp))
                                            Text(
                                                text = cat.name,
                                                fontSize = 12.sp,
                                                fontWeight = if (selected) FontWeight.SemiBold else FontWeight.Medium,
                                                color = if (selected) MbColors.AccentBright else MbColors.Fg,
                                                maxLines = 1,
                                                overflow = TextOverflow.Ellipsis,
                                                textAlign = TextAlign.Center,
                                            )
                                        }
                                    }
                                }
                                repeat(3 - rowCats.size) {
                                    Spacer(modifier = Modifier.weight(1f).height(48.dp))
                                }
                            }
                        }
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

            // Botão Salvar SEMPRE ativo; ao tocar sem preencher, destaca erros nos campos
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
                        modifier = Modifier.height(50.dp),
                        shape = RoundedCornerShape(50),
                        border = BorderStroke(0.6.dp, MbColors.Danger.copy(alpha = 0.5f)),
                    ) {
                        Text("Excluir", color = MbColors.Danger, fontWeight = FontWeight.SemiBold)
                    }
                }
                Button(
                    onClick = {
                        val validation = validateTransactionForm(
                            amountText = amountText,
                            description = description,
                            dateBr = dateBr,
                            usesCard = usesCard,
                            selectedCardId = selectedCardId,
                            isInstallment = editing == null && type == "expense" && isInstallment,
                            installmentsText = installmentsText,
                            isSubscription = type == "expense" && isSubscription,
                            billingDayText = billingDayText,
                        )
                        amountError = validation.amountError
                        descriptionError = validation.descriptionError
                        dateError = validation.dateError
                        cardError = validation.cardError
                        installmentError = validation.installmentError
                        billingDayError = validation.billingDayError

                        if (!validation.isValid) {
                            haptic.performHapticFeedback(HapticFeedbackType.LongPress)
                            if (
                                validation.amountError != null ||
                                validation.descriptionError != null ||
                                validation.dateError != null
                            ) {
                                coroutineScope.launch { scrollState.animateScrollTo(0) }
                            }
                            return@Button
                        }

                        onSave(
                            editing?.id,
                            type,
                            description.trim(),
                            validation.parsedAmountCents,
                            validation.parsedDateIso!!,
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
                    },
                    modifier = Modifier.weight(1f).height(50.dp).bounceClick(0.97f),
                    shape = RoundedCornerShape(50),
                    colors = ButtonDefaults.buttonColors(
                        containerColor = MbColors.Accent,
                        contentColor = MbColors.AccentFg,
                    ),
                ) {
                    Text(
                        text = if (editing != null) "Salvar alterações" else "Salvar lançamento",
                        fontWeight = FontWeight.Bold,
                        fontSize = 14.sp,
                    )
                }
            }
        }
    }
}

@Composable
private fun FormSectionHeader(title: String) {
    Text(
        text = title.uppercase(),
        fontSize = 11.sp,
        fontWeight = FontWeight.SemiBold,
        letterSpacing = 0.8.sp,
        color = MbColors.FgMuted,
    )
}

@Composable
private fun ShortcutDateChip(
    label: String,
    selected: Boolean,
    onClick: () -> Unit,
) {
    Surface(
        onClick = onClick,
        shape = RoundedCornerShape(50),
        color = if (selected) MbColors.ActiveSurface else MbColors.Surface,
        border = BorderStroke(
            width = 0.6.dp,
            color = if (selected) MbColors.Accent else MbColors.Border,
        ),
    ) {
        Text(
            text = label,
            fontSize = 11.sp,
            fontWeight = FontWeight.SemiBold,
            color = if (selected) MbColors.AccentBright else MbColors.FgMuted,
            modifier = Modifier.padding(horizontal = 10.dp, vertical = 4.dp),
        )
    }
}
