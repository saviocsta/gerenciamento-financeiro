package com.saviocsta.meubolso.data.sync

import android.content.Context
import androidx.work.CoroutineWorker
import androidx.work.WorkerParameters
import com.saviocsta.meubolso.MeuBolsoApp

class SyncWorker(
    appContext: Context,
    params: WorkerParameters,
) : CoroutineWorker(appContext, params) {
    override suspend fun doWork(): Result {
        val app = applicationContext as? MeuBolsoApp ?: return Result.success()
        val syncResult = app.syncEngine.syncNow()
        return if (syncResult.isSuccess) Result.success() else Result.retry()
    }
}
