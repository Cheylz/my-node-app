package cli.services

import java.nio.file.Files
import java.nio.file.Path

object BuildService {
    data class BuildResult(val artifact: Path, val sources: Int)

    fun build(config: Path, outDir: Path, dryRun: Boolean): BuildResult {
        val name = ConfigService.readName(config)
        val base = config.toAbsolutePath().parent ?: Path.of(".")
        val src = base.resolve("src")
        val sources = if (Files.isDirectory(src)) {
            Files.walk(src).use { s -> s.filter { Files.isRegularFile(it) }.count().toInt() }
        } else 0
        val artifact = outDir.resolve("$name.build")
        if (!dryRun) {
            Files.createDirectories(outDir)
            Files.writeString(artifact, "name=$name\nsources=$sources\n")
        }
        return BuildResult(artifact, sources)
    }
}
