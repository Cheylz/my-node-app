package cli.commands

import cli.services.DeployService
import cli.utils.CliError
import cli.utils.ConsolePrompter
import cli.utils.Log
import cli.utils.Prompter
import cli.utils.Spinner
import cli.utils.Tty
import com.github.ajalt.clikt.core.ProgramResult
import com.github.ajalt.clikt.parameters.options.default
import com.github.ajalt.clikt.parameters.options.flag
import com.github.ajalt.clikt.parameters.options.option
import java.nio.file.Path

class DeployCommand(private val prompter: Prompter = ConsolePrompter()) :
    BaseCommand("deploy", "развернуть проект") {
    private val env by option("--env", help = "окружение: staging | production").default("staging")
    private val force by option("-f", "--force", help = "пропустить подтверждение").flag()
    private val config by option("--config", help = "путь к config.json").default("config.json")

    override fun execute() {
        DeployService.validateEnv(env)
        if (env == "production" && !force) {
            Log.warn("Вы собираетесь развернуть проект в production!")
            if (!(Tty.stdin && Tty.stderr)) {
                throw CliError("для развёртывания в production без терминала используйте --force")
            }
            if (!prompter.confirm("Продолжить?", false)) {
                Log.warn("Развёртывание отменено")
                throw ProgramResult(1)
            }
        }
        val spinner = Spinner("Развёртывание...").start()
        val url = try {
            DeployService.deploy(env, Path.of(config))
        } catch (e: Throwable) {
            spinner.fail("Развёртывание не удалось")
            throw e
        }
        spinner.succeed("Развёрнуто успешно")
        println("URL: $url")
    }
}
