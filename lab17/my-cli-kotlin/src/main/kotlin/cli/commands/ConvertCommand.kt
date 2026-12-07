package cli.commands

import cli.services.ConvertService
import cli.utils.CliError
import com.github.ajalt.clikt.parameters.arguments.argument
import com.github.ajalt.clikt.parameters.options.default
import com.github.ajalt.clikt.parameters.options.flag
import com.github.ajalt.clikt.parameters.options.option
import java.nio.file.Files
import java.nio.file.Path

class ConvertCommand : BaseCommand("convert", "конвертировать CSV-файл") {
    private val input by argument(help = "входной CSV-файл")
    private val format by option("--format", help = "формат: json | tsv (по умолчанию: \"json\")").default("json")
    private val output by option("-o", "--output", help = "путь для сохранения (иначе — в stdout)")
    private val force by option("-f", "--force", help = "перезаписать существующий файл").flag()

    override fun execute() {
        val inPath = Path.of(input)
        if (!Files.isRegularFile(inPath)) throw CliError("файл \"$input\" не найден")
        val result = ConvertService.convert(Files.readString(inPath), format)
        val out = output
        if (out == null) {
            print(result)
        } else {
            val p = Path.of(out)
            if (Files.exists(p) && !force) throw CliError("файл $out уже существует", hint = "Используйте --force для перезаписи")
            Files.writeString(p, result)
            vlog("Результат сохранён: $out")
        }
    }
}
