package basic

import java.io.FileDescriptor
import java.io.FileOutputStream
import java.io.PrintStream
import java.time.LocalDate
import kotlin.system.exitProcess

const val GROUP = "478"
const val STUDENT = "Мандрыкин Никита Александрович"

fun main(args: Array<String>) {
    System.setOut(PrintStream(FileOutputStream(FileDescriptor.out), true, "UTF-8"))
    System.setErr(PrintStream(FileOutputStream(FileDescriptor.err), true, "UTF-8"))
    exitProcess(execute(args.toList()))
}

fun printUsage() {
    println("Использование: my-cli <команда> [аргументы]")
    println()
    println("Доступные команды:")
    println("  greet <имя>  - поприветствовать пользователя")
    println("  info         - вывести информацию о группе")
}


fun execute(args: List<String>): Int {
    if (args.isEmpty() || args[0] == "--help" || args[0] == "-h") {
        printUsage()
        return 0
    }
    return when (val command = args[0]) {
        "greet" -> {
            val name = args.getOrNull(1)
            if (name.isNullOrBlank()) {
                System.err.println("Ошибка: не указано имя")
                System.err.println("Использование: my-cli greet <имя>")
                1
            } else {
                println("Привет, $name! Добро пожаловать в CLI-приложение группы $GROUP.")
                0
            }
        }
        "info" -> {
            println("Группа: $GROUP")
            println("Студент: $STUDENT")
            println("Лабораторная работа: №17")
            println("Дата: ${LocalDate.now()}")
            0
        }
        else -> {
            System.err.println("Ошибка: неизвестная команда \"$command\"")
            System.err.println("Для справки используйте: my-cli --help")
            1
        }
    }
}
