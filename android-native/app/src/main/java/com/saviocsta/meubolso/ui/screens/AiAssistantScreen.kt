package com.saviocsta.meubolso.ui.screens

import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ExperimentalLayoutApi
import androidx.compose.foundation.layout.FlowRow
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.imePadding
import androidx.compose.foundation.layout.navigationBarsPadding
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.lazy.rememberLazyListState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.rounded.AutoAwesome
import androidx.compose.material.icons.rounded.Send
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.FilterChip
import androidx.compose.material3.FilterChipDefaults
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.saviocsta.meubolso.core.theme.MbColors
import com.saviocsta.meubolso.ui.AiChatMessage
import com.saviocsta.meubolso.ui.components.mbTextFieldColors

@OptIn(ExperimentalLayoutApi::class)
@Composable
fun AiAssistantScreen(
    messages: List<AiChatMessage>,
    loading: Boolean,
    onSendMessage: (String) -> Unit,
) {
    var draft by remember { mutableStateOf("") }
    val listState = rememberLazyListState()

    val quickSuggestions = listOf(
        "Qual é meu saldo atual?",
        "Resumo das minhas faturas",
        "Onde estou gastando mais?",
        "Como estão os próximos 6 meses?",
    )

    LaunchedEffect(messages.size, loading) {
        if (messages.isNotEmpty()) {
            listState.animateScrollToItem(messages.lastIndex)
        }
    }

    Column(
        modifier = Modifier
            .fillMaxSize()
            .background(MbColors.Background)
            .imePadding()
            .navigationBarsPadding(),
    ) {
        LazyColumn(
            state = listState,
            modifier = Modifier.weight(1f).fillMaxWidth(),
            contentPadding = PaddingValues(horizontal = 16.dp, vertical = 12.dp),
            verticalArrangement = Arrangement.spacedBy(10.dp),
        ) {
            if (messages.size <= 1) {
                item {
                    FlowRow(
                        horizontalArrangement = Arrangement.spacedBy(8.dp),
                        verticalArrangement = Arrangement.spacedBy(6.dp),
                    ) {
                        quickSuggestions.forEach { suggestion ->
                            FilterChip(
                                selected = false,
                                onClick = { onSendMessage(suggestion) },
                                label = { Text(suggestion, fontSize = 12.sp) },
                                colors = FilterChipDefaults.filterChipColors(
                                    containerColor = MbColors.Surface,
                                    labelColor = MbColors.AccentBright,
                                ),
                            )
                        }
                    }
                }
            }

            items(messages, key = { it.id }) { msg ->
                Row(
                    modifier = Modifier.fillMaxWidth(),
                    horizontalArrangement = if (msg.isUser) Arrangement.End else Arrangement.Start,
                ) {
                    Surface(
                        shape = RoundedCornerShape(
                            topStart = 18.dp,
                            topEnd = 18.dp,
                            bottomStart = if (msg.isUser) 18.dp else 4.dp,
                            bottomEnd = if (msg.isUser) 4.dp else 18.dp,
                        ),
                        color = if (msg.isUser) MbColors.ActiveSurface else MbColors.Surface,
                        border = BorderStroke(
                            0.6.dp,
                            if (msg.isUser) MbColors.Accent.copy(alpha = 0.5f) else MbColors.Border,
                        ),
                        modifier = Modifier.fillMaxWidth(0.86f),
                    ) {
                        Column(modifier = Modifier.padding(14.dp)) {
                            if (!msg.isUser) {
                                Row(verticalAlignment = Alignment.CenterVertically) {
                                    Icon(Icons.Rounded.AutoAwesome, contentDescription = null, tint = MbColors.AccentBright, modifier = Modifier.size(14.dp))
                                    Spacer(Modifier.width(5.dp))
                                    Text(
                                        if (msg.isOfflineFallback) "Assistente indisponível sem internet" else "Assistente Meu Bolso",
                                        fontSize = 11.sp,
                                        fontWeight = FontWeight.SemiBold,
                                        color = if (msg.isOfflineFallback) MbColors.Warning else MbColors.AccentBright,
                                    )
                                }
                                Spacer(Modifier.height(6.dp))
                                FormattedAiMessageBody(rawText = msg.text)
                            } else {
                                Text(
                                    text = msg.text,
                                    fontSize = 14.sp,
                                    lineHeight = 20.sp,
                                    color = MbColors.Fg,
                                )
                            }
                        }
                    }
                }
            }

            if (loading) {
                item {
                    Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                        CircularProgressIndicator(modifier = Modifier.size(16.dp), strokeWidth = 2.dp, color = MbColors.AccentBright)
                        Text("Analisando suas finanças...", fontSize = 12.sp, color = MbColors.FgMuted)
                    }
                }
            }
        }

        Surface(
            color = MbColors.Surface,
            border = BorderStroke(0.5.dp, MbColors.Border),
            modifier = Modifier.fillMaxWidth(),
        ) {
            Row(
                modifier = Modifier
                    .fillMaxWidth()
                    .padding(horizontal = 12.dp, vertical = 10.dp),
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.spacedBy(8.dp),
            ) {
                OutlinedTextField(
                    value = draft,
                    onValueChange = { draft = it },
                    modifier = Modifier.weight(1f),
                    placeholder = { Text("Pergunte sobre suas finanças...", fontSize = 13.sp) },
                    maxLines = 3,
                    shape = RoundedCornerShape(22.dp),
                    colors = mbTextFieldColors(),
                )
                Box(
                    modifier = Modifier
                        .size(46.dp)
                        .clip(CircleShape)
                        .background(if (draft.isNotBlank() && !loading) MbColors.Accent else MbColors.SurfaceMuted),
                    contentAlignment = Alignment.Center,
                ) {
                    IconButton(
                        enabled = draft.isNotBlank() && !loading,
                        onClick = {
                            val txt = draft.trim()
                            draft = ""
                            onSendMessage(txt)
                        },
                    ) {
                        Icon(
                            Icons.Rounded.Send,
                            contentDescription = "Enviar",
                            tint = if (draft.isNotBlank() && !loading) MbColors.AccentFg else MbColors.FgMuted,
                            modifier = Modifier.size(20.dp),
                        )
                    }
                }
            }
        }
    }
}

