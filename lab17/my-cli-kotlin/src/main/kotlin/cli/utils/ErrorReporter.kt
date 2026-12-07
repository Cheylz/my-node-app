package cli.utils

import java.io.File
import java.nio.file.NoSuchFileException

object ErrorReporter {
    /** APP_ENV (или NODE_ENV) = development -> подробные трейсы, иначе краткие сообщения. */
    fun isDev(): Boolean =
        (System.getenv("APP_ENV") ?: System.getenv("NODE_ENV")) == "development"

    fun report(e: Throwable) {
        when {
            e is CliError -> {
                Log.error("Ошибка: ${e.message}")
                e.hint?.let { System.err.println("  $it") }
                e.details?.let { System.err.println("  Подробности: $it") }
            }
            e is NoSuchFileException -> {
                if (isDev()) {
                    Log.error("Ошибка: ENOENT: no such file or directory, open '${e.file}'")
                } else {
                    Log.error("Ошибка: файл ${File(e.file ?: "").name} не найден")
                    System.err.println("  Укажите путь через --config")
                }
            }
            else -> Log.error("Ошибка: ${e.message ?: e::class.simpleName}")
        }
        if (isDev() && e !is CliError) {
            e.stackTrace.forEach { System.err.println("    at $it") }
        }
    }
}
