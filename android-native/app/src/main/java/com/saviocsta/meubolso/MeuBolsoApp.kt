package com.saviocsta.meubolso

import android.app.Application
import com.saviocsta.meubolso.core.auth.SessionManager
import com.saviocsta.meubolso.data.local.MeuBolsoDatabase
import com.saviocsta.meubolso.data.remote.SupabaseClient
import com.saviocsta.meubolso.data.repository.FinanceRepository
import com.saviocsta.meubolso.data.sync.SyncEngine

class MeuBolsoApp : Application() {
    lateinit var sessionManager: SessionManager
        private set
    lateinit var database: MeuBolsoDatabase
        private set
    lateinit var supabaseClient: SupabaseClient
        private set
    lateinit var syncEngine: SyncEngine
        private set
    lateinit var repository: FinanceRepository
        private set

    override fun onCreate() {
        super.onCreate()
        sessionManager = SessionManager(this)
        database = MeuBolsoDatabase.getInstance(this)
        supabaseClient = SupabaseClient(sessionManager)
        syncEngine = SyncEngine(
            context = this,
            dao = database.dao(),
            supabase = supabaseClient,
            sessionManager = sessionManager,
        )
        repository = FinanceRepository(
            dao = database.dao(),
            syncEngine = syncEngine,
            supabase = supabaseClient,
            sessionManager = sessionManager,
        )
    }
}
