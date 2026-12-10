package lab18

// Задание 1: базовая информация о платформе и архитектуре.
// Запуск: ./gradlew runTask1

fun main() {
    setupConsole()
    val s = collectSystem()

    println("=== Информация о системе (группа $GROUP) ===")
    println("Платформа: ${s.platform}")
    println("Тип ОС: ${s.type}")
    println("Архитектура: ${s.arch}")
    println("Версия ОС: ${s.release}")
    println("Имя хоста: ${s.hostname}")
    println("Время работы: ${formatUptime(s.uptimeSec)} (${s.uptimeSec} сек)")

    // условный вывод по платформе
    val verdict = when (s.platform) {
        "win32" -> "Вы работаете в Windows"
        "linux" -> "Вы работаете в Linux"
        "darwin" -> "Вы работаете в macOS"
        else -> "Неизвестная платформа"
    }
    println(verdict)
}
