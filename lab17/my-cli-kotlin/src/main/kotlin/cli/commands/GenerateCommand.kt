package cli.commands

import cli.services.ReportService
import com.github.ajalt.clikt.parameters.options.default
import com.github.ajalt.clikt.parameters.options.flag
import com.github.ajalt.clikt.parameters.options.option

class GenerateCommand : BaseCommand("generate", "сгенерировать отчёт") {
    private val type by option("-t", "--type", help = "тип отчёта (по умолчанию: \"html\")").default("html")
    private val output by option("-o", "--output", help = "путь для сохранения")
    private val force by option("-f", "--force", help = "перезаписать существующий файл").flag()
    private val dryRun by option("--dry-run", help = "показать что будет сделано без выполнения").flag()

    override fun execute() {
        val plan = ReportService.plan(type, output)
        vlog("Запуск генерации отчёта...")
        vlog("Тип отчёта: ${plan.type}")
        vlog("Путь сохранения: ${plan.path}")
        if (dryRun) {
            println("[DRY-RUN] Будет сгенерирован отчёт типа: ${plan.type}")
            println("[DRY-RUN] Файл будет сохранён в: ${plan.path}")
            println("[DRY-RUN] Действия не выполнены (режим проверки)")
            return
        }
        ReportService.generate(plan, force)
        println("Отчёт успешно сгенерирован: ${plan.path}")
    }
}
