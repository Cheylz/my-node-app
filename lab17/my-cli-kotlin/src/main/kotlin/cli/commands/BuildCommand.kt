package cli.commands

import cli.services.BuildService
import cli.utils.Log
import cli.utils.Spinner
import com.github.ajalt.clikt.parameters.options.default
import com.github.ajalt.clikt.parameters.options.flag
import com.github.ajalt.clikt.parameters.options.option
import java.nio.file.Path
import java.util.Locale

class BuildCommand : BaseCommand("build", "собрать проект") {
    private val config by option("--config", help = "путь к config.json").default("config.json")
    private val outDir by option("--out", help = "каталог артефактов").default("dist")
    private val dryRun by option("--dry-run", help = "не записывать файлы").flag()

    override fun execute() {
        val spinner = Spinner("Сборка проекта...").start()
        val t0 = System.nanoTime()
        val result = try {
            BuildService.build(Path.of(config), Path.of(outDir), dryRun)
        } catch (e: Throwable) {
            spinner.fail("Сборка не удалась")
            throw e
        }
        val secs = (System.nanoTime() - t0) / 1e9
        spinner.succeed("Сборка завершена за ${"%.1f".format(Locale.ROOT, secs)}s")
        if (dryRun) Log.info("[DRY-RUN] файлы не записаны")
        println("Результат: ${result.artifact}")
    }
}
