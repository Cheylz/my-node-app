package cli.services

import cli.utils.CliError
import cli.utils.Json

object ConvertService {
    val FORMATS = listOf("json", "tsv")

    /** Простой CSV (без кавычек и запятых внутри значений). */
    fun convert(csv: String, format: String): String {
        if (format !in FORMATS) {
            throw CliError("недопустимый формат \"$format\".", hint = "Допустимые значения: ${FORMATS.joinToString(", ")}")
        }
        val lines = csv.lines().filter { it.isNotBlank() }
        if (lines.isEmpty()) throw CliError("входной файл пуст")
        val header = lines.first().split(",").map { it.trim() }
        val rows = lines.drop(1).map { line -> line.split(",").map { it.trim() } }
        return when (format) {
            "tsv" -> (listOf(header) + rows).joinToString("\n", postfix = "\n") { it.joinToString("\t") }
            else -> rows.joinToString(",\n", prefix = "[\n", postfix = "\n]\n") { row ->
                header.indices.joinToString(", ", prefix = "  {", postfix = "}") { i ->
                    "\"${Json.esc(header[i])}\": \"${Json.esc(row.getOrElse(i) { "" })}\""
                }
            }
        }
    }
}
