package cli.services

import cli.utils.CliError
import org.junit.jupiter.api.io.TempDir
import java.nio.file.Files
import java.nio.file.Path
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertFailsWith
import kotlin.test.assertFalse
import kotlin.test.assertTrue

class ServicesTest {
    @TempDir lateinit var tmp: Path

    @Test fun `report rejects unknown type`() {
        val e = assertFailsWith<CliError> { ReportService.plan("unknown", null) }
        assertTrue(e.hint!!.contains("html, pdf, json, csv"))
    }

    @Test fun `report default path and no overwrite without force`() {
        assertEquals(Path.of("./output.html"), ReportService.plan("html", null).path)
        val plan = ReportService.Plan("json", tmp.resolve("r.json"))
        ReportService.generate(plan, force = false)
        assertTrue(Files.exists(plan.path))
        assertFailsWith<CliError> { ReportService.generate(plan, force = false) }
        ReportService.generate(plan, force = true)
    }

    @Test fun `process counts lines words bytes and reports missing`() {
        val f = tmp.resolve("a.txt").also { Files.writeString(it, "one two\nthree\n") }
        val ok = ProcessService.processFile(f.toString())
        assertTrue(ok.ok); assertEquals(2, ok.lines); assertEquals(3, ok.words)
        assertFalse(ProcessService.processFile(tmp.resolve("nope.txt").toString()).ok)
    }

    @Test fun `convert csv to json`() {
        val json = ConvertService.convert("a,b\n1,2\n", "json")
        assertTrue(json.contains("\"a\": \"1\"") && json.contains("\"b\": \"2\""))
        assertFailsWith<CliError> { ConvertService.convert("a\n1", "xml") }
    }

    @Test fun `project creation validates name and writes config`() {
        assertFailsWith<CliError> {
            ProjectService.create(ProjectService.Spec("bad name!", "cli", emptyList(), false), tmp)
        }
        val dir = ProjectService.create(ProjectService.Spec("my-app", "cli", listOf("junit"), false), tmp)
        assertTrue(Files.readString(dir.resolve("config.json")).contains("\"my-app\""))
        assertEquals("my-app", ConfigService.readName(dir.resolve("config.json")))
        assertFailsWith<CliError> {
            ProjectService.create(ProjectService.Spec("my-app", "cli", emptyList(), false), tmp)
        }
    }

    @Test fun `build writes artifact and dry-run does not`() {
        val dir = ProjectService.create(ProjectService.Spec("app", "lib", emptyList(), false), tmp)
        BuildService.build(dir.resolve("config.json"), dir.resolve("dist"), dryRun = true)
        assertFalse(Files.exists(dir.resolve("dist")))
        val r = BuildService.build(dir.resolve("config.json"), dir.resolve("dist"), dryRun = false)
        assertTrue(Files.exists(r.artifact))
        assertEquals(100, TestService.coverage(TestService.run(dir)))
    }

    @Test fun `deploy builds url`() {
        val dir = ProjectService.create(ProjectService.Spec("app", "web", emptyList(), false), tmp)
        assertEquals("https://app.example.com", DeployService.deploy("production", dir.resolve("config.json")))
        assertFailsWith<CliError> { DeployService.validateEnv("moon") }
    }
}
