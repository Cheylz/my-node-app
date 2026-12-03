package cli.commands

import cli.utils.ErrorReporter
import com.github.ajalt.clikt.core.CliktCommand
import com.github.ajalt.clikt.core.CliktError
import com.github.ajalt.clikt.core.ProgramResult
import com.github.ajalt.clikt.parameters.options.flag
import com.github.ajalt.clikt.parameters.options.option

data class Settings(val verbose: Boolean)

/**
 * "Тонкий" слой: Clikt только маппит флаги в поля, логика — в services/.
 * Любое исключение превращается в понятное сообщение в stderr и код возврата 1.
 */
abstract class BaseCommand(name: String, help: String) : CliktCommand(name = name, help = help) {
    private val localVerbose by option("-v", "--verbose", help = "подробный вывод").flag()

    protected val verbose: Boolean
        get() = localVerbose || (currentContext.findObject<Settings>()?.verbose ?: false)

    protected fun vlog(message: String) {
        if (verbose) System.err.println("[VERBOSE] $message")
    }

    protected abstract fun execute()

    final override fun run() {
        try {
            execute()
        } catch (e: CliktError) {
            throw e // ProgramResult, UsageError и т.п. обрабатывает Clikt
        } catch (e: Throwable) {
            ErrorReporter.report(e)
            throw ProgramResult(1)
        }
    }
}
