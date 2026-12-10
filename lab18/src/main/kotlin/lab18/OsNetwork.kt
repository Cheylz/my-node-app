package lab18


fun main() {
    setupConsole()


    val ifaces = collectNetwork()
    println("=== Сетевые интерфейсы ===")
    for (i in ifaces) {
        println("Интерфейс: ${i.name}")
        i.ipv4.forEach { println("  IPv4: $it") }
        i.ipv6.forEach { println("  IPv6: $it") }
        println("  MAC: ${maskMac(i.mac)}")          // безопасность: MAC всегда маскируется
        println("  Внутренний: ${if (i.internal) "да" else "нет"}")
        println()
    }
    println("Всего интерфейсов: ${ifaces.size}")


    val primary = ifaces.firstOrNull { !it.internal && it.ipv4.isNotEmpty() }
    if (primary != null) {
        println("Основной интерфейс: ${primary.name} (${primary.ipv4.first()})")
    } else {
        println("Основной интерфейс: не найден")
    }
    println()


    val u = collectUser()
    println("=== Информация о пользователе ===")
    println("Имя пользователя: ${u.name}")
    if (isWindows()) {
        println("UID: -1 (в Windows не применимо)")
        println("GID: -1 (в Windows не применимо)")
    } else {
        println("UID: ${u.uid}")
        println("GID: ${u.gid}")
    }
    println("Домашняя директория: ${u.home}")
    println("Оболочка по умолчанию: ${u.shell}")
    println("Группа: $GROUP")
    println("Проверка root: ${if (u.isRoot) "да" else "нет"}")
    if (u.isRoot) {
        println("⚠ ПРЕДУПРЕЖДЕНИЕ: запуск от root/администратора небезопасен!")
    } else {
        println("OK: пользователь не root")
    }
}