@Composable
private fun FormattedAiMessageBody(rawText: String) {
    val lines = remember(rawText) {
        rawText
            .replace("\r\n", "\n")
            .replace("---DETALHES---", "")
            .split("\n")
            .map { line ->
                line.trimEnd()
                    .replace(Regex("^#{1,6}\\s+"), "")
                    .replace("**", "")
                    .replace("__", "")
                    .replace("`", "")
            }
            .filter { it.isNotBlank() }
    }

    Column(verticalArrangement = Arrangement.spacedBy(6.dp)) {
        lines.forEach { line ->
            val trimmed = line.trim()
            when {
                trimmed.startsWith("Entendi:") -> {
                    Text(
                        text = trimmed,
                        fontSize = 12.sp,
                        fontWeight = FontWeight.Medium,
                        color = MbColors.FgMuted,
                    )
                }
                trimmed.startsWith("• ") || trimmed.startsWith("- ") -> {
                    val itemText = trimmed.removePrefix("• ").removePrefix("- ").trim()
                    Row(
                        modifier = Modifier.fillMaxWidth(),
                        verticalAlignment = Alignment.Top,
                    ) {
                        Box(
                            modifier = Modifier
                                .padding(top = 7.dp)
                                .size(6.dp)
                                .clip(CircleShape)
                                .background(MbColors.AccentBright),
                        )
                        Spacer(Modifier.width(8.dp))
                        Text(
                            text = itemText,
                            fontSize = 14.sp,
                            lineHeight = 20.sp,
                            color = MbColors.Fg,
                        )
                    }
                }
                else -> {
                    Text(
                        text = trimmed,
                        fontSize = 14.sp,
                        lineHeight = 20.sp,
                        fontWeight = if (trimmed.startsWith("Sim") || trimmed.startsWith("Não") || trimmed.startsWith("Depende")) {
                            FontWeight.SemiBold
                        } else {
                            FontWeight.Normal
                        },
                        color = MbColors.Fg,
                    )
                }
            }
        }
    }
}
