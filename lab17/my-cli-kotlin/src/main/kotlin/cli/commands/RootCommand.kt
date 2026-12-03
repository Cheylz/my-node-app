package cli.commands

import com.github.ajalt.clikt.core.CliktCommand
import com.github.ajalt.clikt.core.context
import com.github.ajalt.clikt.core.subcommands
import com.github.ajalt.clikt.parameters.options.flag
import com.github.ajalt.clikt.parameters.options.option
import com.github.ajalt.clikt.parameters.options.versionOption

const val VERSION = "1.0.0"

class RootCommand : CliktCommand(
    name = "my-cli",
    help = "CLI-приложение для лабораторной работы №17",
    printHelpOnEmptyArgs = true,
) {
    init {
        versionOption(VERSION, names = setOf("-V", "--version"))
        context { helpOptionNames = setOf("-h", "--help") }
    }

    private val verbose by option("-v", "--verbose", help = "подробный вывод").flag()

    override fun run() {
        currentContext.obj = Settings(verbose)
    }
}

fun buildCli(): CliktCommand = RootCommand().subcommands(
    GenerateCommand(),
    ConvertCommand(),
    InitCommand(),
    ProcessCommand(),
    BuildCommand(),
    TestCommand(),
    DeployCommand(),
)
