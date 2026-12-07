package cli.utils

import java.nio.file.Files
import java.nio.file.Path


object Tty {
    private fun isTty(fd: Int): Boolean = try {
        val link = Files.readSymbolicLink(Path.of("/proc/self/fd/$fd")).toString()
        link.startsWith("/dev/pts") || link.startsWith("/dev/tty") || link == "/dev/console"
    } catch (e: Exception) {
        System.console() != null
    }

    val stdin: Boolean by lazy { isTty(0) }
    val stdout: Boolean by lazy { isTty(1) }
    val stderr: Boolean by lazy { isTty(2) }
}

object Ansi {
    private val enabled: Boolean by lazy { System.getenv("NO_COLOR") == null && Tty.stderr }

    private fun wrap(code: String, s: String) = if (enabled) "\u001B[${code}m$s\u001B[0m" else s

    fun green(s: String) = wrap("32", s)
    fun yellow(s: String) = wrap("33", s)
    fun red(s: String) = wrap("31", s)
    fun blue(s: String) = wrap("34", s)
}
