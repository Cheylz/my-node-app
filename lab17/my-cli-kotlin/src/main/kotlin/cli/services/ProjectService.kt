package cli.services

import cli.utils.CliError
import java.nio.file.Files
import java.nio.file.Path

object ProjectService {
    val TYPES = linkedMapOf(
        "web" to "Web-приложение",
        "cli" to "CLI-утилита",
        "lib" to "Библиотека",
        "service" to "Микросервис",
    )
    val OPTIONS = linkedMapOf(
        "serialization" to "Serialization",
        "detekt" to "Detekt",
        "ktlint" to "Ktlint",
        "junit" to "JUnit",
    )

    data class Spec(val name: String, val type: String, val options: List<String>, val git: Boolean)

    fun nameError(name: String): String? =
        if (Regex("[A-Za-z0-9][A-Za-z0-9_-]*").matches(name)) null
        else "имя может содержать латиницу, цифры, '-' и '_'"

    fun validate(spec: Spec) {
        nameError(spec.name)?.let { throw CliError("недопустимое имя проекта \"${spec.name}\"", hint = it) }
        if (spec.type !in TYPES) {
            throw CliError("недопустимый тип проекта \"${spec.type}\"", hint = "Допустимые значения: ${TYPES.keys.joinToString(", ")}")
        }
        spec.options.firstOrNull { it !in OPTIONS }?.let { throw CliError("неизвестная опция \"$it\"") }
    }

    fun create(spec: Spec, baseDir: Path): Path {
        validate(spec)
        val dir = baseDir.resolve(spec.name)
        if (Files.exists(dir)) {
            throw CliError("каталог \"$dir\" уже существует", hint = "Выберите другое имя проекта")
        }
        Files.createDirectories(dir.resolve("src/main/kotlin"))
        val opts = spec.options.joinToString(", ") { "\"$it\"" }
        Files.writeString(
            dir.resolve("config.json"),
            """{"name": "${spec.name}", "type": "${spec.type}", "options": [$opts]}""" + "\n",
        )
        Files.writeString(dir.resolve("settings.gradle.kts"), "rootProject.name = \"${spec.name}\"\n")
        Files.writeString(
            dir.resolve("build.gradle.kts"),
            "plugins { kotlin(\"jvm\") version \"1.9.24\"; application }\n" +
                "repositories { mavenCentral() }\n" +
                "application { mainClass.set(\"MainKt\") }\n",
        )
        Files.writeString(
            dir.resolve("src/main/kotlin/Main.kt"),
            "fun main() {\n    println(\"Hello from ${spec.name}\")\n}\n",
        )
        return dir
    }

    fun initGit(dir: Path): Boolean = try {
        val p = ProcessBuilder("git", "init").directory(dir.toFile()).redirectErrorStream(true).start()
        p.inputStream.readBytes()
        p.waitFor() == 0
    } catch (e: Exception) {
        false
    }
}
