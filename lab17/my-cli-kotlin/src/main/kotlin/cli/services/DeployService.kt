package cli.services

import cli.utils.CliError
import java.nio.file.Files
import java.nio.file.Path
import java.nio.file.StandardOpenOption
import java.time.LocalDateTime

object DeployService {
    val ENVS = listOf("staging", "production")

    fun validateEnv(env: String) {
        if (env !in ENVS) {
            throw CliError("недопустимое окружение \"$env\"", hint = "Допустимые значения: ${ENVS.joinToString(", ")}")
        }
    }

    fun deploy(env: String, config: Path): String {
        validateEnv(env)
        val name = ConfigService.readName(config)
        val log = (config.toAbsolutePath().parent ?: Path.of(".")).resolve("deploy.log")
        Files.writeString(
            log, "${LocalDateTime.now()} deploy $name -> $env\n",
            StandardOpenOption.CREATE, StandardOpenOption.APPEND,
        )
        return if (env == "production") "https://$name.example.com" else "https://$env.$name.example.com"
    }
}
