package cli.utils

/** Прогресс-бар в одной строке через \r: [████░░░░] 60% | 6/10 | ETA: 00:02 */
class ProgressBar(
    private val total: Int,
    private val enabled: Boolean = Tty.stderr,
    private val width: Int = 20,
) {
    private val start = System.nanoTime()

    fun update(current: Int) {
        if (!enabled) return
        val pct = if (total == 0) 100 else current * 100 / total
        val filled = pct * width / 100
        val bar = "█".repeat(filled) + "░".repeat(width - filled)
        val elapsed = (System.nanoTime() - start) / 1e9
        val eta = if (current == 0) 0 else (elapsed / current * (total - current)).toInt()
        val etaText = "%02d:%02d".format(eta / 60, eta % 60)
        System.err.print("\r[$bar] $pct% | $current/$total | ETA: $etaText")
        System.err.flush()
    }

    fun finish() {
        if (enabled) { System.err.print("\r\u001B[2K"); System.err.flush() }
    }
}
