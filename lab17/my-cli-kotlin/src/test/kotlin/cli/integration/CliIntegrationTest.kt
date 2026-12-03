package cli.integration

import cli.commands.buildCli
import com.github.ajalt.clikt.core.ProgramResult
import org.junit.jupiter.api.io.TempDir
import java.io.File
import java.nio.file.Files
import java.nio.file.Path
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertFailsWith
import kotlin.test.assertFalse
import kotlin.test.assertTrue

class CliIntegrationTest {
    @TempDir lateinit var tmp: Path

    private data class Res(val code: Int, val out: String, val err: String)

    /** Реальный запуск приложения в отдельном процессе (аналог child_process.spawn). */
    private fun run(vararg args: String, env: Map<String, String> = emptyMap(), stdin: String? = null): Res {
        val java = Path.of(System.getProperty("java.home"), "bin", "java").toString()
        val pb = ProcessBuilder(
            listOf(java, "--enable-native-access=ALL-UNNAMED", "-cp", System.getProperty("java.class.path"), "cli.MainKt") + args,
        )
        pb.directory(tmp.toFile())
        pb.environment().remove("APP_ENV")
        pb.environment().remove("NODE_ENV")
        pb.environment().putAll(env)
        val p = pb.start()
        p.outputStream.use { if (stdin != null) it.write(stdin.toByteArray()) }
        val out = p.inputStream.readBytes().toString(Charsets.UTF_8)
        val err = p.errorStream.readBytes().toString(Charsets.UTF_8)
        val code = p.waitFor()
        return Res(code, out, err)
    }

    @Test fun `help prints usage`() {
        val r = run("--help")
        assertEquals(0, r.code); assertTrue(r.out.contains("my-cli")); assertTrue(r.out.contains("generate"))
    }

    @Test fun `version prints version`() {
        val r = run("--version")
        assertEquals(0, r.code); assertTrue(r.out.contains("1.0.0"))
    }

    @Test fun `unknown command returns 1`() {
        assertEquals(1, run("unknown").code)
    }

    @Test fun `invalid report type returns 1 with message in stderr`() {
        val r = run("generate", "--type", "unknown")
        assertEquals(1, r.code); assertTrue(r.err.contains("недопустимый тип отчёта")); assertEquals("", r.out)
    }

    @Test fun `generate dry-run does not create file`() {
        val r = run("generate", "--type", "html", "--dry-run")
        assertEquals(0, r.code); assertTrue(r.out.contains("[DRY-RUN]"))
        assertFalse(Files.exists(tmp.resolve("output.html")))
    }

    @Test fun `generate writes file`() {
        val r = run("generate", "--type", "json", "-o", "r.json")
        assertEquals(0, r.code); assertTrue(Files.exists(tmp.resolve("r.json")))
    }

    @Test fun `process keeps data in stdout and logs in stderr`() {
        Files.writeString(tmp.resolve("a.txt"), "hello world\n")
        val ok = run("process", "a.txt")
        assertEquals(0, ok.code); assertTrue(ok.out.contains("\"a.txt\"")); assertEquals("", ok.err)

        val partial = run("process", "a.txt", "missing.txt")
        assertEquals(1, partial.code)
        assertTrue(partial.out.contains("\"a.txt\"")); assertFalse(partial.out.contains("missing"))
        assertTrue(partial.err.contains("missing.txt"))
    }

    @Test fun `silence is golden with output file`() {
        Files.writeString(tmp.resolve("a.txt"), "x\n")
        val r = run("process", "a.txt", "-o", "result.json")
        assertEquals(0, r.code); assertEquals("", r.out); assertEquals("", r.err)
        assertTrue(Files.exists(tmp.resolve("result.json")))
    }

    @Test fun `init no-interactive without flags fails`() {
        val r = run("init", "--no-interactive")
        assertEquals(1, r.code); assertTrue(r.err.contains("необходимо указать --name и --type"))
    }

    @Test fun `init reads name from stdin and asks for type`() {
        val r = run("init", "--no-interactive", stdin = "my-project\n")
        assertEquals(1, r.code); assertTrue(r.err.contains("Укажите --type"))
    }

    @Test fun `init with flags creates project`() {
        val r = run("init", "--name", "my-project", "--type", "cli", "--junit")
        assertEquals(0, r.code); assertTrue(r.out.contains("успешно инициализирован"))
        assertTrue(Files.exists(tmp.resolve("my-project/config.json")))
    }

    @Test fun `build error differs between production and development`() {
        val prod = run("build", env = mapOf("APP_ENV" to "production"))
        assertEquals(1, prod.code)
        assertTrue(prod.err.contains("config.json не найден")); assertFalse(prod.err.contains("    at "))

        val dev = run("build", env = mapOf("APP_ENV" to "development"))
        assertEquals(1, dev.code)
        assertTrue(dev.err.contains("ENOENT")); assertTrue(dev.err.contains("    at "))
    }

    @Test fun `deploy production without terminal requires force`() {
        run("init", "--name", "app", "--type", "cli")
        val dir = tmp.resolve("app").toFile()
        val java = Path.of(System.getProperty("java.home"), "bin", "java").toString()
        fun deploy(vararg a: String): Int = ProcessBuilder(
            listOf(java, "-cp", System.getProperty("java.class.path"), "cli.MainKt", "deploy") + a,
        ).directory(dir).redirectErrorStream(true).start().also { it.inputStream.readBytes() }.waitFor()
        assertEquals(1, deploy("--env", "production"))
        assertEquals(0, deploy("--env", "production", "--force"))
    }

    // Перехват "process.exit": ProgramResult вместо реального завершения
    @Test fun `in-process exit code is captured`() {
        val e = assertFailsWith<ProgramResult> { buildCli().parse(listOf("generate", "--type", "bad")) }
        assertEquals(1, e.statusCode)
    }
}
