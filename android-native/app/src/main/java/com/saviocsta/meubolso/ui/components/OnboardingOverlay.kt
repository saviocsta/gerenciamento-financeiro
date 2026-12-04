package com.saviocsta.meubolso.ui.components

import androidx.compose.animation.AnimatedContent
import androidx.compose.animation.core.tween
import androidx.compose.animation.fadeIn
import androidx.compose.animation.fadeOut
import androidx.compose.animation.togetherWith
import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.rounded.AccountBalance
import androidx.compose.material.icons.rounded.AccountBalanceWallet
import androidx.compose.material.icons.rounded.Add
import androidx.compose.material.icons.rounded.AutoAwesome
import androidx.compose.material.icons.rounded.CalendarToday
import androidx.compose.material3.Button
import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.Icon
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.compose.ui.window.Dialog
import com.saviocsta.meubolso.core.theme.MbColors

private data class OnboardingStep(
    val icon: ImageVector,
    val badge: String,
    val title: String,
    val description: String,
    val tip: String,
    val isAccountStep: Boolean = false,
)

private val ONBOARDING_STEPS = listOf(
    OnboardingStep(
        icon = Icons.Rounded.AccountBalanceWallet,
        badge = "1 de 5 · Visão clara",
        title = "Bem-vindo ao Meu Bolso",
        description = "No Início você vê seu Saldo atual real, a sobra até o próximo pagamento e alertas automáticos de contas próximas do vencimento.",
        tip = "Tudo funciona mesmo sem internet e sincroniza automaticamente quando você reconectar.",
    ),
    OnboardingStep(
        icon = Icons.Rounded.AccountBalance,
        badge = "2 de 5 · Primeiro passo",
        title = "Cadastre seu banco em Contas",
        description = "Para começar com o pé direito, adicione seu banco (Nubank, Inter, Itaú...) e informe quanto você tem hoje na conta.",
        tip = "Você pode cadastrar agora mesmo ou depois no botão Contas lá no topo.",
        isAccountStep = true,
    ),
    OnboardingStep(
        icon = Icons.Rounded.Add,
        badge = "3 de 5 · Tudo a um toque",
        title = "Navegue rápido e lance no botão +",
        description = "Use a barra inferior compacta para alternar entre Início, Salário, Gastos e Previsão. Toque no botão + para lançar um gasto ou renda (e na aba Salário, para registrar um ganho).",
        tip = "Suas Contas, Cartões, Categorias e Metas ficam sempre à mão no botão Contas no topo.",
    ),
    OnboardingStep(
        icon = Icons.Rounded.CalendarToday,
        badge = "4 de 5 · Cartões e datas",
        title = "Faturas certas e calendário compacto",
        description = "Compras no cartão vão direto para a fatura correta pelo dia de fechamento, sem duplicar seu saldo. Nos formulários, toque no calendário para escolher Hoje, Ontem ou qualquer dia.",
        tip = "Nos dias de fatura ou assinatura você escolhe direto o número do dia (1 a 31).",
    ),
    OnboardingStep(
        icon = Icons.Rounded.AutoAwesome,
        badge = "5 de 5 · Assistente e privacidade",
        title = "Assistente IA, tema e privacidade",
        description = "Pergunte ao Assistente IA se cabe uma compra ('posso assinar 110 no cartão?'), quanto sobra em um mês ou onde economizar com base nos seus dados reais.",
        tip = "No topo você oculta valores com um toque e em Configurações escolhe Tema Escuro ou Claro.",
    ),
)

