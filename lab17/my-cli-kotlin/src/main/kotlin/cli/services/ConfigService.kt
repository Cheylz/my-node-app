package cli.services

import cli.utils.CliError
import java.nio.file.Files
import java.nio.file.Path

object ConfigService {
    private val NAME = Regex("\"name\"\\s*:\\s*\"([^\"]+)\"")

    /** Бросает NoSuchFileException, если файла нет (обрабатывается глобально). */
    fun readName(path: Path): String {
        val text = Files.readString(path)
        return NAME.find(text)?.groupValues?.get(1)
            ?: throw CliError("в ${path.fileName} отсутствует поле name")
    }
}
