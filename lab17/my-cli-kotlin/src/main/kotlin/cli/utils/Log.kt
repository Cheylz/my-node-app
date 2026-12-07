package cli.utils

/** Все логи — в stderr. В stdout пишутся только данные. */
object Log {
    fun success(m: String) = System.err.println(Ansi.green("✔ $m"))
    fun info(m: String) = System.err.println(Ansi.blue("ℹ $m"))
    fun warn(m: String) = System.err.println(Ansi.yellow("⚠ $m"))
    fun error(m: String) = System.err.println(Ansi.red("✖ $m"))
}
