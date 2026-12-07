package cli

import cli.commands.buildCli
import cli.utils.ErrorReporter
import java.io.FileDescriptor
import java.io.FileOutputStream
import java.io.PrintStream
import kotlin.system.exitProcess

fun main(args: Array<String>) {
    System.setOut(PrintStream(FileOutputStream(FileDescriptor.out), true, "UTF-8"))
    System.setErr(PrintStream(FileOutputStream(FileDescriptor.err), true, "UTF-8"))


    Thread.setDefaultUncaughtExceptionHandler { _, e ->
        ErrorReporter.report(e)
        exitProcess(1)
    }

    try {
        buildCli().main(args) // Clikt сам завершает процесс с нужным кодом
    } catch (e: Throwable) {
        ErrorReporter.report(e)
        exitProcess(1)
    }
}
