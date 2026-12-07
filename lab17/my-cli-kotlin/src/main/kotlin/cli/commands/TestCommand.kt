package cli.commands

import cli.services.TestService
import cli.utils.Log
import cli.utils.Spinner
import com.github.ajalt.clikt.core.ProgramResult
import com.github.ajalt.clikt.parameters.options.default
import com.github.ajalt.clikt.parameters.options.option
import java.nio.file.Path

class TestCommand : BaseCommand("test", "запустить проверки проекта") {
    private val dir by option("--dir", help = "каталог проекта").default(".")

    override fun execute() {
        val spinner = Spinner("Запуск тестов...").start()
        val checks = TestService.run(Path.of(dir))
        spinner.clear()
        checks.filterNot { it.ok }.forEach { Log.error("Не пройдено: ${it.name}") }
        val passed = checks.count { it.ok }
        if (passed == checks.size) Log.success("Пройдено: $passed/${checks.size} тестов")
        else Log.warn("Пройдено: $passed/${checks.size} тестов")
        Log.success("Покрытие: ${TestService.coverage(checks)}%")
        if (passed != checks.size) throw ProgramResult(1)
    }
}
