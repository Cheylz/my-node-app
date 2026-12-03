package cli.commands

import cli.services.ProcessService
import cli.utils.Log
import cli.utils.ProgressBar
import cli.utils.Spinner
import com.github.ajalt.clikt.core.ProgramResult
import com.github.ajalt.clikt.parameters.arguments.argument
import com.github.ajalt.clikt.parameters.arguments.multiple
import com.github.ajalt.clikt.parameters.options.default
import com.github.ajalt.clikt.parameters.options.option
import com.github.ajalt.clikt.parameters.types.int
import java.nio.file.Files
import java.nio.file.Path

/**
 * stdout — только данные (JSON). stderr — спиннер, прогресс, предупреждения, ошибки.
 * Silence is Golden: при успехе с --output ничего не печатается, только код 0.
 */
class ProcessCommand : BaseCommand("process", "обработать файлы (подсчёт строк/слов/байт)") {
    private val files by argument("FILES", help = "файлы для обработки").multiple(required = true)
    private val output by option("-o", "--output", help = "сохранить JSON в файл (иначе — в stdout)")
    private val delay by option("--delay", help = "задержка на файл, мс (для демонстрации)", hidden = true).int().default(0)

    override fun execute() {
        val spinner = Spinner("Поиск файлов...").start()
        val found = files.count { Files.isRegularFile(Path.of(it)) }
        spinner.clear()
        vlog("Файлы найдены ($found шт. из ${files.size})")

        val bar = ProgressBar(files.size)
        val results = files.mapIndexed { i, f ->
            if (delay > 0) Thread.sleep(delay.toLong())
            ProcessService.processFile(f).also { bar.update(i + 1) }
        }
        bar.finish()

        val good = results.filter { it.ok }
        val bad = results.filterNot { it.ok }
        good.forEach { vlog("Файл ${it.file} обработан") }
        bad.forEach { Log.error("Файл ${it.file} не найден") }

        if (good.isNotEmpty()) {
            val json = ProcessService.toJson(good)
            val out = output
            if (out == null) println(json) else Files.writeString(Path.of(out), json + "\n")
            if (out != null) vlog("Результат сохранён: $out")
        }
        if (bad.isNotEmpty()) {
            Log.warn("Обработано ${good.size} файл(ов) из ${results.size}")
            throw ProgramResult(1)
        }
    }
}