@Composable
fun OnboardingOverlay(
    visible: Boolean,
    onDismiss: () -> Unit,
    onStartCreateAccount: () -> Unit,
) {
    if (!visible) return
    var stepIndex by remember { mutableIntStateOf(0) }
    val step = ONBOARDING_STEPS[stepIndex]

    Dialog(onDismissRequest = onDismiss) {
        Surface(
            modifier = Modifier
                .fillMaxWidth()
                .widthIn(max = 360.dp),
            shape = RoundedCornerShape(26.dp),
            color = MbColors.Surface,
            border = BorderStroke(0.9.dp, MbColors.AccentBorder),
            shadowElevation = 20.dp,
        ) {
            Column(
                modifier = Modifier.padding(20.dp),
                verticalArrangement = Arrangement.spacedBy(14.dp),
            ) {
                Row(
                    modifier = Modifier.fillMaxWidth(),
                    horizontalArrangement = Arrangement.SpaceBetween,
                    verticalAlignment = Alignment.CenterVertically,
                ) {
                    Surface(
                        shape = RoundedCornerShape(50),
                        color = MbColors.ActiveSurface,
                        border = BorderStroke(0.6.dp, MbColors.Accent.copy(alpha = 0.45f)),
                    ) {
                        Text(
                            text = step.badge,
                            fontSize = 11.sp,
                            fontWeight = FontWeight.SemiBold,
                            color = MbColors.AccentBright,
                            modifier = Modifier.padding(horizontal = 10.dp, vertical = 4.dp),
                        )
                    }
                    TextButton(onClick = onDismiss) {
                        Text("Pular", fontSize = 12.sp, color = MbColors.FgMuted)
                    }
                }

                AnimatedContent(
                    targetState = step,
                    transitionSpec = { fadeIn(tween(180)) togetherWith fadeOut(tween(140)) },
                    label = "onboardingStep",
                ) { cur ->
                    Column(verticalArrangement = Arrangement.spacedBy(10.dp)) {
                        Box(
                            modifier = Modifier
                                .size(50.dp)
                                .clip(RoundedCornerShape(16.dp))
                                .background(MbColors.ActiveSurface),
                            contentAlignment = Alignment.Center,
                        ) {
                            Icon(
                                imageVector = cur.icon,
                                contentDescription = null,
                                tint = MbColors.AccentBright,
                                modifier = Modifier.size(26.dp),
                            )
                        }
                        Text(
                            text = cur.title,
                            fontSize = 19.sp,
                            fontWeight = FontWeight.Bold,
                            color = MbColors.Fg,
                        )
                        Text(
                            text = cur.description,
                            fontSize = 13.sp,
                            lineHeight = 19.sp,
                            color = MbColors.Fg,
                        )
                        Surface(
                            shape = RoundedCornerShape(14.dp),
                            color = MbColors.Background,
                            border = BorderStroke(0.5.dp, MbColors.Border),
                        ) {
                            Text(
                                text = cur.tip,
                                fontSize = 12.sp,
                                lineHeight = 17.sp,
                                color = MbColors.FgMuted,
                                modifier = Modifier.padding(12.dp),
                            )
                        }
                    }
                }

                // Indicador de pontos
                Row(
                    modifier = Modifier.fillMaxWidth(),
                    horizontalArrangement = Arrangement.Center,
                    verticalAlignment = Alignment.CenterVertically,
                ) {
                    ONBOARDING_STEPS.indices.forEach { idx ->
                        val active = idx == stepIndex
                        Box(
                            modifier = Modifier
                                .padding(horizontal = 3.dp)
                                .height(6.dp)
                                .width(if (active) 20.dp else 6.dp)
                                .clip(CircleShape)
                                .background(if (active) MbColors.AccentBright else MbColors.BorderStrong),
                        )
                    }
                }

                if (step.isAccountStep) {
                    OutlinedButton(
                        onClick = onStartCreateAccount,
                        modifier = Modifier.fillMaxWidth().height(44.dp),
                        shape = RoundedCornerShape(50),
                        border = BorderStroke(0.8.dp, MbColors.Accent),
                    ) {
                        Text(
                            text = "Cadastrar minha primeira conta",
                            fontSize = 13.sp,
                            fontWeight = FontWeight.SemiBold,
                            color = MbColors.AccentBright,
                        )
                    }
                }

                Row(
                    modifier = Modifier.fillMaxWidth(),
                    horizontalArrangement = Arrangement.spacedBy(10.dp),
                ) {
                    if (stepIndex > 0) {
                        OutlinedButton(
                            onClick = { stepIndex -= 1 },
                            modifier = Modifier.weight(1f).height(46.dp),
                            shape = RoundedCornerShape(50),
                            border = BorderStroke(0.6.dp, MbColors.Border),
                        ) {
                            Text("Voltar", color = MbColors.Fg, fontWeight = FontWeight.Medium)
                        }
                    }
                    Button(
                        onClick = {
                            if (stepIndex < ONBOARDING_STEPS.lastIndex) {
                                stepIndex += 1
                            } else {
                                onDismiss()
                            }
                        },
                        modifier = Modifier.weight(1f).height(46.dp),
                        shape = RoundedCornerShape(50),
                        colors = ButtonDefaults.buttonColors(
                            containerColor = MbColors.Accent,
                            contentColor = MbColors.AccentFg,
                        ),
                    ) {
                        Text(
                            text = if (stepIndex < ONBOARDING_STEPS.lastIndex) "Próximo" else "Começar",
                            fontWeight = FontWeight.Bold,
                        )
                    }
                }
            }
        }
    }
}
