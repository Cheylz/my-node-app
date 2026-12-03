package cli.utils

/** Спиннер в stderr. Скрывается при завершении; в не-TTY не анимируется. */
class Spinner(private val text: String, private val enabled: Boolean = Tty.stderr) {
    private val frames = "⠋⠙⠹⠸⠼⠴⠦⠧⠇⠏"

    @Volatile private var running = false
    private var thread: Thread? = null

    fun start(): Spinner {
        if (!enabled) return this
        running = true
        thread = Thread {
            var i = 0
            while (running) {
                System.err.print("\r${Ansi.blue(frames[i++ % frames.length].toString())} $text")
                System.err.flush()
                try { Thread.sleep(80) } catch (_: InterruptedException) { return@Thread }
            }
        }.apply { isDaemon = true; start() }
        return this
    }

    private fun stop() {
        running = false
        thread?.join(300)
        if (enabled) { System.err.print("\r\u001B[2K"); System.err.flush() }
    }

    /** Убрать спиннер без следа (Silence is Golden). */
    fun clear() = stop()

    fun succeed(message: String = text) { stop(); Log.success(message) }
    fun fail(message: String = text) { stop(); Log.error(message) }
}
