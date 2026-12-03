package com.saviocsta.meubolso.ui.screens

import androidx.browser.customtabs.CustomTabsIntent
import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.rounded.AccountBalanceWallet
import androidx.compose.material3.Button
import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.Icon
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.text.input.PasswordVisualTransformation
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.core.net.toUri
import com.saviocsta.meubolso.core.theme.MbColors
import com.saviocsta.meubolso.data.remote.SupabaseClient
import com.saviocsta.meubolso.ui.components.MbCard
import com.saviocsta.meubolso.ui.components.StaggeredAppear
import com.saviocsta.meubolso.ui.components.bounceClick
import com.saviocsta.meubolso.ui.components.mbTextFieldColors
import kotlinx.coroutines.launch

@Composable
fun LoginScreen(
    supabase: SupabaseClient,
    onAuthenticated: () -> Unit,
) {
    val context = LocalContext.current
    val scope = rememberCoroutineScope()
    var isSignUp by remember { mutableStateOf(false) }
    var fullName by remember { mutableStateOf("") }
    var email by remember { mutableStateOf("") }
    var password by remember { mutableStateOf("") }
    var loading by remember { mutableStateOf(false) }
    var message by remember { mutableStateOf<String?>(null) }
    var isError by remember { mutableStateOf(false) }

    Box(
        modifier = Modifier
            .fillMaxSize()
            .background(MbColors.Background)
            .padding(24.dp),
        contentAlignment = Alignment.Center,
    ) {
        Column(
            modifier = Modifier.fillMaxWidth(),
            horizontalAlignment = Alignment.CenterHorizontally,
            verticalArrangement = Arrangement.spacedBy(16.dp),
        ) {
            StaggeredAppear(index = 0) {
                Box(
                    modifier = Modifier
                        .size(68.dp)
                        .clip(RoundedCornerShape(22.dp))
                        .background(MbColors.HeroGradient),
                    contentAlignment = Alignment.Center,
                ) {
                    Icon(
                        Icons.Rounded.AccountBalanceWallet,
                        contentDescription = null,
                        tint = MbColors.AccentBright,
                        modifier = Modifier.size(36.dp),
                    )
                }
            }

            StaggeredAppear(index = 1) {
                Column(horizontalAlignment = Alignment.CenterHorizontally) {
                    Text(
                        text = "Meu Bolso",
                        fontSize = 28.sp,
                        fontWeight = FontWeight.Bold,
                        color = MbColors.Fg,
                    )
                    Text(
                        text = "Nativo · Offline · Sincronizado",
                        fontSize = 13.sp,
                        color = MbColors.FgMuted,
                    )
                }
            }

            StaggeredAppear(index = 2) {
                MbCard(cornerRadius = 24.dp, contentPadding = 20.dp) {
                Column(verticalArrangement = Arrangement.spacedBy(12.dp)) {
                    Text(
                        text = if (isSignUp) "Criar conta" else "Entrar na sua conta",
                        fontSize = 16.sp,
                        fontWeight = FontWeight.Medium,
                        color = MbColors.Fg,
                    )

                    if (isSignUp) {
                        OutlinedTextField(
                            value = fullName,
                            onValueChange = { fullName = it },
                            modifier = Modifier.fillMaxWidth(),
                            label = { Text("Seu nome") },
                            singleLine = true,
                            shape = RoundedCornerShape(14.dp),
                            colors = mbTextFieldColors(),
                        )
                    }

                    OutlinedTextField(
                        value = email,
                        onValueChange = { email = it },
                        modifier = Modifier.fillMaxWidth(),
                        label = { Text("E-mail") },
                        keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Email),
                        singleLine = true,
                        shape = RoundedCornerShape(14.dp),
                        colors = mbTextFieldColors(),
                    )

                    OutlinedTextField(
                        value = password,
                        onValueChange = { password = it },
                        modifier = Modifier.fillMaxWidth(),
                        label = { Text("Senha") },
                        visualTransformation = PasswordVisualTransformation(),
                        keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Password),
                        singleLine = true,
                        shape = RoundedCornerShape(14.dp),
                        colors = mbTextFieldColors(),
                    )

                    if (!message.isNullOrBlank()) {
                        Text(
                            text = message!!,
                            fontSize = 12.sp,
                            color = if (isError) MbColors.Danger else MbColors.Success,
                        )
                    }

                    Button(
                        onClick = {
                            scope.launch {
                                loading = true
                                message = null
                                val res = if (isSignUp) {
                                    supabase.signUpWithEmail(fullName, email, password).map { it != null }
                                } else {
                                    supabase.signInWithEmail(email, password).map { true }
                                }
                                loading = false
                                res.onSuccess { signedIn ->
                                    if (signedIn) {
                                        onAuthenticated()
                                    } else {
                                        isError = false
                                        message = "Conta criada! Confirme o link no seu e-mail para entrar."
                                    }
                                }.onFailure { err ->
                                    isError = true
                                    message = err.message ?: "Erro ao autenticar."
                                }
                            }
                        },
                        enabled = !loading && email.contains("@") && password.length >= 6,
                        modifier = Modifier.fillMaxWidth().height(48.dp),
                        shape = RoundedCornerShape(50),
                        colors = ButtonDefaults.buttonColors(
                            containerColor = MbColors.Accent,
                            contentColor = MbColors.AccentFg,
                        ),
                    ) {
                        if (loading) {
                            CircularProgressIndicator(modifier = Modifier.size(20.dp), color = MbColors.AccentFg, strokeWidth = 2.dp)
                        } else {
                            Text(if (isSignUp) "Cadastrar" else "Entrar", fontWeight = FontWeight.Medium)
                        }
                    }

                    OutlinedButton(
                        onClick = {
                            runCatching {
                                val url = supabase.buildGoogleOAuthUrl()
                                CustomTabsIntent.Builder().build().launchUrl(context, url.toUri())
                            }.onFailure {
                                isError = true
                                message = "Não foi possível abrir o login Google."
                            }
                        },
                        enabled = !loading && supabase.isConfigured(),
                        modifier = Modifier.fillMaxWidth().height(46.dp),
                        shape = RoundedCornerShape(50),
                        border = BorderStroke(0.5.dp, MbColors.Border),
                    ) {
                        Text("Continuar com Google", color = MbColors.Fg, fontWeight = FontWeight.Medium)
                    }

                    Spacer(Modifier.height(2.dp))
                    TextButton(
                        onClick = {
                            isSignUp = !isSignUp
                            message = null
                        },
                        modifier = Modifier.align(Alignment.CenterHorizontally),
                    ) {
                        Text(
                            text = if (isSignUp) "Já tenho conta · Entrar" else "Ainda não tem conta? Criar agora",
                            color = MbColors.AccentBright,
                            fontSize = 13.sp,
                        )
                    }
                }
            }
            }
        }
    }
}
