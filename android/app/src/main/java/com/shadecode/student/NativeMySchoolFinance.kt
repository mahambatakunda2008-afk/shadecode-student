package com.shadecode.student

import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import org.json.JSONArray
import java.math.BigInteger
import java.text.NumberFormat

private data class NativeFeeBalance(
    val currency: String,
    val charges: String,
    val confirmed: String,
    val pending: String,
    val outstanding: String,
)

private data class NativeFeeEntry(
    val id: String,
    val type: String,
    val amount: String,
    val currency: String,
    val description: String,
    val status: String,
    val effectiveAt: String,
)

private data class NativeFeeInstitution(
    val id: String,
    val name: String,
    val balances: List<NativeFeeBalance>,
    val entries: List<NativeFeeEntry>,
)

@Composable
internal fun NativeMySchoolFinanceScreen(
    padding: PaddingValues,
    session: NativeSession,
    api: NativeApi,
    onBack: () -> Unit,
) {
    var institutions by remember(session.userId) { mutableStateOf<List<NativeFeeInstitution>>(emptyList()) }
    var loading by remember(session.userId) { mutableStateOf(true) }
    var error by remember(session.userId) { mutableStateOf<String?>(null) }

    LaunchedEffect(session.accessToken, session.userId) {
        loading = true
        error = null
        try {
            institutions = withContext(Dispatchers.IO) {
                val response = api.loadMySchoolFeeLedgers(session)
                buildList {
                    for (index in 0 until response.length()) {
                        val institution = response.getJSONObject(index)
                        val balancesJson = institution.optJSONObject("balances")
                        val balances = buildList {
                            if (balancesJson != null) {
                                val keys = balancesJson.keys()
                                while (keys.hasNext()) {
                                    val balance = balancesJson.getJSONObject(keys.next())
                                    add(NativeFeeBalance(
                                        currency = balance.optString("currency"),
                                        charges = balance.optString("chargesMinor", "0"),
                                        confirmed = balance.optString("confirmedPaymentsMinor", "0"),
                                        pending = balance.optString("pendingPaymentsMinor", "0"),
                                        outstanding = balance.optString("outstandingMinor", "0"),
                                    ))
                                }
                            }
                        }
                        val rows = institution.optJSONArray("entries") ?: JSONArray()
                        val entries = buildList {
                            for (rowIndex in 0 until rows.length()) {
                                val row = rows.getJSONObject(rowIndex)
                                add(NativeFeeEntry(
                                    id = row.optString("id", "$rowIndex"),
                                    type = row.optString("entry_type"),
                                    amount = row.optString("amount_minor", "0"),
                                    currency = row.optString("currency_code"),
                                    description = row.optString("description"),
                                    status = row.optString("payment_status"),
                                    effectiveAt = row.optString("effective_at"),
                                ))
                            }
                        }
                        add(NativeFeeInstitution(
                            id = institution.optString("institution_id"),
                            name = institution.optString("institution_name"),
                            balances = balances,
                            entries = entries,
                        ))
                    }
                }
            }
        } catch (failure: Exception) {
            error = failure.message ?: "School fee records could not be loaded."
        } finally {
            loading = false
        }
    }

    LazyColumn(
        modifier = Modifier.fillMaxSize().padding(padding),
        contentPadding = PaddingValues(horizontal = 18.dp, vertical = 14.dp),
        verticalArrangement = Arrangement.spacedBy(12.dp),
    ) {
        item {
            Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.SpaceBetween) {
                Column(Modifier.weight(1f)) {
                    Text("My school fees", style = MaterialTheme.typography.headlineSmall, fontWeight = FontWeight.Bold)
                    Text("Charges and payments recorded by your school", style = MaterialTheme.typography.bodySmall, color = MaterialTheme.colorScheme.onSurfaceVariant)
                }
                TextButton(onClick = onBack) { Text("Back") }
            }
        }
        if (loading) item { Text("Loading your school records…", color = MaterialTheme.colorScheme.onSurfaceVariant) }
        error?.let { message ->
            item { Text(message, color = MaterialTheme.colorScheme.error, style = MaterialTheme.typography.bodySmall) }
        }
        if (!loading && error == null && institutions.isEmpty()) {
            item {
                Surface(shape = RoundedCornerShape(18.dp), color = MaterialTheme.colorScheme.surface) {
                    Column(Modifier.fillMaxWidth().padding(18.dp), verticalArrangement = Arrangement.spacedBy(6.dp)) {
                        Text("No school account linked", style = MaterialTheme.typography.titleMedium, fontWeight = FontWeight.SemiBold)
                        Text("When your school adds your account as an active learner, your fee records will appear here.", color = MaterialTheme.colorScheme.onSurfaceVariant, style = MaterialTheme.typography.bodySmall)
                    }
                }
            }
        }
        items(institutions, key = { it.id }) { institution ->
            item {
                Column(verticalArrangement = Arrangement.spacedBy(9.dp)) {
                    Text(institution.name, style = MaterialTheme.typography.titleMedium, fontWeight = FontWeight.SemiBold)
                    if (institution.balances.isEmpty()) {
                        Text("No fee activity recorded yet.", color = MaterialTheme.colorScheme.onSurfaceVariant, style = MaterialTheme.typography.bodySmall)
                    }
                    institution.balances.forEach { balance ->
                        Surface(shape = RoundedCornerShape(16.dp), color = MaterialTheme.colorScheme.surface) {
                            Column(Modifier.fillMaxWidth().padding(15.dp), verticalArrangement = Arrangement.spacedBy(4.dp)) {
                                Text("${balance.currency} · Outstanding", style = MaterialTheme.typography.labelMedium, color = MaterialTheme.colorScheme.onSurfaceVariant)
                                Text(nativeFeeAmount(balance.outstanding, balance.currency), style = MaterialTheme.typography.headlineSmall, fontWeight = FontWeight.Bold)
                                Text("Charges ${nativeFeeAmount(balance.charges, balance.currency)}", style = MaterialTheme.typography.bodySmall, color = MaterialTheme.colorScheme.onSurfaceVariant)
                                Text("Confirmed payments ${nativeFeeAmount(balance.confirmed, balance.currency)}", style = MaterialTheme.typography.bodySmall, color = MaterialTheme.colorScheme.onSurfaceVariant)
                                Text("Pending review ${nativeFeeAmount(balance.pending, balance.currency)}", style = MaterialTheme.typography.bodySmall, color = MaterialTheme.colorScheme.onSurfaceVariant)
                            }
                        }
                    }
                    Text("Fee activity", style = MaterialTheme.typography.titleSmall, fontWeight = FontWeight.SemiBold)
                    institution.entries.forEach { entry ->
                        Surface(shape = RoundedCornerShape(14.dp), color = MaterialTheme.colorScheme.surface) {
                            Row(Modifier.fillMaxWidth().padding(13.dp), horizontalArrangement = Arrangement.SpaceBetween) {
                                Column(Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(3.dp)) {
                                    Text(entry.description, style = MaterialTheme.typography.bodyMedium, fontWeight = FontWeight.Medium)
                                    Text("${entry.type} · ${entry.status.replace('_', ' ')}", style = MaterialTheme.typography.labelSmall, color = MaterialTheme.colorScheme.onSurfaceVariant)
                                    Text(entry.effectiveAt.take(10), style = MaterialTheme.typography.labelSmall, color = MaterialTheme.colorScheme.onSurfaceVariant)
                                }
                                Spacer(Modifier.padding(start = 8.dp))
                                Text(nativeFeeAmount(entry.amount, entry.currency), style = MaterialTheme.typography.bodyMedium, fontWeight = FontWeight.SemiBold)
                            }
                        }
                    }
                }
            }
        }
        item {
            Text("Reported payments remain pending until your school verifies them. If a record looks incorrect, contact your school administration.", style = MaterialTheme.typography.bodySmall, color = MaterialTheme.colorScheme.onSurfaceVariant)
        }
    }
}

private fun nativeFeeAmount(minor: String, currency: String): String {
    val digits = if (currency == "JPY" || currency == "KRW") 0 else 2
    val value = minor.toBigIntegerOrNull() ?: BigInteger.ZERO
    val negative = value.signum() < 0
    val absolute = value.abs()
    val scale = BigInteger.TEN.pow(digits)
    val whole = absolute.divide(scale)
    val fraction = if (digits == 0) "" else "." + absolute.remainder(scale).toString().padStart(digits, '0')
    val grouped = NumberFormat.getIntegerInstance().format(whole)
    return "${if (negative) "-" else ""}$currency $grouped$fraction"
}
