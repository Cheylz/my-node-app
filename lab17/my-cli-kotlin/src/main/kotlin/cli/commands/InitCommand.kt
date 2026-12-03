package cli.commands

import cli.services.ProjectService
import cli.utils.CliError
import cli.utils.ConsolePrompter
import cli.utils.Log
import cli.utils.Prompter
import cli.utils.Tty
import com.github.ajalt.clikt.parameters.options.default
import com.github.ajalt.clikt.parameters.options.flag
import com.github.ajalt.clikt.parameters.options.option
import java.nio.file.Path

class InitCommand(private val prompter: Prompter = ConsolePrompter()) :
    BaseCommand("init", "инициализировать проект (интерактивно или через флаги)") {

    private val name by option("--name", help = "название проекта")
    private val type by option("--type", help = "тип: web | cli | lib | service")
    private val serialization by option("--serialization", help = "добавить Serialization").flag()
    private val detekt by option("--detekt", help = "добавить Detekt").flag()
    private val ktlint by option("--ktlint", help = "добавить Ktlint").flag()
    private val junit by option("--junit", help = "добавить JUnit").flag()
    private val git by option("--git", help = "инициализировать Git").flag()
    private val dir by option("--dir", help = "каталог для проекта").default(".")
    private val interactive by option("--interactive", help = "интерактивный режим (для CI: --no-interactive)")
        .flag("--no-interactive", default = true)

    override fun execute() {
        var n = name
        var t = type
        var opts = buildList {
            if (serialization) add("serialization")
            if (detekt) add("detekt")
            if (ktlint) add("ktlint")
            if (junit) add("junit")
        }
        var useGit = git

        if (n == null || t == null) {
            // stdin-pipe или --no-interactive отключают диалог автоматически
            val canAsk = interactive && Tty.stdin && Tty.stderr
            if (canAsk) {
                n = n ?: prompter.input("Введите название проекта:") { ProjectService.nameError(it) }
                t = t ?: ProjectService.TYPES.keys.toList()[
                    prompter.list("Выберите тип проекта:", ProjectService.TYPES.values.toList()),
                ]
                if (opts.isEmpty()) {
                    val keys = ProjectService.OPTIONS.keys.toList()
                    opts = prompter.checkbox("Выберите дополнительные опции:", ProjectService.OPTIONS.values.toList())
                        .map { keys[it] }
                }
                if (!useGit) useGit = prompter.confirm("Использовать Git?", true)
                prompter.password("Введите токен доступа:")
            } else {
                if (n == null && !Tty.stdin) {
                    n = System.`in`.bufferedReader().readLine()?.trim()?.takeIf { it.isNotEmpty() }
                }
                val missing = listOfNotNull(
                    "--name".takeIf { n == null },
                    "--type".takeIf { t == null },
                )
                if (missing.size == 2) {
                    throw CliError("в неинтерактивном режиме необходимо указать --name и --type")
                }
                if (missing.isNotEmpty()) {
                    throw CliError("недостаточно данных. Укажите ${missing.first()}")
                }
            }
        }

        val spec = ProjectService.Spec(n!!, t!!, opts, useGit)
        val path = ProjectService.create(spec, Path.of(dir))
        if (useGit && !ProjectService.initGit(path)) Log.warn("git недоступен — репозиторий не создан")

        println("✓ Проект \"${spec.name}\" успешно инициализирован!")
        println("Тип: ${ProjectService.TYPES[spec.type]}")
        println("Опции: ${spec.options.joinToString(", ") { ProjectService.OPTIONS[it]!! }.ifEmpty { "нет" }}")
        println("Git: ${if (useGit) "да" else "нет"}")
    }
}
