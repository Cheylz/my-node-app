package lab18

import oshi.SystemInfo
import oshi.hardware.CentralProcessor.TickType
import java.io.FileDescriptor
import java.io.FileOutputStream
import java.io.PrintStream
import java.net.Inet4Address
import java.net.Inet6Address
import java.net.NetworkInterface
import java.time.format.DateTimeFormatter
import java.util.Collections
import java.util.Locale
import kotlin.math.roundToLong

const val GROUP = "478"

val TS: DateTimeFormatter = DateTimeFormatter.ofPattern("yyyy-MM-dd HH:mm:ss")

val si: SystemInfo by lazy { SystemInfo() }


fun setupConsole() {
    val enc = System.getProperty("out.encoding", "UTF-8")
    System.setOut(PrintStream(FileOutputStream(FileDescriptor.out), true, enc))
    System.setErr(PrintStream(FileOutputStream(FileDescriptor.err), true, enc))
}

fun fmt(x: Double, digits: Int = 2): String = String.format(Locale.US, "%.${digits}f", x)
fun round2(x: Double): Double = Math.round(x * 100) / 100.0
fun gb(bytes: Long): Double = bytes / (1024.0 * 1024.0 * 1024.0)

fun formatUptime(sec: Long): String {
    val h = sec / 3600
    val m = (sec % 3600) / 60
    val s = sec % 60
    return "$h ч $m мин $s сек"
}

// ---------- Платформа (аналоги os.platform(), os.type(), os.arch()) ----------

fun platformId(): String {
    val name = System.getProperty("os.name").lowercase()
    return when {
        name.contains("mac") || name.contains("darwin") -> "darwin"   // проверяем до "win": в "darwin" есть "win"
        name.contains("win") -> "win32"
        name.contains("linux") -> "linux"
        else -> name
    }
}

fun isWindows(): Boolean = platformId() == "win32"

fun nodeType(platform: String): String = when (platform) {
    "win32" -> "Windows_NT"
    "linux" -> "Linux"
    "darwin" -> "Darwin"
    else -> System.getProperty("os.name")
}

fun nodeArch(): String {
    val raw = System.getProperty("os.arch")
    return when (raw.lowercase()) {
        "amd64", "x86_64" -> "x64"
        "aarch64", "arm64" -> "arm64"
        "x86", "i386", "i686" -> "ia32"
        else -> raw
    }
}


data class SystemData(
    val platform: String,
    val type: String,
    val arch: String,
    val release: String,
    val hostname: String,
    val uptimeSec: Long,
)

data class CpuData(val logicalCores: Int, val model: String, val freqMhz: List<Long>) {
    val avgMhz: Long get() = if (freqMhz.isEmpty()) 0L else freqMhz.average().roundToLong()
}

data class MemoryData(val totalBytes: Long, val freeBytes: Long) {
    val usedBytes: Long get() = totalBytes - freeBytes
    val freePercent: Double get() = freeBytes * 100.0 / totalBytes
    val usedPercent: Double get() = 100.0 - freePercent
}

data class NetIface(
    val name: String,
    val ipv4: List<String>,
    val ipv6: List<String>,
    val mac: String?,
    val internal: Boolean,
)

data class UserData(
    val name: String,
    val uid: String,
    val gid: String,
    val home: String,
    val shell: String,
    val isRoot: Boolean,
)

fun collectSystem(): SystemData {
    val os = si.operatingSystem
    val platform = platformId()
    val javaVersion = System.getProperty("os.version")
    val build: String? = os.versionInfo.buildNumber
    // Windows: "10.0" + сборка -> "10.0.19045", как os.release() в Node
    val release = if (platform == "win32" && !build.isNullOrBlank()) "$javaVersion.$build" else javaVersion
    return SystemData(
        platform = platform,
        type = nodeType(platform),
        arch = nodeArch(),
        release = release,
        hostname = os.networkParams.hostName,
        uptimeSec = os.systemUptime,
    )
}

