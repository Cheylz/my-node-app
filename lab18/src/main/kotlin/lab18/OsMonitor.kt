package lab18

import java.io.File
import java.time.LocalDateTime
import java.util.concurrent.atomic.AtomicInteger


@Volatile
private var sink = 0L

private fun startStress() {
    repeat(Runtime.getRuntime().availableProcessors()) {
        val t = Thread {
            var x = 1L
            while (true) {
                x = x * 6364136223846793005L + 1442695040888963407L
                if (x == 0L) sink = x
            }
        }
        t.isDaemon = true
        t.start()
    }
}

/** Мини-сериализатор в JSON, чтобы не тянуть лишние библиотеки. */
fun toJson(v: Any?, indent: Int = 0): String {
    val pad = "  ".repeat(indent)
    val pad2 = "  ".repeat(indent + 1)
    return when (v) {
        null -> "null"
        is String -> "\"" + v.replace("\\", "\\\\").replace("\"", "\\\"") + "\""
        is Number, is Boolean -> v.toString()
        is Map<*, *> ->
            if (v.isEmpty()) "{}"
            else v.entries.joinToString(",\n", "{\n", "\n$pad}") { "$pad2\"${it.key}\": ${toJson(it.value, indent + 1)}" }
        is List<*> ->
            if (v.isEmpty()) "[]"
            else v.joinToString(",\n", "[\n", "\n$pad]") { pad2 + toJson(it, indent + 1) }
        else -> toJson(v.toString(), indent)
    }
}

fun snapshot(): Map<String, Any?> {
    val sys = collectSystem()
    val cpu = collectCpu()
    val mem = collectMemory()
    val la = loadAverage()
    val net = collectNetwork()
    val user = collectUser()

    return linkedMapOf<String, Any?>(
        "timestamp" to LocalDateTime.now().format(TS),
        "group" to GROUP,
        "system" to linkedMapOf<String, Any?>(
            "platform" to sys.platform,
            "type" to sys.type,
            "arch" to sys.arch,
            "release" to sys.release,
            "hostname" to sys.hostname,
            "uptimeSec" to sys.uptimeSec,
        ),
        "cpu" to linkedMapOf<String, Any?>(
            "logicalCores" to cpu.logicalCores,
            "model" to cpu.model,
            "avgMhz" to cpu.avgMhz,
            "freqMhz" to cpu.freqMhz,
        ),
        "memory" to linkedMapOf<String, Any?>(
            "totalGb" to round2(gb(mem.totalBytes)),
            "freeGb" to round2(gb(mem.freeBytes)),
            "usedPercent" to round2(mem.usedPercent),
        ),
        "loadAverage" to (la?.map { round2(it) } ?: "недоступно"),
        "network" to net.map {
            linkedMapOf<String, Any?>(
                "name" to it.name,
                "ipv4" to it.ipv4,
                "ipv6" to it.ipv6,
                "mac" to maskMac(it.mac),
                "internal" to it.internal,
            )
        },
        "user" to linkedMapOf<String, Any?>(
            "name" to user.name,
            "uid" to user.uid,
            "gid" to user.gid,
            "home" to user.home,
            "shell" to user.shell,
            "isRoot" to user.isRoot,
        ),
    )
}

private fun logWarning(file: File, text: String, counter: AtomicInteger) {
    file.appendText("[${LocalDateTime.now().format(TS)}] [$GROUP] Предупреждение: $text\n")
    counter.incrementAndGet()
}

fun main(args: Array<String>) {
    setupConsole()
    val stress = "--stress" in args
    val lowMem = "--low-mem" in args

    println("=== Первичный сбор данных ===")
    println(toJson(snapshot()))
    println()

    if (stress) {
        startStress()
        println("(режим --stress: ядра CPU нагружаются)")
    }

    println("=== Расчёт загрузки CPU (интервал 1 сек) ===")
    val a = cpuSample()
    Thread.sleep(1000)
    val b = cpuSample()
    val d = cpuDiff(a, b)
    println("Замер 1: total=${a.total}, idle=${a.idle}")
    println("Замер 2: total=${b.total}, idle=${b.idle}")
    println("busy_diff = ${d.busyDiff}, total_diff = ${d.totalDiff}")
    println("Загрузка = busy_diff / total_diff * 100 = ${fmt(d.percent, 1)}%")
    println()

    val logFile = File("monitor.log")
    val warnings = AtomicInteger(0)

    Runtime.getRuntime().addShutdownHook(Thread {
        println()
        println("Мониторинг остановлен. Предупреждений: ${warnings.get()}")
        System.out.flush()
    })

    println("Мониторинг (группа $GROUP). Ctrl+C для выхода.")
    var prev = cpuSample()
    var lastLen = 0

    while (true) {
        Thread.sleep(2000)

        val cur = cpuSample()
        val cpuPct = cpuDiff(prev, cur).percent
        prev = cur

        var mem = collectMemory()
        if (lowMem) mem = MemoryData(mem.totalBytes, (mem.totalBytes * 0.05).toLong())

        // 4. адаптивное поведение
        val cpuMark = when {
            cpuPct > 80 -> " ⚠⚠"
            cpuPct > 50 -> " ⚠"
            else -> ""
        }
        val memLow = mem.freePercent < 10

        val line = "CPU: ${fmt(cpuPct, 1)}% | RAM: ${fmt(mem.usedPercent, 1)}% " +
            "(${fmt(gb(mem.freeBytes))} ГБ свободно)$cpuMark" + (if (memLow) " ⚠ RAM" else "")

        print("\r" + line.padEnd(lastLen))
        System.out.flush()
        lastLen = line.length

        // 5. логирование аномалий
        if (cpuPct > 80) {
            logWarning(logFile, "CPU ${fmt(cpuPct, 1)}% (критично)", warnings)
        } else if (cpuPct > 50) {
            logWarning(logFile, "CPU ${fmt(cpuPct, 1)}% (повышенная загрузка)", warnings)
        }
        if (memLow) {
            logWarning(logFile, "свободно памяти ${fmt(mem.freePercent, 1)}% (меньше 10%)", warnings)
        }
    }
}
