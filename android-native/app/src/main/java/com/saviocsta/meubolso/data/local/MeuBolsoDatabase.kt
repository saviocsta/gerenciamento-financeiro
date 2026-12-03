package com.saviocsta.meubolso.data.local

import android.content.Context
import androidx.room.Database
import androidx.room.Room
import androidx.room.RoomDatabase

@Database(
    entities = [
        PlanEntity::class,
        AccountEntity::class,
        CreditCardEntity::class,
        CreditCardStatementEntity::class,
        CategoryEntity::class,
        TransactionEntity::class,
        PayScheduleEntity::class,
        PayEventEntity::class,
        HolidayEntity::class,
        PendingSyncOpEntity::class,
        BankNotificationDraftEntity::class,
    ],
    version = 1,
    exportSchema = false,
)
abstract class MeuBolsoDatabase : RoomDatabase() {
    abstract fun dao(): MeuBolsoDao

    companion object {
        @Volatile
        private var INSTANCE: MeuBolsoDatabase? = null

        fun getInstance(context: Context): MeuBolsoDatabase {
            return INSTANCE ?: synchronized(this) {
                INSTANCE ?: Room.databaseBuilder(
                    context.applicationContext,
                    MeuBolsoDatabase::class.java,
                    "meubolso_offline.db",
                )
                    .fallbackToDestructiveMigration(dropAllTables = true)
                    .build()
                    .also { INSTANCE = it }
            }
        }
    }
}
