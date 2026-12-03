package cli.services

import java.nio.file.Files
import java.nio.file.Path

object TestService {
    data class Check(val name: String, val ok: Boolean)

    /** Проверки целостности проекта (изолированы от вывода). */
    fun run(dir: Path): List<Check> {
        val config = dir.resolve("config.json")
        val configExists = Files.isRegularFile(config)
        val hasName = configExists && runCatching { ConfigService.readName(config) }.isSuccess
        return listOf(
            Check("config.json существует", configExists),
            Check("поле name задано", hasName),
            Check("каталог src существует", Files.isDirectory(dir.resolve("src"))),
            Check("каталог dist существует (проект собран)", Files.isDirectory(dir.resolve("dist"))),
        )
    }

    fun coverage(checks: List<Check>): Int =
        if (checks.isEmpty()) 0 else checks.count { it.ok } * 100 / checks.size
}
