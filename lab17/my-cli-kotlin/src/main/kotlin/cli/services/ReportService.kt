package cli.services

import cli.utils.CliError
import java.nio.file.Files
import java.nio.file.Path

object ReportService {
    val TYPES = listOf("html", "pdf", "json", "csv")

    data class Plan(val type: String, val path: Path)

    fun plan(type: String, output: String?): Plan {
        if (type !in TYPES) {
            throw CliError(
                "недопустимый тип отчёта \"$type\".",
                hint = "Допустимые значения: ${TYPES.joinToString(", ")}",
            )
        }
        return Plan(type, Path.of(output ?: "./output.$type"))
    }

    fun generate(plan: Plan, force: Boolean): Path {
        if (Files.exists(plan.path) && !force) {
            throw CliError("файл ${plan.path} уже существует", hint = "Используйте --force для перезаписи")
        }
        Files.write(plan.path, content(plan.type).toByteArray(Charsets.UTF_8))
        return plan.path
    }

    fun content(type: String): String = when (type) {
        "html" -> "<!doctype html><html><head><meta charset=\"utf-8\"><title>Отчёт</title></head>" +
            "<body><h1>Отчёт ЛР №17</h1><p>Группа ББМО-01-23</p></body></html>\n"
        "json" -> "{\"report\": \"lab17\", \"group\": \"ББМО-01-23\"}\n"
        "csv" -> "key,value\nreport,lab17\ngroup,ББМО-01-23\n"
        "pdf" -> "%PDF-1.4\n1 0 obj<</Type/Catalog/Pages 2 0 R>>endobj\n" +
            "2 0 obj<</Type/Pages/Kids[3 0 R]/Count 1>>endobj\n" +
            "3 0 obj<</Type/Page/Parent 2 0 R/MediaBox[0 0 300 100]/Contents 4 0 R" +
            "/Resources<</Font<</F1 5 0 R>>>>>>endobj\n" +
            "4 0 obj<</Length 43>>stream\nBT /F1 14 Tf 20 50 Td (Lab 17 report) Tj ET\nendstream endobj\n" +
            "5 0 obj<</Type/Font/Subtype/Type1/BaseFont/Helvetica>>endobj\n" +
            "trailer<</Root 1 0 R>>\n%%EOF\n"
        else -> throw CliError("недопустимый тип отчёта \"$type\".")
    }
}
