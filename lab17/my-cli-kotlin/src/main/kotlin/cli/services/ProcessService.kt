package cli.services

import cli.utils.Json
import java.nio.file.Files
import java.nio.file.Path

object ProcessService {
    data class FileResult(
        val file: String,
        val ok: Boolean,
        val lines: Int = 0,
        val words: Int = 0,
        val bytes: Long = 0,
        val error: String? = null,
    )

    /** Подсчёт строк/слов/байт. Никакого вывода — только результат. */
    fun processFile(path: String): FileResult {
        val p = Path.of(path)
        if (!Files.isRegularFile(p)) return FileResult(path, false, error = "не найден")
        val text = Files.readString(p)
        return FileResult(
            file = path,
            ok = true,
            lines = text.lines().count { it.isNotEmpty() },
            words = text.split(Regex("\\s+")).count { it.isNotEmpty() },
            bytes = Files.size(p),
        )
    }

    fun toJson(results: List<FileResult>): String =
        results.joinToString(",\n", prefix = "[\n", postfix = "\n]") {
            "  {\"file\": \"${Json.esc(it.file)}\", \"lines\": ${it.lines}, \"words\": ${it.words}, \"bytes\": ${it.bytes}}"
        }
}
