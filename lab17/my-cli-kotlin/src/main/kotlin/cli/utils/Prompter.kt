package cli.utils

import java.io.BufferedReader
import java.io.InputStreamReader

/** Аналог inquirer: типы вопросов input / list / checkbox / confirm / password. Вопросы идут в stderr. */
interface Prompter {
    fun input(question: String, validate: (String) -> String? = { null }): String
    fun list(question: String, choices: List<String>): Int
    fun checkbox(question: String, choices: List<String>): List<Int>
    fun confirm(question: String, default: Boolean): Boolean
    fun password(question: String): String
}

class ConsolePrompter(
    private val reader: BufferedReader = BufferedReader(InputStreamReader(System.`in`, Charsets.UTF_8)),
) : Prompter {
    private val err get() = System.err

    private fun ask(q: String): String {
        err.print("? $q ")
        err.flush()
        return reader.readLine() ?: throw CliError("ввод прерван")
    }

    override fun input(question: String, validate: (String) -> String?): String {
        while (true) {
            val answer = ask(question).trim()
            val problem = if (answer.isEmpty()) "значение не может быть пустым" else validate(answer)
            if (problem == null) return answer
            err.println("  >> $problem")
        }
    }

    override fun list(question: String, choices: List<String>): Int {
        err.println("? $question")
        choices.forEachIndexed { i, c -> err.println("  ${i + 1}) $c") }
        while (true) {
            val n = ask("Введите номер (1-${choices.size}):").trim().toIntOrNull()
            if (n != null && n in 1..choices.size) return n - 1
        }
    }

    override fun checkbox(question: String, choices: List<String>): List<Int> {
        err.println("? $question (номера через запятую, Enter — пропустить)")
        choices.forEachIndexed { i, c -> err.println("  ${i + 1}) $c") }
        val answer = ask("Выбор:")
        return answer.split(",", " ")
            .mapNotNull { it.trim().toIntOrNull() }
            .filter { it in 1..choices.size }
            .distinct().sorted().map { it - 1 }
    }

    override fun confirm(question: String, default: Boolean): Boolean {
        val hint = if (default) "(Y/n)" else "(y/N)"
        return when (ask("$question $hint").trim().lowercase()) {
            "" -> default
            "y", "yes", "д", "да" -> true
            else -> false
        }
    }

    override fun password(question: String): String {
        val console = System.console()
        return if (console != null) String(console.readPassword("? $question ")) else ask(question)
    }
}
