package lab18

fun main(args: Array<String>) {
    setupConsole()
    val simulateLow = "--simulate-low" in args

    val cpu = collectCpu()
    println("=== Информация о процессоре ===")
    println("Количество логических ядер: ${cpu.logicalCores}")
    println("Модель процессора: ${cpu.model}")
    cpu.freqMhz.forEachIndexed { i, mhz -> println("  Ядро $i: $mhz МГц") }
    println("Средняя частота: ${cpu.avgMhz} МГц")
    println()

    println("=== Средняя загрузка системы (1, 5, 15 мин) ===")
    val la = loadAverage()
    if (la == null) {
        println("Недоступно в Windows (там нет load average)")
    } else {
        println("[${la.joinToString(", ") { fmt(it) }}]")
    }
    println()

    var mem = collectMemory()
    if (simulateLow) {
        mem = MemoryData(mem.totalBytes, (mem.totalBytes * 0.1).toLong())
        println("(режим симуляции: свободно 10% памяти)")
    }
    println("=== Информация о памяти ===")
    println("Общий объём: ${fmt(gb(mem.totalBytes))} ГБ")
    println("Свободно: ${fmt(gb(mem.freeBytes))} ГБ")
    println("Использовано: ${fmt(gb(mem.usedBytes))} ГБ (${fmt(mem.usedPercent, 1)}%)")
    println("Группа: $GROUP")

    if (mem.freePercent < 20) {
        println("⚠ ПРЕДУПРЕЖДЕНИЕ: свободной памяти меньше 20% (${fmt(mem.freePercent, 1)}%)")
    } else {
        println("Память в норме")
    }
}
