package com.shadecode.student.desktop.auth

import com.shadecode.student.desktop.storage.DesktopDatabase
import com.shadecode.student.desktop.storage.DesktopSubject
import com.shadecode.student.desktop.storage.DesktopLesson
import java.nio.file.Path
import java.time.Instant

/** Owns the verified account's local database for the lifetime of the signed-in desktop session. */
class DesktopAccountSession(
    private val dataDirectory: Path = DesktopDatabase.defaultDataDirectory(),
) : AutoCloseable {
    private val configPath = dataDirectory.resolve("desktop.properties")
    private val vault = WindowsSessionVault(dataDirectory.resolve("auth"))
    private var database: DesktopDatabase? = null

    fun config(): DesktopAppConfig = DesktopAppConfig.load(configPath)

    fun saveConfig(config: DesktopAppConfig) = config.save(configPath)

    @Synchronized
    fun restore(): RestoredAccount? {
        val saved = vault.load() ?: return null
        val active = refreshIfNeeded(saved)
        openLearnerDatabase(active.userId)
        return RestoredAccount(active, active !== saved)
    }

    @Synchronized
    fun signIn(email: String, password: CharArray): RestoredAccount {
        val config = config()
        check(config.isConfigured) { "Configure the Supabase project URL and public anon key first." }
        val session = SupabaseAuthClient(config.supabaseUrl, config.supabaseAnonKey).signIn(email, password)
        vault.save(session)
        openLearnerDatabase(session.userId)
        return RestoredAccount(session, false)
    }

    /** Fetch the authenticated account's profile, enrolled subjects and readable lessons into local SQLite. */
    @Synchronized
    fun refreshLearningSnapshot(): DesktopLearningSnapshot {
        val saved = vault.load() ?: throw IllegalStateException("Sign in to load learner content.")
        val active = refreshIfNeeded(saved)
        val local = database ?: openLearnerDatabase(active.userId).let { database!! }
        val settings = config()
        check(settings.isConfigured) { "Configure the Supabase project before syncing learner content." }
        return SupabaseLearningClient(settings, active).refreshLocalSnapshot(local)
    }

    @Synchronized
    fun syncPendingProgress(): Int {
        val saved = vault.load() ?: return 0
        val active = refreshIfNeeded(saved)
        val local = database ?: return 0
        val settings = config()
        check(settings.isConfigured) { "Configure the Supabase project before syncing progress." }
        return SupabaseLearningClient(settings, active).syncPendingProgress(local)
    }

    @Synchronized
    fun cachedSubjects(): List<DesktopSubject> = database?.subjects().orEmpty()

    @Synchronized
    fun cachedLessons(subjectId: String): List<DesktopLesson> = database?.lessonsForSubject(subjectId).orEmpty()

    @Synchronized
    fun currentDatabase(): DesktopDatabase? = database

    /** Return the current verified account session for native feature clients. */
    @Synchronized
    fun activeSession(): DesktopAuthSession? = vault.load()?.let(::refreshIfNeeded)

    @Synchronized
    private fun refreshIfNeeded(saved: DesktopAuthSession): DesktopAuthSession {
        val now = Instant.now().epochSecond
        if (saved.expiresAtEpochSeconds > now + 120) return saved
        val config = config()
        if (!config.isConfigured) return saved
        return try {
            SupabaseAuthClient(config.supabaseUrl, config.supabaseAnonKey).refresh(saved).also(vault::save)
        } catch (_: Exception) {
            // A transient network failure must not lock the learner out of their cached work.
            saved
        }
    }

    private fun openLearnerDatabase(userId: String) {
        require(userId.isNotBlank()) { "Supabase did not provide a verified learner identity." }
        database?.close()
        database = DesktopDatabase.open(dataDirectory, userId)
    }

    @Synchronized
    override fun close() {
        database?.close()
        database = null
    }
}

data class RestoredAccount(val session: DesktopAuthSession, val refreshed: Boolean)