fun collectCpu(): CpuData {
    val cpu = si.hardware.processor
    val nominalHz = cpu.processorIdentifier.vendorFreq          // номинальная частота, может быть -1
    val n = cpu.logicalProcessorCount
    val current = cpu.currentFreq                               // Гц по каждому логическому ядру
    val mhz: List<Long> =
        if (current.isNotEmpty()) {
            current.map { hz ->
                val f = if (hz > 0) hz else nominalHz
                if (f > 0) f / 1_000_000 else 0L
            }
        } else {
            List(n) { if (nominalHz > 0) nominalHz / 1_000_000 else 0L }
        }
    return CpuData(n, cpu.processorIdentifier.name.trim(), mhz)
}

fun collectMemory(): MemoryData {
    val mem = si.hardware.memory
    return MemoryData(mem.total, mem.available)
}

/** Средняя загрузка за 1, 5 и 15 минут. null, если недоступна (Windows). */
fun loadAverage(): DoubleArray? {
    if (isWindows()) return null
    val la = si.hardware.processor.getSystemLoadAverage(3)
    return if (la.any { it < 0 }) null else la
}

fun collectNetwork(): List<NetIface> {
    val result = mutableListOf<NetIface>()
    val all = NetworkInterface.getNetworkInterfaces() ?: return result
    for (nif in Collections.list(all).sortedBy { it.index }) {
        val up = runCatching { nif.isUp }.getOrDefault(false)
        if (!up) continue

        val v4 = mutableListOf<String>()
        val v6 = mutableListOf<String>()
        for (addr in Collections.list(nif.inetAddresses)) {
            when (addr) {
                is Inet4Address -> v4.add(addr.hostAddress)
                is Inet6Address -> v6.add(addr.hostAddress.substringBefore('%'))
            }
        }
        if (v4.isEmpty() && v6.isEmpty()) continue

        val macBytes: ByteArray? = runCatching { nif.hardwareAddress }.getOrNull()
        val mac = macBytes?.takeIf { it.isNotEmpty() }?.joinToString(":") { "%02X".format(it) }
        val name = nif.displayName?.takeIf { it.isNotBlank() } ?: nif.name
        result.add(NetIface(name, v4, v6, mac, nif.isLoopback))
    }
    return result
}


fun maskMac(mac: String?): String {
    if (mac == null) return "нет"
    val parts = mac.split(":")
    val visible = parts.take(3)
    val hidden = List(maxOf(parts.size - 3, 0)) { "**" }
    return (visible + hidden).joinToString(":")
}

fun isWindowsAdmin(): Boolean = runCatching {
    val p = ProcessBuilder("net", "session")
        .redirectErrorStream(true)
        .redirectOutput(ProcessBuilder.Redirect.DISCARD)
        .start()
    p.waitFor() == 0
}.getOrDefault(false)

fun collectUser(): UserData {
    val name = System.getProperty("user.name")
    val home = System.getProperty("user.home")
    val shell = System.getenv("SHELL")
        ?: if (isWindows()) (System.getenv("COMSPEC") ?: "не определена") else "не определена"

    var uid = "-1"
    var gid = "-1"
    if (!isWindows()) {
        val os = si.operatingSystem
        val p = runCatching { os.getProcess(os.processId) }.getOrNull()
        if (p != null) {
            uid = p.userID
            gid = p.groupID
        }
    }
    val root = if (isWindows()) isWindowsAdmin() else (uid == "0" || name == "root")
    return UserData(name, uid, gid, home, shell, root)
}

data class CpuSample(val total: Long, val idle: Long)

data class CpuDiff(val busyDiff: Long, val totalDiff: Long) {
    val percent: Double
        get() = if (totalDiff <= 0) 0.0 else (busyDiff.toDouble() / totalDiff * 100.0).coerceIn(0.0, 100.0)
}

fun cpuSample(): CpuSample {
    val t = si.hardware.processor.systemCpuLoadTicks
    val idle = t[TickType.IDLE.index] + t[TickType.IOWAIT.index]
    return CpuSample(t.sum(), idle)
}

fun cpuDiff(a: CpuSample, b: CpuSample): CpuDiff {
    val totalDiff = b.total - a.total
    val idleDiff = b.idle - a.idle
    return CpuDiff(busyDiff = totalDiff - idleDiff, totalDiff = totalDiff)
}
